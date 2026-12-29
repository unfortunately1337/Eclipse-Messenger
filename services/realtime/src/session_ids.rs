use serde_json::Value;
use sha2::{Digest, Sha256};

// Match lib/server/session-identifiers.ts. Legacy stream entries can survive a
// deployment: never replay another device's bearer cookie to a new session.
fn public_id(value: &str) -> String {
    if value.len() == 71 && value.starts_with("device_") && value[7..].bytes().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c)) {
        return value.into();
    }
    format!("device_{:x}", Sha256::digest(format!("eclipse-device-v1:{value}")))
}

pub fn redact_legacy_session_ids(event: &mut Value) {
    if matches!(event["name"].as_str(), Some("session:created" | "session:destroyed" | "security:login-reviewed")) {
        if let Some(value) = event["data"]["sessionId"].as_str() {
            event["data"]["sessionId"] = Value::String(public_id(value));
        }
    }
    if event["data"]["systemPayload"]["eventType"] == "new_login" {
        if let Some(value) = event["data"]["systemPayload"]["metadata"]["sessionId"].as_str() {
            event["data"]["systemPayload"]["metadata"]["sessionId"] = Value::String(public_id(value));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn old_cookie_tokens_are_not_replayed() {
        let mut event = json!({"name":"message:new","data":{"systemPayload":{"eventType":"new_login","metadata":{"sessionId":"old-cookie-token"}}}});
        redact_legacy_session_ids(&mut event);
        let handle = event["data"]["systemPayload"]["metadata"]["sessionId"].clone();
        assert!(handle.as_str().unwrap().starts_with("device_"));
        assert!(!event.to_string().contains("old-cookie-token"));
        redact_legacy_session_ids(&mut event);
        assert_eq!(event["data"]["systemPayload"]["metadata"]["sessionId"], handle);
        let mut created = json!({"name":"session:created","data":{"sessionId":"old-cookie-token"}});
        redact_legacy_session_ids(&mut created);
        assert_eq!(created["data"]["sessionId"], handle);
    }
}
