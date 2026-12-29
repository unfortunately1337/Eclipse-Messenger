use super::*;
use redis::streams::{StreamAutoClaimReply, StreamReadReply};
use web_push::{
    ContentEncoding, SubscriptionInfo, Urgency, VapidSignatureBuilder, WebPushMessageBuilder,
};

const QUEUE: &str = "realtime:v1:push";
const GROUP: &str = "delivery";

fn allowed_endpoint(endpoint: &str) -> bool {
    let Ok(url) = reqwest::Url::parse(endpoint) else {
        return false;
    };
    let host = url.host_str().unwrap_or("");
    url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && url.port().is_none()
        && url.fragment().is_none()
        && (matches!(
            host,
            "fcm.googleapis.com"
                | "updates.push.services.mozilla.com"
                | "push.services.mozilla.com"
                | "web.push.apple.com"
        ) || host.ends_with(".notify.windows.com"))
}

async fn visible(app: &App, user: &str, chat: &str) -> Result<bool, redis::RedisError> {
    let slots: Vec<String> = app
        .redis
        .clone()
        .smembers(format!("notifications:views:v1:{user}"))
        .await?;
    if slots.is_empty() {
        return Ok(false);
    }
    let keys: Vec<_> = slots
        .iter()
        .map(|slot| format!("notifications:view:v1:{user}:{slot}"))
        .collect();
    let chats: Vec<Option<String>> = app.redis.clone().mget(keys).await?;
    Ok(chats
        .iter()
        .flatten()
        .any(|value| value == &chat.trim().to_lowercase()))
}

async fn deliver(app: &App, job: &Value, pem: &str) -> Result<(), String> {
    let user = job["userId"].as_str().ok_or("invalid job")?;
    let id = job["id"].as_str().ok_or("invalid job")?;
    let expires = job["expiresAt"].as_u64().ok_or("invalid job")?;
    if expires <= now() {
        return Ok(());
    }
    let payload = &job["data"];
    let chat = payload["chatId"].as_str().unwrap_or("");
    if !chat.is_empty()
        && visible(app, user, chat)
            .await
            .map_err(|_| "visibility unavailable")?
    {
        return Ok(());
    }
    if payload["state"] == "ringing" {
        let call_id = payload["callId"].as_str().ok_or("missing call")?;
        let raw: Option<String> = app
            .redis
            .clone()
            .get(format!("calls:v1:record:{call_id}"))
            .await
            .map_err(|_| "call unavailable")?;
        let call = raw
            .and_then(|r| serde_json::from_str::<Value>(&r).ok())
            .unwrap_or(Value::Null);
        if call["status"] != "ringing"
            || call["callerId"] == user
            || !call["invitedIds"]
                .as_array()
                .is_some_and(|ids| ids.iter().any(|v| v == user))
        {
            return Ok(());
        }
    }
    let ids: Vec<String> = app
        .redis
        .clone()
        .smembers(format!("realtime:v1:subscriptions:{user}"))
        .await
        .map_err(|_| "subscriptions unavailable")?;
    let bytes = payload.to_string().into_bytes();
    if bytes.len() > 3052 {
        return Err("push payload too large".into());
    }
    let mut failed = false;
    for subscription_id in ids {
        if expires <= now() {
            break;
        }
        let key = format!("realtime:v1:subscription:{user}:{subscription_id}");
        let raw: Option<String> = app
            .redis
            .clone()
            .get(&key)
            .await
            .map_err(|_| "subscription unavailable")?;
        let Some(record) = raw.and_then(|r| serde_json::from_str::<Value>(&r).ok()) else {
            let _: redis::RedisResult<i64> = app
                .redis
                .clone()
                .srem(
                    format!("realtime:v1:subscriptions:{user}"),
                    &subscription_id,
                )
                .await;
            continue;
        };
        let identity = Identity {
            user_id: user.into(),
            session_id: record["sessionId"].as_str().unwrap_or("").into(),
        };
        let session: Option<String> = app
            .redis
            .clone()
            .get(format!("session:{}", identity.session_id))
            .await
            .map_err(|_| "session unavailable")?;
        if !session
            .and_then(|r| serde_json::from_str::<Value>(&r).ok())
            .is_some_and(|s| s["userId"] == user)
        {
            continue;
        }
        let muted: Option<String> = app
            .redis
            .clone()
            .get(format!("realtime:v1:muted:{user}:{}", identity.session_id))
            .await
            .map_err(|_| "mute state unavailable")?;
        let muted = muted
            .and_then(|r| serde_json::from_str::<Value>(&r).ok())
            .unwrap_or_else(|| record["mutedChatIds"].clone());
        if !chat.is_empty()
            && muted.as_array().is_some_and(|items| {
                items
                    .iter()
                    .any(|v| v.as_str().is_some_and(|v| v.eq_ignore_ascii_case(chat)))
            })
        {
            continue;
        }
        let sent_key = format!("realtime:v1:push-sent:{id}:{subscription_id}");
        if app
            .redis
            .clone()
            .exists::<_, bool>(&sent_key)
            .await
            .map_err(|_| "dedup unavailable")?
        {
            continue;
        }
        let subscription: SubscriptionInfo = serde_json::from_value(record["subscription"].clone())
            .map_err(|_| "invalid subscription")?;
        if !allowed_endpoint(&subscription.endpoint) {
            continue;
        }
        let mut signature = VapidSignatureBuilder::from_pem(pem.as_bytes(), &subscription)
            .map_err(|_| "invalid VAPID key")?;
        signature.add_claim(
            "sub",
            std::env::var("WEB_PUSH_SUBJECT").unwrap_or_else(|_| "mailto:support@eclip.su".into()),
        );
        let mut builder = WebPushMessageBuilder::new(&subscription);
        builder.set_payload(ContentEncoding::Aes128Gcm, &bytes);
        builder.set_vapid_signature(signature.build().map_err(|_| "VAPID signature failed")?);
        builder.set_ttl(((expires - now()).div_ceil(1000).clamp(1, 600)) as u32);
        builder.set_urgency(if payload["type"] == "call" {
            Urgency::High
        } else {
            Urgency::Normal
        });
        let encrypted = builder.build().map_err(|_| "push encryption failed")?;
        // Reuse the TLS pool and forbid redirects. Endpoint hosts are validated
        // both when stored and when sent; no arbitrary browser-selected URLs.
        let mut request = app
            .http
            .post(encrypted.endpoint.to_string())
            .header("TTL", encrypted.ttl)
            .header(
                "Urgency",
                if payload["type"] == "call" {
                    "high"
                } else {
                    "normal"
                },
            );
        if let Some(content) = encrypted.payload {
            request = request
                .header("Content-Encoding", content.content_encoding.to_str())
                .header("Content-Type", "application/octet-stream");
            for (name, value) in content.crypto_headers {
                request = request.header(name, value);
            }
            request = request.body(content.content);
        }
        match request.send().await {
            Ok(response) if response.status().is_success() => {
                let _: () = app
                    .redis
                    .clone()
                    .set_ex(sent_key, "1", 86400)
                    .await
                    .map_err(|_| "push receipt unavailable")?;
            }
            Ok(response) if matches!(response.status().as_u16(), 404 | 410) => {
                let _: redis::RedisResult<i64> = app.redis.clone().del(&key).await;
                let _: redis::RedisResult<i64> = app
                    .redis
                    .clone()
                    .srem(
                        format!("realtime:v1:subscriptions:{user}"),
                        &subscription_id,
                    )
                    .await;
            }
            _ => failed = true,
        }
    }
    if failed {
        Err("push service temporarily unavailable".into())
    } else {
        Ok(())
    }
}

pub async fn worker(app: App, pem: String) {
    let consumer = uuid::Uuid::new_v4().to_string();
    let _: redis::RedisResult<String> = redis::cmd("XGROUP")
        .arg("CREATE")
        .arg(QUEUE)
        .arg(GROUP)
        .arg("0")
        .arg("MKSTREAM")
        .query_async(&mut app.redis.clone())
        .await;
    loop {
        let batch = async {
            let claimed: StreamAutoClaimReply = redis::cmd("XAUTOCLAIM")
                .arg(QUEUE)
                .arg(GROUP)
                .arg(&consumer)
                .arg(60000)
                .arg("0-0")
                .arg("COUNT")
                .arg(8)
                .query_async(&mut app.redis.clone())
                .await?;
            let mut entries = claimed.claimed;
            if entries.is_empty() {
                let reply: StreamReadReply = redis::cmd("XREADGROUP")
                    .arg("GROUP")
                    .arg(GROUP)
                    .arg(&consumer)
                    .arg("COUNT")
                    .arg(8)
                    .arg("STREAMS")
                    .arg(QUEUE)
                    .arg(">")
                    .query_async(&mut app.redis.clone())
                    .await?;
                entries.extend(reply.keys.into_iter().flat_map(|key| key.ids));
            }
            Ok::<_, redis::RedisError>(entries)
        }
        .await;
        match batch {
            Ok(entries) if !entries.is_empty() => {
                let tasks = entries.into_iter().map(|entry| {
                    let app = app.clone();
                    let pem = pem.clone();
                    async move {
                        let job = entry
                            .get::<String>("job")
                            .and_then(|r| serde_json::from_str::<Value>(&r).ok());
                        let success = match job {
                            Some(job) => deliver(&app, &job, &pem).await.is_ok(),
                            None => true,
                        };
                        if success {
                            let _: redis::RedisResult<redis::Value> = redis::pipe()
                                .atomic()
                                .cmd("XACK")
                                .arg(QUEUE)
                                .arg(GROUP)
                                .arg(&entry.id)
                                .cmd("XDEL")
                                .arg(QUEUE)
                                .arg(&entry.id)
                                .query_async(&mut app.redis.clone())
                                .await;
                        } else {
                            tracing::warn!(job = %entry.id,"push delivery deferred");
                        }
                    }
                });
                futures_util::future::join_all(tasks).await;
            }
            Ok(_) => tokio::time::sleep(Duration::from_millis(200)).await,
            Err(_) => {
                tracing::warn!("push queue unavailable");
                tokio::time::sleep(Duration::from_secs(2)).await;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn creates_encrypted_vapid_push_with_our_pem_key_format() {
        use openssl::{ec::{EcGroup,EcKey,PointConversionForm},nid::Nid,pkey::PKey,bn::BigNumContext};
        use base64::{Engine,engine::general_purpose::URL_SAFE_NO_PAD};
        let group=EcGroup::from_curve_name(Nid::X9_62_PRIME256V1).unwrap();
        let sender=PKey::from_ec_key(EcKey::generate(&group).unwrap()).unwrap();
        let pem=sender.private_key_to_pem_pkcs8().unwrap();
        let recipient=EcKey::generate(&group).unwrap();
        let public=recipient.public_key().to_bytes(&group,PointConversionForm::UNCOMPRESSED,&mut BigNumContext::new().unwrap()).unwrap();
        let subscription=SubscriptionInfo::new("https://fcm.googleapis.com/fcm/send/test".to_string(),URL_SAFE_NO_PAD.encode(public),URL_SAFE_NO_PAD.encode([7u8;16]));
        let signature=VapidSignatureBuilder::from_pem(pem.as_slice(),&subscription).unwrap().build().unwrap();
        let mut builder=WebPushMessageBuilder::new(&subscription);
        let plaintext=b"{\"messageId\":\"local-push-test\"}";
        builder.set_payload(ContentEncoding::Aes128Gcm,plaintext);
        builder.set_vapid_signature(signature);
        builder.set_ttl(30);
        let message=builder.build().unwrap();
        assert_eq!(message.ttl,30);
        let payload=message.payload.unwrap();
        assert!(payload.content.len()>plaintext.len());
        assert!(!payload.content.windows(plaintext.len()).any(|bytes|bytes==plaintext));
        assert!(payload.crypto_headers.iter().any(|(name,value)|*name=="Authorization" && value.starts_with("vapid t=")));
    }
    #[test]
    fn push_endpoints_cannot_target_internal_services() {
        for endpoint in [
            "http://fcm.googleapis.com/a",
            "https://127.0.0.1/a",
            "https://fcm.googleapis.com.evil.test/a",
            "https://user@fcm.googleapis.com/a",
            "https://fcm.googleapis.com:8443/a",
        ] {
            assert!(!allowed_endpoint(endpoint));
        }
        assert!(allowed_endpoint("https://fcm.googleapis.com/fcm/send/test"));
        assert!(allowed_endpoint("https://web.push.apple.com/test"));
    }
}
