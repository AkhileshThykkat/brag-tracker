# brag-tracker

A password-protected, **multi-tenant** achievement tracker so you never forget what you built. Claude Code logs your work automatically via a remote MCP server; you read/export it from a private per-user dashboard for your résumé and LinkedIn.

Nothing is entered by hand. As work gets done, Claude Code calls the `log_achievement` MCP tool, which writes (scoped to your user) to a Cloudflare Worker backed by a D1 (SQLite) database. Invite-only: an admin provisions each user.

## Architecture

```
Claude Code / any MCP client
        │  HTTPS, Authorization: Bearer <user API token>
        ▼
Cloudflare Worker
   ├─ POST /mcp                      remote MCP (JSON-RPC): initialize, tools/list, tools/call
   ├─ POST/GET/PATCH /api/...        REST, per-user (token OR dashboard session)
   ├─ /  dashboard                   per-user login (email + password) → HMAC session cookie
   └─ /admin/...                     provisioning (ADMIN_TOKEN): create user, list, rotate key
        │
        ▼
   D1 (SQLite)   users + achievements(user_id)
```

- **Multi-tenant:** every achievement carries a `user_id`; every query is scoped `WHERE user_id = ?`. Users never see each other's data.
- **Two credentials per user:** an **API token** (bearer, for the MCP client) and a **dashboard password** (email + password login). The session cookie is `<userId>.<exp>.<hmac>` — user identity is inside the signed payload, so it can't be forged or swapped.
- Free tier easily covers modest multi-user use.

## Sanitization rule

The MCP tool descriptions instruct the model to record work in **generalized** terms that show skill without exposing proprietary or confidential system architecture. Keep it that way: the DB should hold résumé-grade descriptions, not internal designs.

## Data model

`users(id, name, email, api_token_hash, password_hash, password_salt, created_at)`

`achievements(id, user_id, title, summary, what_i_did, impact, skills[], complexity, project, links[], status, occurred_on, created_at)`

`status` ∈ `shipped | in-progress | prototype`. `skills`/`links` are JSON arrays.

## Deploy / redeploy

```bash
pnpm install
pnpm db:migrate:remote     # apply migrations to remote D1
pnpm deploy                # deploy the Worker
```

### Secrets (set once, never committed)

```bash
wrangler secret put SESSION_SECRET   # HMAC key for dashboard cookies
wrangler secret put ADMIN_TOKEN      # bearer token guarding /admin
```

For local `wrangler dev`, copy `.dev.vars.example` to `.dev.vars` (gitignored).

## Provisioning users (admin, invite-only)

```bash
# Create a user — returns their API token + temp password ONCE
curl -X POST https://<worker>/admin/users \
  -H "Authorization: Bearer $ADMIN_TOKEN" -H "content-type: application/json" \
  -d '{"name":"Alice","email":"alice@example.com"}'

# List users (no secrets)
curl https://<worker>/admin/users -H "Authorization: Bearer $ADMIN_TOKEN"

# Rotate / revoke a user's API key (old token stops working immediately)
curl -X POST https://<worker>/admin/users/<id>/rotate-token -H "Authorization: Bearer $ADMIN_TOKEN"
```

Hand each user their API token + temp password over a secure channel.

## Connecting a Claude Code client (per user)

```bash
claude mcp add --transport http brag-tracker https://<worker>/mcp \
  --scope user --header "Authorization: Bearer <your API token>"
```

A local **stdio** server (`src/mcp/server.ts` → `pnpm mcp:build`) is also kept for local use; point `BRAG_API_URL` at the Worker and `BRAG_API_TOKEN` at your personal token.

## MCP tools

| tool | purpose |
|---|---|
| `log_achievement` | record a completed piece of work |
| `list_achievements` | list, filter by project/skill/status |
| `update_achievement` | enrich/correct an existing entry |
| `export_achievements` | get résumé bullets or LinkedIn posts |

## Dashboard

Visit the Worker URL, log in with your email + password. Filter by text/project, and use **Copy résumé bullets** / **Copy LinkedIn post** to export ready-to-paste text.
