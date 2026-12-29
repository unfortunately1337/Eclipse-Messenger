# Eclipse realtime

The messenger now uses its own Rust WebSocket service and standard Web Push.
There is no Pusher/Beams SDK, key, network request or fallback in application code.

## Responsibilities

Rust owns authenticated sockets, connection heartbeats, ordered event delivery,
replay, device acknowledgements, bounded readers, account invalidations, QR
status delivery, interaction-presence snapshots, notification visibility/mutes,
P2P SDP/ICE persistence/authorization/idempotence and the Web Push delivery worker.

Next.js retains persistent business operations, database permissions/privacy
rules, authentication/session creation and E2E key management. Typing, recording
and upload commands travel through the socket; Rust gives Node a single-use
Redis capability to apply its existing membership/privacy checks. Browser code
never chooses recipients or forwards cookies to Rust. Audio/video still use
WebRTC/LiveKit. Client-side encryption stays client-side.

All existing event names are supported without changing their business payloads:

```
bot:changed             bot:ui-changed          call:changed
call:signal             channel:added           channel:e2e-rotate
channel:role-updated    channel:updated         chat:deleted
group:added             group:e2e-rotate         group:role-updated
group:updated           message:deleted         message:edited
message:new             message:pins-updated     message:read
poll:update             profile:updated         reaction:update
recording:update        secret:accepted         secret:created
secret:deleted          sending:update          session:created
session:destroyed       shared:e2e-key-ready     typing:update
```

Added `presence:update`, `story:changed`, `community:members-changed`,
`identity:key-ready` and owner-scoped QR status notifications. Saved-message
creation, edit and deletion now notify the same account's other devices.

## Wire protocol and recovery

1. The browser POSTs `/api/realtime/auth` with its current user id and CSRF token.
   Node checks the session and stores a random, single-use, 30-second ticket.
2. The browser opens same-origin `/realtime/ws`. Rust checks an exact Origin
   allowlist. The ticket is sent in the first TLS frame, never in the URL.
3. `ready` identifies the authorized account/session. `event` contains an event
   id, Redis stream cursor, name and data. The browser serializes asynchronous
   handlers, deduplicates event ids, then acknowledges the cursor.
4. Reconnect requests the last successfully processed cursor. Stream entries are
   stored atomically with pub/sub wakeups; missed wakeups also recover on the
   heartbeat. Redis pub/sub by itself is never treated as durable delivery.
5. History retains approximately 512 events per user, expiring after 24 hours
   without new events. An older cursor gets `resync`, which reloads authenticated
   database state. Expired typing/recording/sending indicators are skipped.
6. Each connection is bound to one active account. An optional server-attested
   secondary session receives only an account-list invalidation, not private
   messages or key material. Revocation is checked before each drain/command
   and on the heartbeat. Redis failure cannot authorize a stale session.

`command` / `result` use UUID request ids. Results bypass the client event queue
to prevent a handler waiting for its own command from deadlocking delivery.
P2P signals also retain their original id/clientId/epoch/negotiationId, tab lease
and per-call byte limits. REST recovery remains available during a socket
outage; it uses the same private permissions. Security/session probes, call
leases and slower authoritative reconciliation are intentionally retained.

Device ACKs mean the browser processed an event; they do not mark a message read.
The browser coalesces ACKs for processed cursors. A ready frame alone does not
advance the cursor if the browser still has to reload authoritative state.
Rust keeps at most 128 unacknowledged history frames per socket. Only the ACK
of a sent cursor frees space. Heartbeats and command responses continue while
a slow client catches up.
Failed chat-list or history requests leave resync unacknowledged, so the browser
can retry with backoff. While offline it suspends authentication until the
network returns.
Rust reads replay batches atomically with the stream boundary. It pauses event
delivery while Redis is unavailable and retries on existing sockets. If the
authority confirms a session was revoked, Rust closes the socket.
Heartbeats are spread across connections and renew their Redis slot in the
same operation that checks the session and catches up on missed events.
An unavailable secondary session check delays account-list invalidation while
the primary socket stays open.
Command saturation returns an error to the caller while keeping the event stream open.
On SIGTERM, Rust stops accepting connections, releases their Redis slots, and
sends close code 1012 so clients can reconnect and replay from their processed cursor.
Business writes still use their original database transactions. A crash between
a database commit and publishing its event is reconciled from database state;
this service does not claim a cross-database exactly-once transaction.

## Web Push

Generate a VAPID key pair once, into a private file outside version control:

```powershell
.\node\node.exe scripts/generate-web-push-keys.mjs .cache/web-push-keys.json
```

Set `WEB_PUSH_PUBLIC_KEY` in Node. Set the matching
`WEB_PUSH_PRIVATE_KEY_PEM` and `WEB_PUSH_SUBJECT` in Rust. Preserve the keys across
releases. `/api/realtime/push` binds a subscription to the authenticated account
and session. Previously granted browser permissions are reused; incompatible
old provider subscriptions are unsubscribed and registered with the new key.

Node enqueues compact jobs in a Redis Stream, without plaintext message bodies.
Rust claims jobs through a consumer group, retries pending jobs, drops expired
ringing jobs, suppresses currently visible/muted chats, rejects unapproved push
hosts, removes 404/410 endpoints and records per-subscription delivery receipts.
The service worker keeps encrypted preview fetching/decryption, duplicate
suppression, click routing and authoritative call-state checks.

The browser/OS push service remains necessary to wake a closed application.
Actual OS notifications must also be checked on supported physical devices with
permission granted. Unit tests and an encrypted request build cannot establish
that an OS delivered a notification.

## Run and routing

Rust requires Redis 7 with durable storage enabled in production. Use a Redis
no-eviction policy and monitor memory, stream/job backlog and persistence errors;
the same Redis currently also stores authoritative sessions and call records.

Build from `services/realtime`:

```sh
cargo test --locked
cargo build --release --locked
docker build -t eclipse-realtime services/realtime
```

Required service environment:

```
REDIS_URL=redis://redis:6379
REALTIME_ALLOWED_ORIGINS=https://eclip.su
REALTIME_APP_URL=http://app:3000
WEB_PUSH_PRIVATE_KEY_PEM=<persistent PEM secret>
WEB_PUSH_SUBJECT=mailto:support@eclip.su
```

`REALTIME_BIND` defaults to `0.0.0.0:3011`. `/health` verifies Redis access. The
Compose healthcheck calls it on the container's default port, 3011. See
`deploy/realtime.compose.yaml` for a compose override. The private service port
must not be exposed publicly. Add the WebSocket route before Caddy's catch-all:

```caddy
@realtime path /realtime/ws
reverse_proxy @realtime realtime:3011
reverse_proxy app:3000
```

For local development, Next also rewrites `/realtime/ws` to
`REALTIME_HTTP_URL` (default `http://127.0.0.1:3011`). The service must use the same
Redis as Node, and `REALTIME_APP_URL` must reach Node. Production domain changes
must update the exact Origin allowlist.

## Verification and rollout

Run `npm run realtime:test` to build the local toolchain/debug binary and run
`scripts/test-realtime-rust.mjs`. It changes no production configuration: it starts its
own local Redis/Rust containers, uses synthetic sessions and removes only the
containers/network it created. For repeat runs with an already built binary,
use `node scripts/test-realtime-rust.mjs`.
To verify a built deployment image with disposable Redis, use
`node scripts/test-realtime-rust.mjs --image eclipse-realtime:local`.
Add `--benchmark` to run only the eight-client delivery workload and report
latency and total Redis output bytes for that workload.
Use `--idle-benchmark` to count Redis commands across one heartbeat from each
of 48 idle sockets and verify that their connection leases are renewed.
The checks cover all original event names, Origin/ticket security, account
isolation, replay/ACK/expiry, P2P ownership/idempotence, private presence,
notification state, secondary accounts, QR secrecy and burst delivery latency.

Run the JS suite and Next build as well. Before switching the live site, verify
two real accounts/devices: text/media send/edit/delete/read, group/channel rights,
reactions/polls, stories/import progress, direct/group calls and reconnect while
in a call, QR/password login/account switching, foreground/background/closed-app
push and muted chats. Measure WAN/mobile latency separately from local results.

Deploy Rust and its proxy route together with the client/server update. A page
loaded before migration still uses its old JavaScript until reloaded; do not
delete provider credentials until those pages have been retired. Rollback must
restore the app, proxy route and service configuration together. No deployment
or commit is performed by the verification script.
