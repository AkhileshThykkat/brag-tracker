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
- `GET|POST /api/achievements`
- `GET|PATCH|DELETE /api/achievements/:id`
- `POST /api/rearrange`
- `GET /api/export?format=resume|linkedin`
- `POST /mcp`

The local MCP endpoint preserves the six hosted tool names: `log_achievement`, `list_achievements`, `update_achievement`, `delete_achievement`, `rearrange_achievements`, and `export_achievements`. It supports JSON-RPC `initialize`, `ping`, `tools/list`, `tools/call`, notifications, malformed-input errors, and batches. The bearer token is hashed at rest and shown only during setup; token rotation and revocation endpoints are still a documented gap. MCP OAuth is deliberately disabled in this first local slice.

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

This is the local runtime foundation, not the complete local-first product described in `PHASE_PLAN.md`:

- There is no local browser dashboard yet; `/` is a small status page and the JSON API is the current interface.
- The heuristic classifier is a configuration value only. Entries are currently treated as professional `work` records, with no automatic suggestions or review queue.
- Import/export envelopes, backup/restore commands, Docker packaging, and a self-host reverse-proxy profile are not implemented.
- Browser IndexedDB caching, offline mutation queues, hosted account linking, and synchronization are intentionally absent.
- The local runtime has no Google/MCP OAuth, multi-user mode, token rotation/revocation endpoint, rate limiting, CSRF protection, audit log, cursor pagination, or idempotency receipts yet.
- The local adapter is currently self-contained; the shared `src/core`, `src/ports`, and Cloudflare adapter extraction remains a later phase.

The hosted Worker remains unchanged by this slice. Local data is durable in the configured SQLite file and can be inspected or backed up by the operator, but automated backup is not provided yet.
