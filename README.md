# brag-tracker

A **multi-tenant** achievement tracker so you never forget what you built. Claude Code logs your work automatically via a remote MCP server; you read/export it from a private per-user dashboard for your résumé and LinkedIn.

Nothing is entered by hand. As work gets done, Claude Code calls the `log_achievement` MCP tool, which writes (scoped to your user) to a Cloudflare Worker backed by a D1 (SQLite) database. **Open signup:** anyone who signs in with Google gets their own private tenant. One admin can block or delete accounts.

## Architecture

```
Claude Code / any MCP client                     Browser (dashboard)
        │  HTTPS, Bearer <user API token>                │  Google login
        ▼                                                ▼
                          Cloudflare Access (Zero Trust)
                          verifies Google identity, injects a signed JWT
                                                 │
        ┌────────────────────────────────────────┘
        ▼
Cloudflare Worker
   ├─ POST /mcp              remote MCP (JSON-RPC)          — bearer token   (Access: bypass)
   ├─ .../api/...            REST, per-user                 — bearer OR Access (Access: bypass)
   ├─ /  /account            dashboard                      — Google via Access
   ├─ /admin                 admin console (block/delete)   — ADMIN_EMAIL via Access
   └─ /admin/...             admin JSON API                 — ADMIN_EMAIL OR ADMIN_TOKEN
        │
        ▼
   D1 (SQLite)   users + achievements(user_id)
```

- **Multi-tenant:** every achievement carries a `user_id`; every query is scoped `WHERE user_id = ?`. Users never see each other's data.
- **Dashboard identity = Google via Cloudflare Access.** Access authenticates at the edge and forwards a signed JWT (`Cf-Access-Jwt-Assertion`). The Worker **independently verifies** that JWT (`jose`, against the team JWKS, checking `iss`/`aud`/`exp`) and maps the email to a tenant — so a request can't reach a tenant without a valid Access token even if edge ordering ever slipped.
- **MCP/API identity = per-user bearer token.** These paths are *bypassed* in Access (an MCP client can't do an interactive Google login) and authenticated by the token instead.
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
wrangler secret put ADMIN_TOKEN         # bearer for scripted /admin provisioning
wrangler secret put ADMIN_EMAIL         # the Google email granted admin
wrangler secret put ACCESS_TEAM_DOMAIN  # "<team>.cloudflareaccess.com"
wrangler secret put ACCESS_AUD          # the Access application's Audience (AUD) tag
```

For local `wrangler dev`, copy `.dev.vars.example` to `.dev.vars` (gitignored). Locally, leave `ACCESS_*` unset and set `DEV_EMAIL` — it stands in for the Access identity so the dashboard is reachable. `DEV_EMAIL` is ignored the moment `ACCESS_TEAM_DOMAIN` is set, so it can never become a production backdoor.

## Google sign-in via Cloudflare Access (one-time setup)

The dashboard is protected by a **Cloudflare Access** application; `/mcp` and `/api` are **bypassed** so bearer tokens still work.

1. **Reuse an existing Google OAuth client** (e.g. the one from `PersonalBlog-CMS`) or create one in Google Cloud Console → *Credentials → OAuth client ID → Web application*. Add this redirect URI to it:
   `https://<team>.cloudflareaccess.com/cdn-cgi/access/callback`
2. **Zero Trust → Settings → Authentication → Login methods → Add → Google**, pasting that client's ID + secret. (Same key as the blog — one Google client can serve both.)
3. **Zero Trust → Access → Applications → Add → Self-hosted**, domain = your Worker hostname (e.g. `bragtracker.example.com`):
   - **Protect the dashboard:** leave the path blank (covers `/`, `/account`, `/admin`). Policy: **Allow**, Include = *Login Methods → Google* (open signup — any Google account). Grab the **Application Audience (AUD) tag** from the app overview → that's `ACCESS_AUD`.
   - **Bypass the machine paths:** add two more self-hosted apps on the same hostname with paths `/mcp` and `/api`, each with a **Bypass → Everyone** policy. (More specific paths win, so tokens reach the Worker unchallenged.)
4. `ACCESS_TEAM_DOMAIN` is your team domain (`<team>.cloudflareaccess.com`), from Zero Trust → Settings.
5. Set the four secrets above and `pnpm deploy`.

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
