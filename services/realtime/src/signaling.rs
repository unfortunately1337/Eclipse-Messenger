use super::*;

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Signal {
    id: uuid::Uuid,
    client_id: uuid::Uuid,
    epoch: uuid::Uuid,
    payload: Payload,
}
#[derive(Deserialize, Serialize)]
#[serde(tag = "type", rename_all = "lowercase", deny_unknown_fields)]
enum Payload {
    Ready,
    Description {
        #[serde(rename = "negotiationId")]
        negotiation_id: uuid::Uuid,
        description: Description,
    },
    Candidates {
        #[serde(rename = "negotiationId")]
        negotiation_id: uuid::Uuid,
        candidates: Vec<Candidate>,
    },
    Media {
        state: Media,
    },
    Bye,
}
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Description {
    r#type: String,
    sdp: String,
}
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Candidate {
    candidate: Option<String>,
    sdp_mid: Option<String>,
    sdp_m_line_index: Option<u8>,
    username_fragment: Option<String>,
}
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Media {
    microphone: bool,
    camera: bool,
    screen: bool,
    screen_audio: bool,
}

const GUARD: &str = r#"
local session = redis.call('GET','session:'..ARGV[1])
if not session or cjson.decode(session).userId ~= ARGV[2] then return redis.error_reply('SESSION') end
local raw = redis.call('GET','calls:v1:record:'..ARGV[3])
if not raw then return redis.error_reply('ENDED') end
local call = cjson.decode(raw)
if call.status == 'ended' or call.expiresAt <= tonumber(ARGV[5]) then return redis.error_reply('ENDED') end
if call.status == 'ringing' and call.createdAt + 45000 <= tonumber(ARGV[5]) then return redis.error_reply('ENDED') end
if call.kind ~= 'direct' or call.transport ~= 'p2p' or #call.invitedIds ~= 2 then return redis.error_reply('TRANSPORT') end
if call.invitedIds[1] ~= ARGV[2] and call.invitedIds[2] ~= ARGV[2] then return redis.error_reply('FORBIDDEN') end
local party = call.parties[ARGV[2]]
if not party or party.sessionId ~= ARGV[1] then return redis.error_reply('FORBIDDEN') end
if party.lastSeen + 90000 <= tonumber(ARGV[5]) then return redis.error_reply('ENDED') end
local lease = 'calls:p2p:v1:lease:'..ARGV[3]..':'..ARGV[2]
if redis.call('GET',lease) ~= ARGV[4] then return redis.error_reply('LEASE') end
redis.call('EXPIRE',lease,120)
"#;

fn failure(error: redis::RedisError) -> (u16, &'static str) {
    let message = error.to_string();
    if message.contains("SESSION") {
        (401, "Session expired")
    } else if message.contains("ENDED") {
        (410, "Call ended")
    } else if message.contains("FORBIDDEN") {
        (403, "Accept the call on this device first")
    } else if message.contains("LEASE") {
        (409, "Call is open in another tab")
    } else if message.contains("RATE") {
        (429, "Too many call signals")
    } else if message.contains("TRANSPORT") {
        (409, "Call transport changed")
    } else {
        (503, "Signaling unavailable")
    }
}

pub async fn handle(
    app: &App,
    identity: &Identity,
    operation: &str,
    input: &Value,
) -> Result<Value, (u16, &'static str)> {
    let call = input["callId"]
        .as_str()
        .and_then(|v| uuid::Uuid::parse_str(v).ok())
        .ok_or((400, "Invalid call id"))?
        .to_string();
    if operation == "call-signal-send" {
        let signal: Signal = serde_json::from_value(input["message"].clone())
            .map_err(|_| (400, "Invalid call signal"))?;
        match &signal.payload {
            Payload::Description { description, .. }
                if !matches!(description.r#type.as_str(), "offer" | "answer")
                    || description.sdp.is_empty()
                    || description.sdp.len() > 65536 =>
            {
                return Err((400, "Invalid SDP"));
            }
            Payload::Candidates { candidates, .. }
                if candidates.is_empty()
                    || candidates.len() > 16
                    || candidates.iter().any(|c| {
                        c.candidate.as_ref().is_some_and(|s| s.len() > 4096)
                            || c.sdp_mid.as_ref().is_some_and(|s| s.len() > 64)
                            || c.sdp_m_line_index.is_some_and(|n| n > 7)
                            || c.username_fragment.as_ref().is_some_and(|s| s.len() > 256)
                    }) =>
            {
                return Err((400, "Invalid ICE candidates"));
            }
            _ => {}
        }
        let owner = json!([identity.session_id, signal.client_id]).to_string();
        let message = json!({"id":signal.id,"clientId":signal.client_id,"epoch":signal.epoch,"payload":signal.payload,"fromUserId":identity.user_id,"sequence":0,"sentAt":now()});
        let script = format!(
            "{GUARD}{}",
            r#"
local peer = call.invitedIds[1]
if peer == ARGV[2] then peer = call.invitedIds[2] end
local inbox = 'calls:p2p:v1:inbox:'..ARGV[3]..':'..peer
local seqkey = 'calls:p2p:v1:sequence:'..ARGV[3]..':'..peer
local previous = cjson.decode(redis.call('GET',inbox) or '[]')
local event = cjson.decode(ARGV[6])
for _,item in ipairs(previous) do if item.id == event.id then return 0 end end
local ratekey = 'calls:p2p:v1:bytes:'..ARGV[3]..':'..ARGV[2]..':'..math.floor(tonumber(ARGV[5])/60000)
if tonumber(redis.call('GET',ratekey) or '0') + #ARGV[6] > 524288 then return redis.error_reply('RATE') end
redis.call('INCRBY',ratekey,#ARGV[6]); redis.call('EXPIRE',ratekey,120)
event.sequence = tonumber(redis.call('GET',seqkey) or '0')+1
local messages = {}
for _,item in ipairs(previous) do if item.sentAt > tonumber(ARGV[5])-120000 then table.insert(messages,item) end end
table.insert(messages,event)
while #messages > 64 do table.remove(messages,1) end
local encoded = cjson.encode(messages)
while #encoded > 262144 and #messages > 1 do table.remove(messages,1); encoded=cjson.encode(messages) end
redis.call('SET',inbox,encoded,'EX',120)
redis.call('SET',seqkey,tostring(event.sequence),'EX',36000)
local envelope = cjson.encode({id=ARGV[7],name='call:signal',at=tonumber(ARGV[5]),expiresAt=tonumber(ARGV[5])+120000,data={id=ARGV[3]}})
local stream='realtime:v1:user:'..peer
redis.call('XADD',stream,'MAXLEN','~',512,'*','event',envelope)
redis.call('EXPIRE',stream,86400)
redis.call('PUBLISH','realtime:v1:notify:'..peer,'1')
return 1
"#
        );
        let _: i64 = redis::Script::new(&script)
            .arg(&identity.session_id)
            .arg(&identity.user_id)
            .arg(&call)
            .arg(owner)
            .arg(now())
            .arg(message.to_string())
            .arg(uuid::Uuid::new_v4().to_string())
            .invoke_async(&mut app.redis.clone())
            .await
            .map_err(failure)?;
        Ok(json!({"delivered":true}))
    } else {
        let client = input["clientId"]
            .as_str()
            .and_then(|v| uuid::Uuid::parse_str(v).ok())
            .ok_or((400, "Invalid client id"))?;
        let after = input["after"]
            .as_u64()
            .filter(|v| *v <= 9007199254740991)
            .ok_or((400, "Invalid cursor"))?;
        let script = format!(
            "{GUARD}{}",
            r#"
local inbox='calls:p2p:v1:inbox:'..ARGV[3]..':'..ARGV[2]
local seqkey='calls:p2p:v1:sequence:'..ARGV[3]..':'..ARGV[2]
return {redis.call('GET',inbox) or '[]',redis.call('GET',seqkey) or '0'}
"#
        );
        let result: Vec<String> = redis::Script::new(&script)
            .arg(&identity.session_id)
            .arg(&identity.user_id)
            .arg(&call)
            .arg(json!([identity.session_id, client]).to_string())
            .arg(now())
            .invoke_async(&mut app.redis.clone())
            .await
            .map_err(failure)?;
        let retained: Vec<Value> =
            serde_json::from_str(&result[0]).map_err(|_| (503, "Invalid signal history"))?;
        let messages: Vec<_> = retained
            .into_iter()
            .filter(|m| m["sequence"].as_u64().unwrap_or(0) > after)
            .collect();
        let latest = result[1].parse::<u64>().unwrap_or(0).max(after);
        let reset = (latest > after && messages.is_empty())
            || (after > 0
                && messages
                    .first()
                    .is_some_and(|m| m["sequence"].as_u64().unwrap_or(0) > after + 1));
        Ok(json!({"messages":messages,"cursor":latest,"reset":reset}))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn signal_schema_rejects_recipient_injection() {
        let id = uuid::Uuid::new_v4().to_string();
        assert!(serde_json::from_value::<Signal>(json!({"id":id,"clientId":id,"epoch":id,"payload":{"type":"ready"},"recipientId":"victim"})).is_err());
        assert!(
            serde_json::from_value::<Signal>(
                json!({"id":id,"clientId":id,"epoch":id,"payload":{"type":"ready"}})
            )
            .is_ok()
        );
    }
}
