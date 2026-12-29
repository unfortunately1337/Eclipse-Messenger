# Eclipse message core

The first native persistence module handles **creation** in direct conversations,
Saved Messages, groups and channels. Message + parent timestamp commit atomically.
It uses the existing PostgreSQL schema; no history rewrite or key migration occurs.
Edits, deletion, read receipts, reactions, privacy policy, push enqueueing and the
remaining business rules still use their existing API implementation. This is an
incremental migration, not a claim that every API now runs in Rust.

## Trust boundary

The authenticated Next route retains CSRF, privacy/first-contact policy, rate
limits and v3 envelope/signature validation. Only then does it send an opaque
ciphertext command signed using a dedicated `MESSAGE_CORE_AUTH_KEY`. HMAC-SHA256
authenticates exact request bytes with the `eclipse:message-core:v1:` domain.
The 32-byte random signing secret is server-only and independent of E2EE keys.

Rust checks signature, sender binding, 15-second expiry and bounds. An atomic
Redis operation revalidates the session and admits the nonce once. Database SQL
rechecks current membership/ownership/post permission. Shared sends acquire the
same advisory lock as membership/key rotation before the query snapshot; existing
key-rotation triggers remain mandatory and are checked at startup. Never expose
the internal endpoint through Caddy. Cookies and Origin-bearing requests are
rejected. No body, credential, query details or ciphertext is logged.

Repeated commands use a **fresh nonce but the same message ID and contents**.
Conflicting message IDs return 409, including changed wrapping keys/reply targets.
After any uncertain result the API cannot silently fall back to Prisma. With no
`MESSAGE_CORE_URL`, the original write path stays available, including legacy
schema compatibility. Secret chats retain their existing device-bound write path.

## Resources and deployment

Four PostgreSQL connections, 24 admitted operations, 2-second pool wait, 5-second
statement timeout, 1.5-second lock timeout. The service uses a private Docker network
and PostgreSQL `NoTls`; do not use this configuration across an untrusted network.
Database URL must not contain Prisma-only parameters. The connection is UTC and
wire timestamps are explicitly UTC, preserving Prisma's timestamp convention.

Merge `deploy/message-core.compose.yaml` after the production compose files.
Configure `MESSAGE_CORE_DATABASE_URL` and the same dedicated random 64-hex-character
`MESSAGE_CORE_AUTH_KEY` in the API/core. The API waits for core health. Rollback
disables `MESSAGE_CORE_URL`; all stored messages stay compatible with the old API.
This work does not itself deploy or commit production changes.

## Local checks

```powershell
npm run message-core:test
npm run media:performance:test
docker build -t messenger-app:performance-local .
npm run message-core:benchmark
```

Tests create disposable, uniquely named PostgreSQL/Redis/core containers, install
the real schema/rotation triggers, and remove only their own fixtures. Benchmark
uses both client implementations on the same Docker network. It reports serial
and concurrent p50/p95, with complete internal HTTP/authentication costs included;
these are not production or end-to-end user latency measurements. Set
`CORE_BENCHMARK_NODE_IMAGE` to use a different locally built Eclipse app image.
Results: `.cache/message-core/integration.json` and
`.cache/media-performance/browser.json`.

For local activation, start the existing local PostgreSQL/Redis, build the core,
then `npm run message-core:local`. The helper accepts loopback databases only,
keeps secrets in ignored files, binds port 3012 to loopback, checks schema/health
before adding two server-only variables to `.env.local`, and preserves a previous
core container until the replacement is healthy. It never resets a data volume.
