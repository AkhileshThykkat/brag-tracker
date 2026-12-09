# brag-tracker

A **multi-tenant** achievement tracker so you never forget what you built. Claude Code logs your work automatically via a remote MCP server; you read/export it from a private per-user dashboard for your résumé and LinkedIn.

Nothing is entered by hand. As work gets done, Claude Code calls the `log_achievement` MCP tool, which writes (scoped to your user) to a Cloudflare Worker backed by a D1 (SQLite) database. **Open signup:** anyone who signs in with Google gets their own private tenant. One admin can block or delete accounts.

## Highlights

- **A spec-compliant OAuth 2.1 authorization server inside a Cloudflare Worker**: dynamic client registration, PKCE, and RFC 8414 / RFC 9728 discovery. Claude.ai, ChatGPT, Cursor and VS Code can all connect to the MCP server from one URL, with no hand-copied secrets.
- **Multi-tenant by construction**: every row carries a `user_id`, every query is scoped to it, and identity comes from a signed session cookie or a hashed per-user API token.
- **AI moderation on every write path**: Workers AI, with a heuristic fallback, classifies each entry, and anything that isn't work is quarantined so it can never reach a résumé export, even if a client calls the REST API directly.
- **Ports and adapters**: the core (`src/core`, `src/ports`) doesn't know where it runs. One adapter targets Cloudflare (D1, Workers AI) and another runs fully offline on SQLite, so the same app is self-hostable with `pnpm local` or Docker.
- **Tested and verified in CI**: type checks, 13 test suites (contract, worker security, auth, sync, portability, UI), local and Docker smoke tests, a self-host config guard and a `wrangler` dry-run on every push.

**Stack:** TypeScript · Cloudflare Workers · D1 (SQLite) · Workers AI · MCP · OAuth 2.1 / PKCE · Google OAuth (`arctic`) · `jose` (JWT) · Docker · GitHub Actions

## Architecture

```
Claude Code / any MCP client                 Browser (dashboard)
        │  HTTPS, Bearer <user API token>            │
        ▼                                            ▼
Cloudflare Worker
   ├─ /auth/google|callback|logout   in-worker Google OAuth → signed session cookie
   ├─ POST /mcp                      remote MCP (JSON-RPC)         — OAuth JWT OR static bearer
   ├─ /.well-known/oauth-*           MCP OAuth discovery (RFC 8414 / 9728)  — public
   ├─ /oauth/register|authorize|token  MCP authorization server (OAuth 2.1 + PKCE)
   ├─ .../api/...                    REST, per-user                — bearer OR session
   ├─ /  /dashboard  /account        dashboard                     — Google session
   ├─ /personal                      "Not work" quarantine page    — Google session
   ├─ /admin                         admin console (block/delete)  — ADMIN_EMAIL session
   └─ /admin/...                     admin JSON API                — ADMIN_EMAIL OR ADMIN_TOKEN
        │
        ▼
   D1 (SQLite)   users + achievements(user_id, kind)
   Workers AI    classifies work vs personal/diary (env.AI)
```

- **MCP auth works with ANY compliant client, not just Claude Code.** The Worker is a full
  OAuth 2.1 authorization server (dynamic client registration, `/authorize` + PKCE,
  `/token`) that authenticates the human through the same Google login as the dashboard.
  Clients discover all of this from the `/.well-known/*` documents and the `WWW-Authenticate`
  header on an unauthenticated `/mcp`. A static per-user bearer token still works too (for
  Claude Code CLI, curl, the stdio server).
- **Work-only, enforced.** Every write is classified (Workers AI, heuristic fallback). Only
  `kind='work'` reaches the dashboard and the résumé/LinkedIn exports; personal/diary entries
  are quarantined onto `/personal` and can never leak onto a résumé — even if a client writes
  straight to `/api`.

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
wrangler secret put SITE_URL              # https://bragger.online
```

For local `wrangler dev`, copy `.dev.vars.example` to `.dev.vars` (gitignored). Locally, leave `GOOGLE_CLIENT_*` unset and set `DEV_EMAIL` — it stands in for the login so the dashboard is reachable without a real Google round-trip. `DEV_EMAIL` is ignored the moment `GOOGLE_CLIENT_ID` is set, so it can never become a production backdoor.

## Google sign-in setup (one-time)

The Worker runs the whole OAuth flow itself — no Cloudflare Access / Zero Trust.

1. **Reuse the blog's Google OAuth client** (or create one in Google Cloud Console → *Credentials → OAuth client ID → Web application*). Add these **Authorized redirect URIs**:
   - `https://bragger.online/auth/callback`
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

## Connecting an MCP client

**Where the server is:** the MCP endpoint is

```
https://bragger.online/mcp
```

(`https://<your-worker-domain>/mcp` for any other deployment). That single URL is all a
client needs — it discovers auth automatically.

There are two ways to authenticate, and every client supports at least one:

### A) OAuth — works with any spec-compliant client (recommended)

Paste the URL above into the client's "add MCP server / add connector" box. The client
registers itself, sends you through Google sign-in + a one-tap consent screen, and stores
the token. No hand-copied secrets. Verified to follow the standard flow — per client:

| Client | How to add |
|---|---|
| **Claude.ai** (web/desktop) | Settings → Connectors → *Add custom connector* → paste the `/mcp` URL |
| **Claude Code** (CLI) | `claude mcp add --transport http brag-tracker https://<domain>/mcp --scope user` (opens the browser for OAuth) |
| **ChatGPT** | Settings → Connectors (developer mode) → *Add* → paste the `/mcp` URL |
| **Cursor** | `~/.cursor/mcp.json` → `{ "mcpServers": { "brag-tracker": { "url": "https://<domain>/mcp" } } }` |
| **VS Code / Windsurf** | Add an MCP server of type **HTTP** with the `/mcp` URL |

### B) Static bearer token (Claude Code CLI, curl, scripts)

Get your token from the dashboard **Account** page (or rotate it there), then:

```bash
claude mcp add --transport http brag-tracker https://<domain>/mcp \
  --scope user --header "Authorization: Bearer <your API token>"
```

A local **stdio** server (`src/mcp/server.ts` → `pnpm mcp:build`) is also kept for local
use; point `BRAG_API_URL` at the Worker and `BRAG_API_TOKEN` at your personal token.

### Verify before you click

Before connecting a GUI client, confirm discovery is healthy — this replays exactly what a
compliant client checks:

```bash
scripts/verify-oauth.sh https://<domain>
```

All checks should pass. (Run against `http://localhost:8787` under `wrangler dev`; the
`WWW-Authenticate` check is skipped locally because `DEV_EMAIL` auto-authenticates `/mcp`.)

## MCP tools

| tool | purpose |
|---|---|
| `log_achievement` | record a completed piece of work (non-work input is quarantined) |
| `list_achievements` | list, filter by project/skill/status |
| `update_achievement` | enrich/correct an existing entry |
| `delete_achievement` | remove a duplicate/folded entry |
| `rearrange_achievements` | group entries by project, persist the order |
| `export_achievements` | get résumé bullets or LinkedIn posts |

All writes are **work-only**: entries the classifier flags as personal or diary are stored
but quarantined to `/personal` and excluded from every export. The tools instruct the
calling model to keep the tracker professional and to tell the user non-work logging isn't
supported here.

## Dashboard

Sign in with Google. Filter by text/project, see your shipped/in-progress counts, and use **résumé bullets** / **LinkedIn post** to export ready-to-paste text. The **Account** page shows your email and lets you rotate your MCP API token.

## Local-first runtime

The repository now includes a single-owner local runtime backed by SQLite. It runs without Cloudflare, Google, Workers AI, remote fonts, or outbound network access:

```bash
pnpm local
```

Open `http://127.0.0.1:8787`, complete the one-time setup, and use the generated bearer token for the local MCP endpoint at `http://127.0.0.1:8787/mcp`. Local data is stored in `./data/bragger.sqlite` by default. Run `pnpm local:smoke` to verify setup, login, API, MCP, and restart persistence.

The local runtime includes the same six MCP tool names, an accessible dashboard with system/light/dark themes, versioned backup/import tooling, and a self-host configuration guard. See [docs/local-runtime.md](docs/local-runtime.md), [docs/local-portability.md](docs/local-portability.md), [docs/self-hosting.md](docs/self-hosting.md), and [docs/docker.md](docs/docker.md) for the current capabilities and limits.

Run the dependency-light contract and security checks with:

```bash
pnpm test:all
```
