# Self-hosting on Cloudflare

This guide creates a private Cloudflare Worker and D1 database for a developer
or small team. It is separate from the hosted `https://bragger.online`
deployment. The self-host profile is explicit: it cannot reuse the hosted
Worker name, D1 database, or site URL by accident.

The repository also has a planned local Node/SQLite runtime. This document
covers the Cloudflare profile only; it still requires a Cloudflare account and
network access. Local-first work is documented in [PHASE_PLAN.md](../PHASE_PLAN.md).

## Prerequisites

- Node.js and pnpm installed.
- A Cloudflare account with Workers and D1 enabled.
- `pnpm install` completed in the repository.
- Wrangler authenticated with the account that owns the new resources:

```bash
pnpm exec wrangler login
pnpm exec wrangler whoami
```

Use a hostname you control for `SITE_URL`. For a public deployment, configure
that hostname in Cloudflare DNS and route it to the Worker after the first
deployment. For a private test, a `workers.dev` URL is sufficient.

## Create a private profile

Copy the tracked example. The destination is ignored and must never be
committed:

```bash
cp wrangler.selfhost.example.toml wrangler.selfhost.toml
```

Create a new D1 database. Choose a name unique to this deployment and record
the returned `database_id` without sharing it with the hosted profile:

```bash
pnpm exec wrangler d1 create brag_tracker_selfhost_alice
```

Edit `wrangler.selfhost.toml` and set:

- `name`: a new Worker name, such as `brag-tracker-alice`.
- `database_name`: the new D1 database name.
- `database_id`: the UUID returned by `wrangler d1 create`.
- `vars.SITE_URL`: the exact HTTPS origin used by this deployment.

The remaining defaults are deliberately restrictive:

| Variable | Self-host default | Purpose |
| --- | --- | --- |
| `ENVIRONMENT` | `self-hosted` | Identifies the deployment mode. |
| `SIGNUP_MODE` | `single-user` | Prevents open signup when runtime support is enabled. |
| `CLASSIFIER_PROVIDER` | `heuristic` | Avoids requiring Workers AI. |
| `MCP_OAUTH` | `off` | Avoids publishing an OAuth server until it is configured. |
| `NETWORK_MODE` | `restricted` | Documents the intended outbound-network posture. |

These values are the self-host configuration contract. The current Worker
implementation still contains the hosted Google OAuth flow; the later shared
runtime phases will make each mode fully authoritative. Do not interpret an
ignored variable as an implemented security boundary.

## Validate before touching Cloudflare

Run the guard against the private file before migrations or deployment:

```bash
node scripts/selfhost/validate-config.mjs wrangler.selfhost.toml
```

It fails if the file uses the production Worker name `brag-tracker`, the
production D1 name or ID, `https://bragger.online`, an invalid mode value, or
an unreplaced placeholder. It also requires a D1 binding and `SITE_URL`.

The tracked example intentionally contains placeholders. Validate its shape
with the explicit opt-in below; this does not make it deployable:

```bash
node scripts/selfhost/validate-config.mjs wrangler.selfhost.example.toml --allow-placeholders
```

The guard has safe fixtures that can be run without Cloudflare credentials:

```bash
node scripts/selfhost/test-validate-config.mjs
```

For an installation-specific production-identifier check, the guard accepts
environment overrides. This is useful if the hosted deployment is renamed:

```bash
BRAG_PRODUCTION_WORKER_NAME=your-hosted-worker \
BRAG_PRODUCTION_D1_DATABASE_NAME=your-hosted-database \
BRAG_PRODUCTION_D1_DATABASE_ID=your-hosted-d1-uuid \
BRAG_PRODUCTION_SITE_URL=https://your-hosted-domain.example \
node scripts/selfhost/validate-config.mjs wrangler.selfhost.toml
```

## Migrate and deploy

Only after validation succeeds, apply the existing migrations to the new D1
database. The explicit `--config` prevents Wrangler from silently selecting
the production `wrangler.toml`:

```bash
pnpm exec wrangler d1 migrations apply brag_tracker_selfhost_alice \
  --remote --config wrangler.selfhost.toml
pnpm exec wrangler deploy --config wrangler.selfhost.toml
```

Set secrets on the self-hosted Worker with the same config. Wrangler prompts
for each value; do not put secret values in TOML or shell history:

```bash
pnpm exec wrangler secret put JWT_SECRET --config wrangler.selfhost.toml
pnpm exec wrangler secret put ADMIN_EMAIL --config wrangler.selfhost.toml
pnpm exec wrangler secret put ADMIN_TOKEN --config wrangler.selfhost.toml
```

If Google sign-in is enabled for this deployment, set the Google client
secrets too and add the self-host callback URL in Google Cloud Console:

```bash
pnpm exec wrangler secret put GOOGLE_CLIENT_ID --config wrangler.selfhost.toml
pnpm exec wrangler secret put GOOGLE_CLIENT_SECRET --config wrangler.selfhost.toml
```

Use the self-host `SITE_URL` as the OAuth redirect base. Never reuse the
hosted OAuth client configuration without adding and reviewing the new
callback URI.

## Verify and operate

After deployment, check the Worker health endpoint using the self-host URL:

```bash
curl --fail-with-body "$SITE_URL/health"
```

Keep the self-host D1 backup separate from the hosted database. Before
migrations and upgrades, export a timestamped backup:

```bash
mkdir -p .selfhost-data/backups
pnpm exec wrangler d1 export brag_tracker_selfhost_alice --remote \
  --output ".selfhost-data/backups/brag_tracker_selfhost_$(date -u +%Y%m%dT%H%M%SZ).sql"
```

The backup directory and local Wrangler state are ignored. Store a copy in
operator-controlled encrypted storage if the deployment matters.

For a private MCP endpoint, prefer a private network or an authenticated
reverse proxy. Do not expose a bearer token in a public URL, commit it, or
place it in browser source. The hosted MCP OAuth metadata is not enabled by
the self-host template's `MCP_OAUTH = "off"` setting; verify the runtime
supports that setting before exposing MCP publicly.

## Self-host checklist

- [ ] `wrangler.selfhost.toml` is a private, ignored file.
- [ ] Worker name is unique and is not `brag-tracker`.
- [ ] D1 database name and ID are newly created for this deployment.
- [ ] `SITE_URL` is not `https://bragger.online`.
- [ ] `node scripts/selfhost/validate-config.mjs ...` passes.
- [ ] Migrations were applied to the self-host D1 database only.
- [ ] Secrets were entered with Wrangler and are not in files or logs.
- [ ] Health check passes at the self-host URL.
- [ ] A backup and restore procedure has been tested.
- [ ] MCP is private or protected by an authenticated reverse proxy.
