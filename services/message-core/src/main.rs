use axum::{
    Json, Router,
    body::Bytes,
    extract::{DefaultBodyLimit, Request, State},
    http::{HeaderMap, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use deadpool_postgres::{Manager, ManagerConfig, Pool, RecyclingMethod, Runtime};
use hmac::{Hmac, Mac};
use redis::aio::ConnectionManager;
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::Sha256;
use std::{
    sync::Arc,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tokio::sync::Semaphore;
use tokio_postgres::NoTls;

const DIRECT: &str = include_str!("../sql/create-direct.sql");
const GROUP: &str = include_str!("../sql/create-group.sql");
const CHANNEL: &str = include_str!("../sql/create-channel.sql");

#[derive(Clone)]
struct App {
    redis: ConnectionManager,
    pool: Pool,
    work: Arc<Semaphore>,
    auth_key: Arc<Vec<u8>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Grant {
    user_id: String,
    session_id: String,
    issued_at: u64,
    nonce: String,
    message: Value,
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
type Failure = (u16, &'static str);
fn failure((status, error): Failure) -> Response {
    (
        StatusCode::from_u16(status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR),
        Json(json!({"ok":false,"error":error})),
    )
        .into_response()
}

fn identifier(value: &Value) -> bool {
    value
        .as_str()
        .is_some_and(|s| !s.is_empty() && s.len() <= 128 && !s.chars().any(char::is_control))
}
fn validate(grant: &Grant) -> Result<&'static str, Failure> {
    if grant.issued_at > now() + 1000
        || now().saturating_sub(grant.issued_at) > 15_000
        || !identifier(&json!(grant.user_id))
        || !identifier(&json!(grant.session_id))
        || uuid::Uuid::parse_str(&grant.nonce).is_err()
    {
        return Err((403, "Expired command"));
    }
    let m = &grant.message;
    if m["senderId"] != grant.user_id
        || !identifier(&m["scopeId"])
        || !identifier(&m["messageId"])
        || m["replyToMessageId"]
            .as_str()
            .is_some_and(|_| !identifier(&m["replyToMessageId"]))
        || !m["cipherText"]
            .as_str()
            .is_some_and(|s| (24..=1_900_000).contains(&s.len()))
        || !m["iv"].as_str().is_some_and(|s| s.len() == 16)
    {
        return Err((400, "Invalid message command"));
    }
    match m["kind"].as_str() {
        Some("direct" | "saved") => {
            if m["kind"] == "direct" && !identifier(&m["peerId"]) {
                return Err((400, "Missing peer"));
            }
            for field in ["encryptedKeyForSender", "encryptedKeyForRecipient"] {
                if !m[field]
                    .as_str()
                    .is_some_and(|s| (344..=1368).contains(&s.len()))
                {
                    return Err((400, "Invalid wrapped key"));
                }
            }
            Ok(DIRECT)
        }
        Some("group" | "channel") => {
            if !m["keyVersion"]
                .as_i64()
                .is_some_and(|n| n > 0 && n <= i32::MAX as i64)
            {
                return Err((400, "Invalid key version"));
            }
            Ok(if m["kind"] == "group" { GROUP } else { CHANNEL })
        }
        _ => Err((400, "Unsupported message kind")),
    }
}

fn db_error(error: &tokio_postgres::Error) -> Failure {
    if let Some(db) = error.as_db_error() {
        match db.message() {
            "ECLIPSE_KEY_ROTATION_REQUIRED" => return (409, "ECLIPSE_KEY_ROTATION_REQUIRED"),
            "ECLIPSE_MEMBERSHIP_REQUIRED" => return (403, "ECLIPSE_MEMBERSHIP_REQUIRED"),
            _ => {}
        }
        match db.code().code() {
            "23505" => return (409, "Message identifier already used"),
            "23503" => return (409, "Conversation changed; reload the chat"),
            "55P03" | "57014" | "40P01" => {
                return (
                    503,
                    "Message store busy; retry with the same message identifier",
                );
            }
            _ => {}
        }
    }
    // Do not log database errors containing query details or encryption envelopes.
    tracing::warn!("message store operation failed");
    (503, "Message store unavailable")
}

fn unhex(value: &str) -> Option<Vec<u8>> {
    if value.len() != 64 || !value.bytes().all(|c| c.is_ascii_hexdigit()) {
        return None;
    }
    value
        .as_bytes()
        .chunks_exact(2)
        .map(|part| u8::from_str_radix(std::str::from_utf8(part).ok()?, 16).ok())
        .collect()
}
fn verify_signature(key: &[u8], signature: &str, body: &[u8]) -> Result<(), Failure> {
    let tag = unhex(signature).ok_or((403, "Invalid command signature"))?;
    let mut mac =
        Hmac::<Sha256>::new_from_slice(key).map_err(|_| (503, "Command authority unavailable"))?;
    mac.update(b"eclipse:message-core:v1:");
    mac.update(body);
    mac.verify_slice(&tag)
        .map_err(|_| (403, "Invalid command signature"))
}

async fn execute(app: &App, grant: Grant) -> Result<Value, Failure> {
    let sql = validate(&grant)?;
    // Session validation and replay admission share one atomic Redis operation.
    // A Node-signed command never authorizes an already revoked session.
    let admission: i64 = redis::Script::new("local raw=redis.call('GET',KEYS[1]); if not raw then return 0 end; local ok,s=pcall(cjson.decode,raw); if not ok or s.userId ~= ARGV[1] then return 0 end; if not redis.call('SET',KEYS[2],'1','EX',20,'NX') then return -1 end; return 1")
        .key(format!("session:{}",grant.session_id)).key(format!("message-core:v1:nonce:{}",grant.nonce)).arg(&grant.user_id)
        .invoke_async(&mut app.redis.clone()).await.map_err(|_| (503,"Session authority unavailable"))?;
    match admission {
        1 => {}
        0 => return Err((401, "Session expired")),
        _ => return Err((403, "Command already used")),
    }
    let mut client = app
        .pool
        .get()
        .await
        .map_err(|_| (503, "Message store busy"))?;
    // Shared writes acquire the same lock as membership removal/key publication
    // BEFORE taking the statement snapshot. Existing DB triggers remain active.
    let row = if matches!(grant.message["kind"].as_str(), Some("group" | "channel")) {
        let transaction = client.transaction().await.map_err(|e| db_error(&e))?;
        let lock = format!(
            "{}-e2e:{}",
            grant.message["kind"].as_str().unwrap(),
            grant.message["scopeId"].as_str().unwrap()
        );
        transaction
            .query_one("SELECT pg_advisory_xact_lock(hashtext($1))", &[&lock])
            .await
            .map_err(|e| db_error(&e))?;
        let statement = transaction
            .prepare_cached(sql)
            .await
            .map_err(|e| db_error(&e))?;
        let row = transaction
            .query_one(&statement, &[&grant.message])
            .await
            .map_err(|e| db_error(&e))?;
        transaction.commit().await.map_err(|e| db_error(&e))?;
        row
    } else {
        // A data-modifying CTE is already atomic: no extra BEGIN/COMMIT round trips.
        let statement = client.prepare_cached(sql).await.map_err(|e| db_error(&e))?;
        client
            .query_one(&statement, &[&grant.message])
            .await
            .map_err(|e| db_error(&e))?
    };
    if !row.get::<_, bool>("authorized") {
        return Err((403, "Not authorized to send to this conversation"));
    }
    let message: Option<Value> = row.get("message");
    let message = message.ok_or((409, "Message identifier already used for different content"))?;
    Ok(message)
}

async fn admit(State(app): State<App>, request: Request, next: Next) -> Response {
    if request.headers().contains_key("origin")
        || request.headers().contains_key("cookie")
        || request
            .headers()
            .get("x-eclipse-core-signature")
            .and_then(|h| h.to_str().ok())
            .and_then(unhex)
            .is_none()
    {
        return failure((403, "Internal endpoint"));
    }
    // Admit before body extraction: a burst of large encrypted messages cannot
    // allocate unbounded request buffers while waiting for the database pool.
    let Ok(_slot) = app.work.clone().try_acquire_owned() else {
        return failure((503, "Message store busy"));
    };
    match tokio::time::timeout(Duration::from_secs(8), next.run(request)).await {
        Ok(response) => response,
        Err(_) => failure((503, "Message store request timed out")),
    }
}

async fn create(State(app): State<App>, headers: HeaderMap, body: Bytes) -> Response {
    // Internal capabilities are not browser credentials. No cookie/Origin path.
    if headers.contains_key("origin") || headers.contains_key("cookie") {
        return failure((403, "Internal endpoint"));
    }
    if let Err(error) = verify_signature(
        &app.auth_key,
        headers
            .get("x-eclipse-core-signature")
            .and_then(|h| h.to_str().ok())
            .unwrap_or(""),
        &body,
    ) {
        return failure(error);
    }
    let grant: Grant = match serde_json::from_slice(&body) {
        Ok(value) => value,
        Err(_) => return failure((400, "Invalid command")),
    };
    let start = std::time::Instant::now();
    let response = match execute(&app, grant).await {
        Ok(message) => (StatusCode::OK, Json(json!({"ok":true,"message":message}))).into_response(),
        Err(error) => failure(error),
    };
    tracing::debug!(
        duration_us = start.elapsed().as_micros() as u64,
        status = response.status().as_u16(),
        "message write"
    );
    response
}

async fn health(State(app): State<App>) -> StatusCode {
    let redis: redis::RedisResult<String> =
        redis::cmd("PING").query_async(&mut app.redis.clone()).await;
    if redis.is_err() {
        return StatusCode::SERVICE_UNAVAILABLE;
    }
    match app.pool.get().await {
        Ok(client) if client.simple_query("SELECT 1").await.is_ok() => StatusCode::OK,
        _ => StatusCode::SERVICE_UNAVAILABLE,
    }
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    if std::env::args().any(|arg| arg == "--healthcheck") {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let healthy = tokio::time::timeout(Duration::from_secs(2), async {
            let mut stream = tokio::net::TcpStream::connect("127.0.0.1:3012").await?;
            stream
                .write_all(b"GET /health HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n")
                .await?;
            let mut status = [0_u8; 12];
            stream.read_exact(&mut status).await?;
            Ok::<bool, std::io::Error>(&status == b"HTTP/1.1 200")
        })
        .await;
        return if matches!(healthy, Ok(Ok(true))) {
            Ok(())
        } else {
            Err("Message core is not healthy".into())
        };
    }
    tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::from_default_env())
        .init();
    let mut database: tokio_postgres::Config =
        std::env::var("MESSAGE_CORE_DATABASE_URL")?.parse()?;
    database
        .connect_timeout(Duration::from_secs(3))
        .options("-c statement_timeout=5000 -c lock_timeout=1500 -c timezone=UTC");
    let manager = Manager::from_config(
        database,
        NoTls,
        ManagerConfig {
            recycling_method: RecyclingMethod::Fast,
        },
    );
    let pool = Pool::builder(manager)
        .max_size(4)
        .runtime(Runtime::Tokio1)
        .wait_timeout(Some(Duration::from_secs(2)))
        .build()?;
    {
        let client = pool.get().await?;
        for sql in [DIRECT, GROUP, CHANNEL] {
            client.prepare_cached(sql).await?;
        }
        let row = client.query_one("SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgname IN ('eclipse_group_message_key','eclipse_channel_post_key','eclipse_group_member_removed','eclipse_channel_member_removed') AND tgenabled <> 'D'", &[]).await?;
        if row.get::<_, i64>(0) != 4 {
            return Err("Shared-chat key rotation guards are not installed".into());
        }
    }
    let client = redis::Client::open(std::env::var("REDIS_URL")?)?;
    let redis = ConnectionManager::new_with_config(
        client,
        redis::aio::ConnectionManagerConfig::new()
            .set_connection_timeout(Some(Duration::from_secs(2)))
            .set_response_timeout(Some(Duration::from_secs(2))),
    )
    .await?;
    let auth_key = unhex(&std::env::var("MESSAGE_CORE_AUTH_KEY")?)
        .ok_or("MESSAGE_CORE_AUTH_KEY must contain 32 random bytes encoded as hex")?;
    let app = App {
        redis,
        pool,
        work: Arc::new(Semaphore::new(24)),
        auth_key: Arc::new(auth_key),
    };
    let router = Router::new()
        .route("/health", get(health))
        .route(
            "/internal/messages/create",
            post(create).layer(middleware::from_fn_with_state(app.clone(), admit)),
        )
        .layer(DefaultBodyLimit::max(2_100_000))
        .with_state(app);
    let listener = tokio::net::TcpListener::bind(
        std::env::var("MESSAGE_CORE_BIND").unwrap_or_else(|_| "0.0.0.0:3012".into()),
    )
    .await?;
    axum::serve(listener, router)
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn grant() -> Grant {
        Grant {
            user_id: "alice".into(),
            session_id: "session".into(),
            nonce: uuid::Uuid::new_v4().to_string(),
            issued_at: now(),
            message: json!({"kind":"direct","senderId":"alice","peerId":"bob","scopeId":"chat","messageId":"message","cipherText":"x".repeat(24),"iv":"x".repeat(16),"encryptedKeyForSender":"x".repeat(344),"encryptedKeyForRecipient":"x".repeat(344)}),
        }
    }
    #[test]
    fn binds_sender_and_limits_payloads() {
        let mut g = grant();
        assert!(validate(&g).is_ok());
        g.message["senderId"] = json!("bob");
        assert!(validate(&g).is_err());
        let mut g = grant();
        g.message["cipherText"] = json!("x".repeat(1_900_001));
        assert!(validate(&g).is_err());
    }
    #[test]
    fn rejects_unsupported_or_expired_commands() {
        let mut g = grant();
        g.issued_at = now() - 16_000;
        assert!(validate(&g).is_err());
        let mut g = grant();
        g.message["kind"] = json!("secret");
        assert!(validate(&g).is_err());
        let mut g = grant();
        g.issued_at = now() + 60_000;
        assert!(validate(&g).is_err());
    }
    #[test]
    fn shared_messages_require_positive_key_version() {
        let mut g = grant();
        g.message["kind"] = json!("group");
        assert!(validate(&g).is_err());
        g.message["keyVersion"] = json!(1);
        assert_eq!(validate(&g).unwrap(), GROUP);
    }
    #[test]
    fn authenticates_exact_bytes_and_protocol_domain() {
        let key = [7; 32];
        let mut mac = Hmac::<Sha256>::new_from_slice(&key).unwrap();
        mac.update(b"eclipse:message-core:v1:");
        mac.update(b"body");
        let signature = mac
            .finalize()
            .into_bytes()
            .iter()
            .map(|v| format!("{v:02x}"))
            .collect::<String>();
        assert!(verify_signature(&key, &signature, b"body").is_ok());
        assert!(verify_signature(&key, &signature, b"Body").is_err());
        assert!(verify_signature(&[8; 32], &signature, b"body").is_err());
        assert!(verify_signature(&key, "garbage", b"body").is_err());
    }
}
