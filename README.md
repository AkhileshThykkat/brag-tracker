# brag-tracker

A password-protected achievement tracker so you never forget what you built. Claude Code logs your work automatically via an MCP server; you read/export it from a private dashboard for your résumé and LinkedIn.

Nothing is entered by hand. As work gets done, Claude Code calls the MCP `log_achievement` tool, which writes to a Cloudflare Worker backed by a D1 (SQLite) database.

## Architecture

```
Claude Code ──stdio──> MCP server (local, Node)
                            │  HTTPS + Bearer API_TOKEN
                            ▼
                 Cloudflare Worker ──> D1 (SQLite)
                    ├─ POST/GET/PATCH /api/achievements   (token OR session)
                    ├─ GET  /api/export?format=resume|linkedin
                    └─ /  dashboard  (password login → HMAC session cookie)
```

- **Worker + D1** own the data and serve the dashboard. Free tier easily covers single-user use.
- **MCP server** runs locally when Claude Code starts and exposes the logging tools.
- **Two auth paths**: machines use `API_TOKEN` (Bearer); humans log into the dashboard with `DASHBOARD_PASSWORD`, getting a tamper-proof HMAC-signed cookie. `/api` accepts either.

## Sanitization rule

The MCP tool descriptions instruct the model to record work in **generalized** terms that show skill without exposing proprietary or confidential system architecture. Keep it that way: the cloud DB should hold résumé-grade descriptions, not internal designs.

## Data model (`achievements`)

`title, summary, what_i_did, impact, skills[], complexity, project, links[], status, occurred_on, created_at`

`status` ∈ `shipped | in-progress | prototype`. `skills` and `links` are JSON arrays.

## Setup / redeploy

```bash
pnpm install                      # deps
pnpm db:migrate:remote            # apply migrations to remote D1
pnpm deploy                       # deploy the Worker
pnpm mcp:build                    # bundle the MCP server -> dist/mcp-server.mjs
```

### Secrets (set once, never committed)

```bash
wrangler secret put API_TOKEN          # bearer token for the MCP server
wrangler secret put SESSION_SECRET     # HMAC key for dashboard cookies
wrangler secret put DASHBOARD_PASSWORD # dashboard login password
```

For local `wrangler dev`, copy `.dev.vars.example` to `.dev.vars` (gitignored).

### Register the MCP server in Claude Code

```bash
claude mcp add brag-tracker --scope user \
  --env BRAG_API_URL=https://brag-tracker.<subdomain>.workers.dev \
  --env BRAG_API_TOKEN=<API_TOKEN> \
  -- node "$HOME/Documents/Work/brag-tracker/dist/mcp-server.mjs"
```

## MCP tools

| tool | purpose |
|---|---|
| `log_achievement` | record a completed piece of work |
| `list_achievements` | list, filter by project/skill/status |
| `update_achievement` | enrich/correct an existing entry |
| `export_achievements` | get résumé bullets or LinkedIn posts |

## Dashboard

Visit the Worker URL, log in with the dashboard password. Filter by text/project, and use **Copy résumé bullets** / **Copy LinkedIn post** to export ready-to-paste text.
