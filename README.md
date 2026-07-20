# brag-tracker

A **multi-tenant** achievement tracker so you never forget what you built. Claude Code logs your work automatically via a remote MCP server; you read/export it from a private per-user dashboard for your résumé and LinkedIn.

Nothing is entered by hand. As work gets done, Claude Code calls the `log_achievement` MCP tool, which writes (scoped to your user) to a Cloudflare Worker backed by a D1 (SQLite) database. **Open signup:** anyone who signs in with Google gets their own private tenant. One admin can block or delete accounts.

## Architecture

```
Claude Code / any MCP client                 Browser (dashboard)
        │  HTTPS, Bearer <user API token>            │
        ▼                                            ▼
Cloudflare Worker
   ├─ /auth/google|callback|logout   in-worker Google OAuth → signed session cookie
   ├─ POST /mcp                      remote MCP (JSON-RPC)         — bearer token
   ├─ .../api/...                    REST, per-user                — bearer OR session
   ├─ /  /account                    dashboard                     — Google session
   ├─ /admin                         admin console (block/delete)  — ADMIN_EMAIL session
   └─ /admin/...                     admin JSON API                — ADMIN_EMAIL OR ADMIN_TOKEN
        │
        ▼
   D1 (SQLite)   users + achievements(user_id)
```

- **Multi-tenant:** every achievement carries a `user_id`; every query is scoped `WHERE user_id = ?`. Users never see each other's data.
- **Dashboard identity = Google via in-worker OAuth** (`arctic`, authorization-code + PKCE — the same mechanism as `PersonalBlog-CMS`, no Cloudflare Access needed). After the code exchange the Worker trusts the email only if Google marks it verified, then mints an **HS256 session cookie** (`jose`, signed with `JWT_SECRET`). Identity is inside the signed payload, so it can't be forged.
- **MCP/API identity = per-user bearer token.**
- **Admin** is the single `ADMIN_EMAIL` (via Google) or the `ADMIN_TOKEN` bearer (for scripts). The admin can never be blocked out of their own app.

## Sanitization rule

The MCP tool descriptions instruct the model to record work in **generalized** terms that show skill without exposing proprietary or confidential system architecture. Keep it that way: the DB should hold résumé-grade descriptions, not internal designs.

## Data model

`users(id, name, email, api_token_hash, password_hash, password_salt, blocked, created_at)`

`achievements(id, user_id, title, summary, what_i_did, impact, skills[], complexity, project, links[], status, occurred_on, created_at)`

`status` ∈ `shipped | in-progress | prototype`. `skills`/`links` are JSON arrays. `blocked` bans an email under open signup. (`password_*` are vestigial — login is Google-only now.)

## Deploy / redeploy

```bash
pnpm install
pnpm db:migrate:remote     # apply migrations to remote D1
pnpm deploy                # deploy the Worker
```

### Secrets (set once, never committed)

```bash
wrangler secret put ADMIN_TOKEN           # bearer for scripted /admin provisioning
wrangler secret put ADMIN_EMAIL           # the Google email granted admin
wrangler secret put GOOGLE_CLIENT_ID      # Google OAuth client id (shared with the blog)
wrangler secret put GOOGLE_CLIENT_SECRET  # Google OAuth client secret
wrangler secret put JWT_SECRET            # HS256 key for the session cookie (random)
wrangler secret put SITE_URL              # https://bragtracker.akhileshthykkat.in
```

For local `wrangler dev`, copy `.dev.vars.example` to `.dev.vars` (gitignored). Locally, leave `GOOGLE_CLIENT_*` unset and set `DEV_EMAIL` — it stands in for the login so the dashboard is reachable without a real Google round-trip. `DEV_EMAIL` is ignored the moment `GOOGLE_CLIENT_ID` is set, so it can never become a production backdoor.

## Google sign-in setup (one-time)

The Worker runs the whole OAuth flow itself — no Cloudflare Access / Zero Trust.

1. **Reuse the blog's Google OAuth client** (or create one in Google Cloud Console → *Credentials → OAuth client ID → Web application*). Add these **Authorized redirect URIs**:
   - `https://bragtracker.akhileshthykkat.in/auth/callback`
   - `http://localhost:8787/auth/callback` (local dev)
2. Copy the **Client ID** + **Client Secret** → set `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`. (The same Google client serves both apps; they only differ by redirect URI.)
3. Set `JWT_SECRET` (any long random string), `SITE_URL`, `ADMIN_EMAIL`, `ADMIN_TOKEN`.
4. `pnpm db:migrate:remote` then `pnpm deploy`. Visit `/` → Google login → dashboard.

Open signup: any verified Google account gets its own tenant. The admin blocks/deletes from `/admin`.

## Admin

- **Console:** sign in as `ADMIN_EMAIL`, open `/admin` — list users, **block/unblock** (ban that survives re-signup), **delete** (purge the account and all its achievements).
- **Scripted** (uses `ADMIN_TOKEN`):

```bash
curl https://<worker>/admin/users -H "Authorization: Bearer $ADMIN_TOKEN"
curl -X POST   https://<worker>/admin/users/<id>/block   -H "Authorization: Bearer $ADMIN_TOKEN"
curl -X POST   https://<worker>/admin/users/<id>/unblock -H "Authorization: Bearer $ADMIN_TOKEN"
curl -X DELETE https://<worker>/admin/users/<id>         -H "Authorization: Bearer $ADMIN_TOKEN"
```

## Connecting a Claude Code client (per user)

Get your API token from the dashboard **Account** page (or rotate it there), then:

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

Sign in with Google. Filter by text/project, see your shipped/in-progress counts, and use **résumé bullets** / **LinkedIn post** to export ready-to-paste text. The **Account** page shows your email and lets you rotate your MCP API token.
