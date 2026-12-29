use super::*;

pub async fn handle(
    app: &App,
    identity: &Identity,
    operation: &str,
    input: &Value,
) -> Result<Value, (u16, &'static str)> {
    if operation == "presence" {
        let ids = input["userIds"]
            .as_array()
            .ok_or((400, "Invalid presence request"))?;
        if ids.len() > 200
            || ids.iter().any(|v| {
                v.as_str().is_none_or(|s| {
                    s.is_empty()
                        || s.len() > 128
                        || !s.bytes().all(|c| {
                            c.is_ascii_alphanumeric() || c == b'-' || c == b'_' || c == b':'
                        })
                })
            })
        {
            return Err((400, "Invalid presence ids"));
        }
        let keys: Vec<_> = ids
            .iter()
            .map(|v| {
                format!(
                    "presence:interaction:v1:{}:{}",
                    identity.user_id.replace(':', "%3A"),
                    v.as_str().unwrap().replace(':', "%3A")
                )
            })
            .collect();
        let values: Vec<Option<String>> = if keys.is_empty() {
            vec![]
        } else {
            app.redis
                .clone()
                .mget(keys)
                .await
                .map_err(|_| (503, "Presence unavailable"))?
        };
        let mut remaining = serde_json::Map::new();
        for (id, expiry) in ids.iter().zip(values) {
            if let Some(expires) = expiry.and_then(|s| s.parse::<u64>().ok()) {
                let time = now();
                if expires > time && expires - time <= 30000 {
                    remaining.insert(id.as_str().unwrap().into(), json!(expires - time));
                }
            }
        }
        Ok(
            json!({"onlineUserIds":remaining.keys().collect::<Vec<_>>(),"onlineExpiresInMsByUserId":remaining,"lastSeenAtByUserId":{},"hiddenLastSeenUserIds":ids}),
        )
    } else {
        if input["userId"] != identity.user_id {
            return Err((409, "Account changed"));
        }
        let tab = input["tabId"]
            .as_str()
            .and_then(|v| uuid::Uuid::parse_str(v).ok())
            .ok_or((400, "Invalid tab"))?;
        let chat = if input["chatId"].is_null() {
            None
        } else {
            Some(
                input["chatId"]
                    .as_str()
                    .filter(|s| !s.trim().is_empty() && s.len() <= 128)
                    .ok_or((400, "Invalid chat"))?
                    .trim()
                    .to_lowercase(),
            )
        };
        let muted = input.get("mutedChatIds");
        if muted.is_some_and(|v| {
            v.as_array().is_none_or(|a| {
                a.len() > 1000 || a.iter().any(|v| v.as_str().is_none_or(|s| s.len() > 128))
            })
        }) {
            return Err((400, "Invalid mute settings"));
        }
        let slot = format!("{}:{tab}", identity.session_id);
        let key = format!("notifications:view:v1:{}:{slot}", identity.user_id);
        let index = format!("notifications:views:v1:{}", identity.user_id);
        let mut pipe = redis::pipe();
        pipe.atomic();
        if let Some(chat) = chat {
            pipe.cmd("SET")
                .arg(&key)
                .arg(chat)
                .arg("EX")
                .arg(20)
                .ignore()
                .cmd("SADD")
                .arg(&index)
                .arg(&slot)
                .ignore()
                .cmd("EXPIRE")
                .arg(&index)
                .arg(60)
                .ignore();
        } else {
            pipe.cmd("DEL")
                .arg(&key)
                .ignore()
                .cmd("SREM")
                .arg(&index)
                .arg(&slot)
                .ignore();
        }
        if let Some(muted) = muted {
            pipe.cmd("SET")
                .arg(format!(
                    "realtime:v1:muted:{}:{}",
                    identity.user_id, identity.session_id
                ))
                .arg(muted.to_string())
                .arg("EX")
                .arg(2592000)
                .ignore();
        }
        let _: () = pipe
            .query_async(&mut app.redis.clone())
            .await
            .map_err(|_| (503, "Notification state unavailable"))?;
        Ok(json!({"ok":true}))
    }
}
