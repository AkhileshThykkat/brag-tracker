# Local runtime

The first local-first slice runs Bragger as a single-user Node process backed by SQLite. It is independent of the Cloudflare Worker and does not read `wrangler.toml`, use Google OAuth, call Workers AI, load remote assets, or make outbound network requests.

## Requirements

- Node.js 22.5 or newer with the built-in `node:sqlite` module. The repository has been checked with Node 22.23.1.
- No additional SQLite package is required.

Node's native TypeScript loader is still experimental. Start the server from the repository root:

```sh
HOST=127.0.0.1 \
PORT=8787 \
DATABASE_PATH=./data/bragger.sqlite \
node --experimental-strip-types src/local/index.ts
```

The default configuration is already equivalent to:

```text
HOST=127.0.0.1
PORT=8787
PUBLIC_URL=http://127.0.0.1:8787
DATABASE_PATH=./data/bragger.sqlite
AUTH_MODE=local
SIGNUP_MODE=single-user
CLASSIFIER_PROVIDER=heuristic
MCP_OAUTH=off
NETWORK_MODE=offline
```

The server creates the database directory, enables SQLite foreign keys and WAL mode, then applies numbered migrations on startup. If `node:sqlite` is unavailable, startup stops with an explicit Node version message. No fallback dependency is installed.

## First run

Check readiness:

```sh
curl http://127.0.0.1:8787/health
```

Create the one local owner. The API token is returned once; store it in the MCP client that will connect to this instance.

```sh
curl -sS http://127.0.0.1:8787/setup \
  -H 'content-type: application/json' \
  -d '{"name":"Local Owner","email":"you@example.com","password":"use at least twelve characters"}'
```

The setup endpoint becomes unavailable after the first owner is created. Browser sessions can be created with `POST /login`; machine clients use `Authorization: Bearer <api-token>`.

## Local API and MCP

The local API currently provides:

- `GET /health`
- `GET /setup` and one-time `POST /setup`
- `POST /login` and `POST /logout`
- `POST /api/auth/token/rotate`
- `GET|POST /api/achievements`
- `GET|PATCH|DELETE /api/achievements/:id`
- `GET /api/review` and `POST /api/achievements/:id/review`
- `GET|POST /api/sync` with cursor-based mutations, receipts, and conflict resolution
- `POST /api/rearrange`
- `GET /api/export?format=resume|linkedin`
- `POST /mcp`

The local MCP endpoint preserves the six hosted tool names: `log_achievement`, `list_achievements`, `update_achievement`, `delete_achievement`, `rearrange_achievements`, and `export_achievements`. It supports JSON-RPC `initialize`, `ping`, `tools/list`, `tools/call`, notifications, malformed-input errors, and batches. The bearer token is hashed at rest, shown only during setup or explicit rotation, and the previous token is revoked immediately. MCP OAuth is deliberately disabled in local mode.

Example MCP probe:

```sh
curl -sS http://127.0.0.1:8787/mcp \
  -H "authorization: Bearer $BRAGGER_LOCAL_TOKEN" \
  -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

Run the targeted smoke test from the repository root:

```sh
node scripts/local/smoke-test.mjs
```

It uses a temporary database and verifies health, setup, API creation/listing, MCP tool invocation, and persistence after restart.

## Current gaps

The local runtime is usable for a single owner and works offline. The remaining roadmap items are deliberately separate from that standalone path:

- Hosted account linking and remote synchronization are not enabled; local data is never uploaded automatically.
- Google OAuth and MCP OAuth are not used locally; the local password/session and bearer-token model is intentional.
- Tombstone compaction, audit events, rate limiting, cursor pagination, and a full operator diagnostics bundle remain follow-up work.
- The shared `src/core` and `src/ports` contracts exist, but the Worker and local adapters have not been fully migrated onto them.
- A reverse-proxy/TLS profile must be supplied by the operator when exposing a local instance beyond loopback.

Local data is durable in the configured SQLite file and can be exported, imported, or backed up by the operator. The hosted Worker remains a separate deployment with its own D1 database and OAuth configuration; its self-host runtime modes are validated independently.
