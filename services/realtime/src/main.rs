use axum::{
    Router,
    extract::{
        State, WebSocketUpgrade,
        ws::{CloseFrame, Message, WebSocket, close_code},
    },
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::get,
    serve::ListenerExt,
};
use dashmap::DashMap;
use futures_util::StreamExt;
use redis::{AsyncCommands, aio::ConnectionManager, streams::StreamRangeReply};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    collections::VecDeque,
    sync::{Arc, LazyLock},
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tokio::sync::{Semaphore, mpsc, watch};
use tokio::time::{Instant, MissedTickBehavior};
mod activity;
mod session_ids;
mod push;
mod signaling;

const MAX_SOCKETS: u32 = 10_000;
const CONNECTION_LEASE_MS: u64 = 45_000;
const MAX_UNACKNOWLEDGED: usize = 128;

#[derive(Clone)]
struct App {
    redis: ConnectionManager,
    client: redis::Client,
    watchers: Arc<DashMap<String, watch::Sender<u64>>>,
    origins: Arc<Vec<String>>,
    slots: Arc<Semaphore>,
    shutdown: watch::Receiver<bool>,
    http: reqwest::Client,
    app_url: String,
}

#[derive(Deserialize, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Identity {
    user_id: String,
    session_id: String,
}

struct ConnectionLease {
    key: String,
    id: String,
    heartbeat_offset: Duration,
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
fn stream(user: &str) -> String {
    format!("realtime:v1:user:{user}")
}
fn cursor(value: &str) -> Option<(u64, u64)> {
    if value.len() > 48 {
        return None;
    }
    let (a, b) = value.split_once('-')?;
    Some((a.parse().ok()?, b.parse().ok()?))
}

async fn valid_session(app: &App, identity: &Identity) -> Result<bool,String> {
    let result: redis::RedisResult<Option<String>> = app
        .redis
        .clone()
        .get(format!("session:{}", identity.session_id))
        .await;
    Ok(session_belongs_to(
        result.map_err(|_| "session authority unavailable".to_string())?,
        &identity.user_id,
    ))
}

fn session_belongs_to(raw: Option<String>, user_id: &str) -> bool {
    raw.and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
        .is_some_and(|data| data["userId"].as_str() == Some(user_id))
}

async fn wait_for_shutdown(shutdown: &mut watch::Receiver<bool>) {
    let _ = shutdown.wait_for(|stopping| *stopping).await;
}

async fn health(State(app): State<App>) -> StatusCode {
    if *app.shutdown.borrow() {
        return StatusCode::SERVICE_UNAVAILABLE;
    }
    match redis::cmd("PING")
        .query_async::<String>(&mut app.redis.clone())
        .await
    {
        Ok(_) => StatusCode::OK,
        Err(_) => StatusCode::SERVICE_UNAVAILABLE,
    }
}

async fn upgrade(State(app): State<App>, headers: HeaderMap, ws: WebSocketUpgrade) -> Response {
    if *app.shutdown.borrow() {
        return StatusCode::SERVICE_UNAVAILABLE.into_response();
    }
    let origin = headers
        .get("origin")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    if !app.origins.iter().any(|allowed| allowed == origin) {
        return StatusCode::FORBIDDEN.into_response();
    }
    let Ok(slot) = app.slots.clone().try_acquire_owned() else {
        return StatusCode::SERVICE_UNAVAILABLE.into_response();
    };
    ws.max_message_size(128 * 1024)
        .max_frame_size(128 * 1024)
        .on_upgrade(move |mut socket| async move {
            let _slot = slot;
            if let Err(error) = serve(&mut socket, &app).await {
                tracing::debug!(reason = %error, "socket ended");
            }
            if *app.shutdown.borrow() {
                let _ = tokio::time::timeout(Duration::from_secs(2), async {
                    if socket.send(Message::Close(Some(CloseFrame {
                        code: close_code::RESTART,
                        reason: "Service restarting".into(),
                    }))).await.is_ok() {
                        while let Some(Ok(frame)) = socket.recv().await {
                            if matches!(frame, Message::Close(_)) {
                                break;
                            }
                        }
                    }
                }).await;
            }
        })
}

async fn send(socket: &mut WebSocket, value: Value) -> Result<(), String> {
    tokio::time::timeout(
        Duration::from_secs(3),
        socket.send(Message::Text(value.to_string().into())),
    )
    .await
    .map_err(|_| "slow client".to_string())?
    .map_err(|_| "socket closed".to_string())
}

async fn head(app: &App, user: &str) -> Result<String, String> {
    static READ_HEAD: LazyLock<redis::Script> = LazyLock::new(|| redis::Script::new(
        "local last = redis.call('XREVRANGE', KEYS[1], '+', '-', 'COUNT', 1)
         return last[1] and last[1][1] or '0-0'",
    ));
    READ_HEAD
        .key(stream(user))
        .invoke_async(&mut app.redis.clone())
        .await
        .map_err(|_| "history unavailable".into())
}

enum DrainOutcome {
    CaughtUp,
    More,
    Retry,
}

fn accept_ack(pending: &mut VecDeque<String>, ack: &str) -> bool {
    let Some(index) = pending.iter().position(|cursor| cursor == ack) else {
        return false;
    };
    pending.drain(..=index);
    true
}

async fn drain(
    socket: &mut WebSocket,
    app: &App,
    identity: &Identity,
    after: &mut String,
    pending: &mut VecDeque<String>,
    renewal: Option<&ConnectionLease>,
) -> Result<DrainOutcome, String> {
    let batch_size = (MAX_UNACKNOWLEDGED - pending.len()).min(64);
    // Keep the retention boundary and the batch in one snapshot. Return only
    // the oldest ID so every reader avoids downloading its full payload again.
    static READ_BATCH: LazyLock<redis::Script> = LazyLock::new(|| redis::Script::new(
        "local session = redis.call('GET', KEYS[1])
         if not session then return { false, false, {} } end
         if KEYS[3] then
            redis.call('ZADD', KEYS[3], ARGV[4], ARGV[3])
            redis.call('EXPIRE', KEYS[3], 60)
         end
         if ARGV[2] == '0' then return { session, false, {} } end
         local batch = redis.call('XRANGE', KEYS[2], '(' .. ARGV[1], '+', 'COUNT', ARGV[2])
         local first_id = false
         if ARGV[1] ~= '0-0' then
            if #batch > 0 then
               local first = redis.call('XRANGE', KEYS[2], '-', '+', 'COUNT', 1)
               first_id = first[1] and first[1][1] or false
            elseif redis.call('XLEN', KEYS[2]) > 0 then
               first_id = ARGV[1]
            end
         end
         return { session, first_id, batch }",
    ));
    let mut read_batch = READ_BATCH.key(format!("session:{}", identity.session_id));
    read_batch.key(stream(&identity.user_id)).arg(after.as_str()).arg(batch_size);
    if let Some(lease) = renewal {
        read_batch.key(&lease.key).arg(&lease.id).arg(now() + CONNECTION_LEASE_MS);
    }
    let response: redis::RedisResult<(Option<String>, Option<String>, StreamRangeReply)> = read_batch
        .invoke_async(&mut app.redis.clone())
        .await;
    let Ok((session, first, batch)) = response else {
        return Ok(DrainOutcome::Retry);
    };
    if !session_belongs_to(session, &identity.user_id) {
        send(socket, json!({"type":"revoked"})).await?;
        return Err("session expired".into());
    }
    if batch_size == 0 {
        return Ok(DrainOutcome::More);
    }
    if after != "0-0" && first.as_deref().is_none_or(|id| cursor(id) > cursor(after)) {
        let Ok(latest) = head(app, &identity.user_id).await else {
            return Ok(DrainOutcome::Retry);
        };
        *after = latest;
        send(socket, json!({"type":"resync", "cursor":after})).await?;
        pending.push_back(after.clone());
        return Ok(DrainOutcome::CaughtUp);
    }
    let has_more = batch.ids.len() == batch_size;
    let mut skipped_tail = false;
    let now = now();
    for event in batch.ids {
        if *app.shutdown.borrow() {
            return Ok(DrainOutcome::CaughtUp);
        }
        let raw: Option<String> = event.get("event");
        let data = raw.and_then(|raw| serde_json::from_str::<Value>(&raw).ok());
        if let Some(mut data) = data.filter(|data| {
            data.is_object() && data["expiresAt"].as_u64().is_none_or(|expires| expires > now)
        }) {
            session_ids::redact_legacy_session_ids(&mut data);
            data["type"] = json!("event");
            data["cursor"] = json!(&event.id);
            send(socket, data).await?;
            pending.push_back(event.id.clone());
            skipped_tail = false;
        } else {
            skipped_tail = true;
        }
        *after = event.id;
    }
    if skipped_tail {
        send(socket, json!({"type":"checkpoint", "cursor":after})).await?;
        pending.push_back(after.clone());
    }
    Ok(if has_more { DrainOutcome::More } else { DrainOutcome::CaughtUp })
}

async fn command(app: App, identity: Identity, input: Value) -> Value {
    let request_id = input["id"].as_str().unwrap_or("").to_owned();
    let operation = input["operation"].as_str().unwrap_or("");
    if uuid::Uuid::parse_str(&request_id).is_err()
        || !matches!(
            operation,
            "typing"
                | "recording"
                | "sending"
                | "presence"
                | "notification-state"
                | "call-signal-send"
                | "call-signal-read"
                | "calls-snapshot"
        )
    {
        return json!({"type":"result", "id":request_id, "status":400, "body":{"ok":false,"error":"Invalid command"}});
    }
    match valid_session(&app,&identity).await {
        Ok(true)=>{},
        Ok(false)=>return json!({"type":"result","id":request_id,"status":401,"body":{"ok":false,"error":"Session expired"}}),
        Err(_)=>return json!({"type":"result","id":request_id,"status":503,"body":{"ok":false,"error":"Session authority unavailable"}}),
    }
    let limit = match operation {
        "call-signal-send" => 600,
        "call-signal-read" => 240,
        "presence" => 60,
        "notification-state" => 180,
        "calls-snapshot" => 120,
        _ => 240,
    };
    let quota = redis::Script::new(
        "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n",
    );
    let count: redis::RedisResult<u64> = quota
        .key(format!(
            "realtime:v1:rate:{}:{operation}",
            identity.session_id
        ))
        .invoke_async(&mut app.redis.clone())
        .await;
    if !matches!(count,Ok(n) if n<=limit) {
        return json!({"type":"result","id":request_id,"status":if count.is_err(){503}else{429},"body":{"ok":false,"error":"Realtime request unavailable"}});
    }
    if operation.starts_with("call-signal-") {
        return match signaling::handle(&app, &identity, operation, &input["input"]).await {
            Ok(data) => {
                json!({"type":"result","id":request_id,"status":200,"body":{"ok":true,"data":data}})
            }
            Err((status, error)) => {
                json!({"type":"result","id":request_id,"status":status,"body":{"ok":false,"error":error}})
            }
        };
    }
    if matches!(operation, "presence" | "notification-state") {
        return match activity::handle(&app, &identity, operation, &input["input"]).await {
            Ok(data) => {
                json!({"type":"result","id":request_id,"status":200,"body":{"ok":true,"data":data}})
            }
            Err((status, error)) => {
                json!({"type":"result","id":request_id,"status":status,"body":{"ok":false,"error":error}})
            }
        };
    }
    // Only Rust can mint this one-use capability. Node applies the existing
    // authoritative membership/privacy checks; no browser-selected recipients.
    let token = uuid::Uuid::new_v4().to_string();
    let data = json!({"identity":identity,"operation":operation,"input":input["input"]});
    let saved: redis::RedisResult<()> = app
        .redis
        .clone()
        .set_ex(format!("realtime:v1:command:{token}"), data.to_string(), 15)
        .await;
    if saved.is_err() {
        return json!({"type":"result","id":request_id,"status":503,"body":{"ok":false,"error":"Realtime unavailable"}});
    }
    match app
        .http
        .post(format!("{}/api/realtime/command", app.app_url))
        .json(&json!({"token":token}))
        .send()
        .await
    {
        Ok(response) => {
            let status = response.status().as_u16();
            let body = response
                .json::<Value>()
                .await
                .unwrap_or(json!({"ok":false,"error":"Invalid command response"}));
            json!({"type":"result","id":request_id,"status":status,"body":body})
        }
        Err(_) => {
            json!({"type":"result","id":request_id,"status":503,"body":{"ok":false,"error":"Command unavailable"}})
        }
    }
}

async fn serve(socket: &mut WebSocket, app: &App) -> Result<(), String> {
    // Tickets travel in the first TLS frame, never in URLs/access logs.
    let mut shutdown = app.shutdown.clone();
    let frame = tokio::select! {
        _ = wait_for_shutdown(&mut shutdown) => return Ok(()),
        frame = tokio::time::timeout(Duration::from_secs(5), socket.recv()) => frame,
    }
        .map_err(|_| "authentication timeout")?
        .ok_or("socket closed")?
        .map_err(|_| "socket closed")?;
    let Message::Text(text) = frame else {
        return Err("authentication required".into());
    };
    let hello: Value = serde_json::from_str(&text).map_err(|_| "invalid authentication")?;
    let ticket = hello["ticket"]
        .as_str()
        .filter(|s| {
            s.len() == 43
                && s.bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
        })
        .ok_or("invalid ticket")?;
    let raw: Option<String> = redis::cmd("GETDEL")
        .arg(format!("realtime:v1:ticket:{ticket}"))
        .query_async(&mut app.redis.clone())
        .await
        .map_err(|_| "authentication unavailable")?;
    let raw = raw.ok_or("ticket expired")?;
    let auth: Value = serde_json::from_str(&raw).map_err(|_| "invalid identity")?;
    if auth["kind"] == "qr" {
        return serve_qr(socket, app, &auth).await;
    }
    let identity: Identity = serde_json::from_str(&raw).map_err(|_| "invalid identity")?;
    if !valid_session(app, &identity).await? {
        return Err("session expired".into());
    }
    let device = hello["deviceId"]
        .as_str()
        .filter(|v| uuid::Uuid::parse_str(v).is_ok())
        .ok_or("invalid device")?
        .to_owned();
    let connection_id = uuid::Uuid::new_v4();
    let lease = ConnectionLease {
        key: format!("realtime:v1:connections:{}", identity.session_id),
        id: connection_id.to_string(),
        heartbeat_offset: Duration::from_millis(u64::from(connection_id.as_bytes()[0]) * 8),
    };
    let script = redis::Script::new(
        "redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',ARGV[1]); if redis.call('ZCARD',KEYS[1]) >= 12 then return 0 end; redis.call('ZADD',KEYS[1],ARGV[2],ARGV[3]); redis.call('EXPIRE',KEYS[1],60); return 1",
    );
    let admitted: i64 = script
        .key(&lease.key)
        .arg(now())
        .arg(now() + CONNECTION_LEASE_MS)
        .arg(&lease.id)
        .invoke_async(&mut app.redis.clone())
        .await
        .map_err(|_| "connection limit unavailable")?;
    if admitted != 1 {
        return Err("too many connections".into());
    }
    let secondary: Vec<Identity> = ["secondary", "third"]
        .iter()
        .filter_map(|key| serde_json::from_value(auth.get(*key)?.clone()).ok())
        .collect();
    let secondary_users: Vec<_> = secondary.iter().map(|v| v.user_id.clone()).collect();
    let result = serve_authenticated(
        socket,
        app,
        &identity,
        &device,
        &hello,
        &lease,
        secondary,
    )
    .await;
    let _: redis::RedisResult<i64> = app.redis.clone().zrem(&lease.key, &lease.id).await;
    // Remove the sender only under the entry lock; a new subscriber cannot race.
    if let dashmap::mapref::entry::Entry::Occupied(entry) =
        app.watchers.entry(identity.user_id.clone())
    {
        if entry.get().receiver_count() == 0 {
            entry.remove();
        }
    }
    for user in secondary_users {
        if let dashmap::mapref::entry::Entry::Occupied(entry) = app.watchers.entry(user) {
            if entry.get().receiver_count() == 0 {
                entry.remove();
            }
        }
    }
    result
}

async fn serve_qr(socket: &mut WebSocket, app: &App, auth: &Value) -> Result<(), String> {
    let token = auth["qrToken"]
        .as_str()
        .filter(|v| uuid::Uuid::parse_str(v).is_ok())
        .ok_or("invalid QR ticket")?;
    let user = format!("qr-{token}");
    let mut wake = app
        .watchers
        .entry(user.clone())
        .or_insert_with(|| watch::channel(0).0)
        .subscribe();
    let result = async {
        let mut shutdown = app.shutdown.clone();
        let mut interval = tokio::time::interval(Duration::from_secs(10));
        let mut previous = String::new();
        let mut last_seen = now();
        loop {
            let raw: Option<String> = app.redis.clone().get(format!("qr-login-token:{token}")).await.map_err(|_| "QR unavailable")?;
            let data: Value = raw.and_then(|v|serde_json::from_str(&v).ok()).unwrap_or(json!({"status":"expired"}));
            if data["status"] != "expired" && data["ownerHash"] != auth["ownerHash"] { return Err("QR ownership changed".into()); }
            let status = data["status"].as_str().unwrap_or("expired");
            if status != previous { send(socket,json!({"type":"qr-status","status":status})).await?; previous=status.into(); }
            if matches!(status,"approved"|"expired") { return Ok(()); }
            tokio::select! {
                _ = wait_for_shutdown(&mut shutdown) => return Ok(()),
                _ = wake.changed() => {},
                _ = interval.tick() => { if now()-last_seen > 45000 { return Err("QR heartbeat expired".into()); } send(socket,json!({"type":"ping"})).await?; },
                frame = socket.recv() => { match frame {Some(Ok(Message::Text(text))) if text.as_str()=="{\"type\":\"pong\"}"=>last_seen=now(),_=>return Ok(())} }
            }
        }
    }.await;
    drop(wake);
    if let dashmap::mapref::entry::Entry::Occupied(entry) = app.watchers.entry(user) {
        if entry.get().receiver_count() == 0 {
            entry.remove();
        }
    }
    result
}

async fn serve_authenticated(
    socket: &mut WebSocket,
    app: &App,
    identity: &Identity,
    device: &str,
    hello: &Value,
    lease: &ConnectionLease,
    secondary: Vec<Identity>,
) -> Result<(), String> {
    let mut wake = app
        .watchers
        .entry(identity.user_id.clone())
        .or_insert_with(|| watch::channel(0).0)
        .subscribe();
    let mut others = Vec::new();
    for other in secondary {
        if other.user_id != identity.user_id && valid_session(app, &other).await? {
            let receiver = app
                .watchers
                .entry(other.user_id.clone())
                .or_insert_with(|| watch::channel(0).0)
                .subscribe();
            others.push((other, receiver));
        }
    }
    let latest = head(app, &identity.user_id).await?;
    let requested = hello["cursor"].as_str().filter(|v| cursor(v).is_some());
    let mut after = requested
        .filter(|v| cursor(v) <= cursor(&latest))
        .unwrap_or(&latest)
        .to_string();
    let mut pending = VecDeque::new();
    send(socket, json!({"type":"ready", "userId":identity.user_id,"sessionId":identity.session_id,"cursor":after,"probe":true})).await?;
    if requested.is_none() || requested.is_some_and(|v| cursor(v) > cursor(&latest)) {
        send(socket, json!({"type":"resync","cursor":after})).await?;
        pending.push_back(after.clone());
    }
    let mut needs_drain = true;
    let mut renew_lease = false;
    let mut next_drain = Instant::now();
    let mut account_changed = None;
    let mut next_account_check = Instant::now();
    let period = Duration::from_secs(10);
    let mut interval = tokio::time::interval_at(Instant::now() + period + lease.heartbeat_offset, period);
    interval.set_missed_tick_behavior(MissedTickBehavior::Delay);
    let mut last_seen = Instant::now();
    let (results_tx, mut results_rx) = mpsc::channel::<Value>(16);
    let work = Arc::new(Semaphore::new(8));
    let mut command_window = (Instant::now(), 0_u32);
    let mut shutdown = app.shutdown.clone();
    loop {
        tokio::select! {
            _ = wait_for_shutdown(&mut shutdown) => return Ok(()),
            index = async {
                let waits = others.iter_mut().map(|(_, rx)| Box::pin(rx.changed()));
                futures_util::future::select_all(waits).await.1
            }, if !others.is_empty() && account_changed.is_none() => {
                account_changed = Some(index);
            },
            _ = tokio::time::sleep_until(next_account_check), if account_changed.is_some() => {
                if let Some(index) = account_changed.take() {
                    let other = &others[index].0;
                    match valid_session(app, other).await {
                        Ok(true) => {
                            // Only an invalidation crosses account boundaries.
                            send(socket,json!({"type":"account-changed","userId":other.user_id})).await?;
                        }
                        Ok(false) => { others.swap_remove(index); }
                        Err(_) => {
                            account_changed = Some(index);
                            next_account_check = Instant::now() + Duration::from_secs(1);
                        }
                    }
                }
            },
            changed = wake.changed() => {
                changed.map_err(|_| "dispatcher closed")?;
                needs_drain = true;
            },
            _ = tokio::time::sleep_until(next_drain), if needs_drain && (pending.len() < MAX_UNACKNOWLEDGED || renew_lease) => {
                match drain(socket, app, identity, &mut after, &mut pending, renew_lease.then_some(lease)).await? {
                    DrainOutcome::CaughtUp => {
                        needs_drain = false;
                        renew_lease = false;
                    }
                    DrainOutcome::More => renew_lease = false,
                    // Fail closed on data delivery while Redis is unavailable.
                    // A brief outage shouldn't cause every already-open socket to reconnect.
                    DrainOutcome::Retry => next_drain = Instant::now() + Duration::from_secs(1),
                }
            },
            _ = interval.tick() => {
                if last_seen.elapsed() > Duration::from_millis(CONNECTION_LEASE_MS) { return Err("heartbeat expired".into()); }
                renew_lease = true;
                needs_drain = true;
                send(socket, json!({"type":"ping", "at":now()})).await?;
            },
            Some(result) = results_rx.recv() => { send(socket, result).await?; },
            frame = socket.recv() => {
                let frame = frame.ok_or("socket closed")?.map_err(|_| "socket closed")?;
                match frame {
                    Message::Close(_) => return Ok(()),
                    Message::Pong(_) => last_seen = Instant::now(),
                    Message::Text(text) => {
                        let value: Value = serde_json::from_str(&text).map_err(|_| "invalid frame")?;
                        match value["type"].as_str() {
                            Some("pong") => last_seen = Instant::now(),
                            Some("probe") => {
                                last_seen = Instant::now();
                                send(socket, json!({"type":"probe-ack"})).await?;
                            },
                            Some("ack") => {
                                if let Some(ack) = value["cursor"].as_str().filter(|v| accept_ack(&mut pending, v)) {
                                    let _: redis::RedisResult<()> = app.redis.clone().set_ex(format!("realtime:v1:ack:{}:{device}",identity.session_id),ack,604800).await;
                                }
                            },
                            Some("command") => {
                                if command_window.0.elapsed() >= Duration::from_secs(60) { command_window = (Instant::now(),0); }
                                let Some(request_id) = value["id"].as_str().filter(|id| uuid::Uuid::parse_str(id).is_ok()) else { continue; };
                                if command_window.1 >= 900 {
                                    send(socket, json!({"type":"result","id":request_id,"status":429,"body":{"ok":false,"error":"Command rate exceeded"}})).await?;
                                    continue;
                                }
                                command_window.1 += 1;
                                let Ok(permit) = work.clone().try_acquire_owned() else {
                                    send(socket, json!({"type":"result","id":request_id,"status":429,"body":{"ok":false,"error":"Command backlog exceeded"}})).await?;
                                    continue;
                                };
                                let app = app.clone(); let identity = identity.clone(); let tx = results_tx.clone();
                                tokio::spawn(async move { let _permit = permit; let result = command(app,identity,value).await; let _ = tx.send(result).await; });
                            },
                            _ => return Err("unknown frame".into()),
                        }
                    },
                    _ => {},
                }
            }
        }
    }
}

async fn dispatcher(app: App) {
    loop {
        let run = async {
            let mut subscriber = app.client.get_async_pubsub().await?;
            subscriber.psubscribe("realtime:v1:notify:*").await?;
            // Wake all readers after reconnect; streams fill any pub/sub gap.
            for sender in app.watchers.iter() {
                sender.send_modify(|v| *v = v.wrapping_add(1));
            }
            let mut messages = subscriber.on_message();
            while let Some(message) = messages.next().await {
                if let Some(user) = message
                    .get_channel_name()
                    .strip_prefix("realtime:v1:notify:")
                {
                    if let Some(sender) = app.watchers.get(user) {
                        sender.send_modify(|v| *v = v.wrapping_add(1));
                    }
                }
            }
            Ok::<(), redis::RedisError>(())
        }
        .await;
        tracing::warn!(failed = run.is_err(), "redis subscriber reconnecting");
        tokio::time::sleep(Duration::from_secs(1)).await;
    }
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    if std::env::args().nth(1).as_deref() == Some("--healthcheck") {
        reqwest::Client::builder()
            .no_proxy()
            .timeout(Duration::from_secs(2))
            .build()?
            .get("http://127.0.0.1:3011/health")
            .send()
            .await?
            .error_for_status()?;
        return Ok(());
    }
    tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::from_default_env())
        .init();
    let client = redis::Client::open(std::env::var("REDIS_URL")?)?;
    let redis = ConnectionManager::new_with_config(client.clone(),redis::aio::ConnectionManagerConfig::new()
        .set_connection_timeout(Some(Duration::from_secs(2))).set_response_timeout(Some(Duration::from_secs(2)))).await?;
    let origins: Vec<String> = std::env::var("REALTIME_ALLOWED_ORIGINS")?
        .split(',')
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty())
        .collect();
    if origins.is_empty() {
        return Err("REALTIME_ALLOWED_ORIGINS cannot be empty".into());
    }
    let (shutdown_tx, shutdown) = watch::channel(false);
    let slots = Arc::new(Semaphore::new(MAX_SOCKETS as usize));
    let app = App {
        redis,
        client,
        watchers: Arc::new(DashMap::new()),
        origins: Arc::new(origins),
        slots: slots.clone(),
        shutdown,
        http: reqwest::Client::builder()
            .timeout(Duration::from_secs(10))
            .redirect(reqwest::redirect::Policy::none())
            .build()?,
        app_url: std::env::var("REALTIME_APP_URL")
            .unwrap_or_else(|_| "http://app:3000".into())
            .trim_end_matches('/')
            .to_owned(),
    };
    tokio::spawn(dispatcher(app.clone()));
    if let Ok(pem) = std::env::var("WEB_PUSH_PRIVATE_KEY_PEM") {
        // Reject a misconfigured key at startup, not after accepting jobs.
        web_push::VapidSignatureBuilder::from_pem_no_sub(pem.as_bytes())
            .map_err(|_| "invalid WEB_PUSH_PRIVATE_KEY_PEM")?;
        tokio::spawn(push::worker(app.clone(), pem));
    } else {
        tracing::warn!("Web Push worker disabled: no VAPID key configured");
    }
    let server = Router::new()
        .route("/health", get(health))
        .route("/realtime/ws", get(upgrade))
        .with_state(app);
    let listener = tokio::net::TcpListener::bind(
        std::env::var("REALTIME_BIND").unwrap_or_else(|_| "0.0.0.0:3011".into()),
    )
    .await?
    .tap_io(|socket| {
        // Avoid TCP coalescing delays for small interactive WebSocket frames.
        if let Err(error) = socket.set_nodelay(true) {
            tracing::debug!(%error, "could not disable TCP coalescing");
        }
    });
    #[cfg(unix)]
    let mut terminate = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())?;
    axum::serve(listener, server)
        .with_graceful_shutdown(async move {
            #[cfg(unix)]
            tokio::select! {
                _ = tokio::signal::ctrl_c() => {},
                _ = terminate.recv() => {},
            }
            #[cfg(not(unix))]
            let _ = tokio::signal::ctrl_c().await;
            shutdown_tx.send_replace(true);
        })
        .await?;
    // Axum no longer owns upgraded connections. Wait for their close frames
    // and Redis slot cleanup, bounded below the container's stop grace period.
    if tokio::time::timeout(Duration::from_secs(10), slots.acquire_many(MAX_SOCKETS))
        .await
        .is_err()
    {
        tracing::warn!("websocket shutdown deadline exceeded");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn cursors_compare_numerically() {
        assert!(cursor("10-0") > cursor("9-99"));
        assert_eq!(cursor("1-2-3"), None);
        assert_eq!(cursor("-1-2"), None);
        assert_eq!(cursor("../../private"), None);
    }
}
