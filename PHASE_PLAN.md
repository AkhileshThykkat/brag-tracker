# Bragger UI, backend, and local-first roadmap

Status: planning artifact only

Branch: `planning/ui-backend-phase-roadmap`

Baseline: the current hosted Worker deployment remains the production path at `https://bragger.online`. This roadmap adds capabilities around that path and does not replace it.

## Product direction

Bragger should work as a calm, private work log that is useful in three settings:

1. The hosted product at `bragger.online`, with Google sign-in, D1, Workers AI classification, and the current MCP OAuth flow.
2. A single-person local installation that works without Cloudflare, Google, Workers AI, external fonts, analytics, or an internet connection.
3. An optional connected mode where a user deliberately links a local installation to the hosted service and chooses what to synchronize.

The hosted and local products should share the same domain vocabulary and API/MCP contracts while keeping deployment-specific identity, storage, classification, and transport adapters separate.

## Decisions to hold constant

- Keep `bragger.online` as the canonical hosted URL.
- Preserve the six existing MCP tool names and their required fields.
- Preserve the existing REST response shapes while adding fields only where backwards-compatible.
- Keep the current hosted Google OAuth and MCP OAuth behaviour during the migration.
- Prefer server-rendered HTML and progressive enhancement over a full SPA rewrite.
- Make local mode useful before any sync feature exists.
- Make export and import explicit, inspectable, and reversible before adding automatic synchronization.
- Keep model-provider credentials on the server side; local offline mode must not need a provider key.

## Architecture target

Move the application toward a ports-and-adapters shape without performing a large rewrite in one step.

```text
UI / REST / MCP transports
              |
       application services
              |
       domain types + policies
              |
     ports (storage, identity, classifier)
          /                    \\
 Cloudflare adapters       local adapters
     D1 / Google / AI       SQLite / password / heuristic
```

Suggested ownership after extraction:

```text
src/core/
  types.ts                 Achievement, user, project, skill, result types
  validation.ts            Shared input limits and validation rules
  achievements.ts          Create, update, delete, reorder, filter policies
  classification.ts        Classification result and quarantine policy
  exporters.ts             Versioned JSON export/import envelopes
  sync.ts                  Mutation metadata and conflict primitives

src/ports/
  achievement_store.ts
  user_store.ts
  classifier.ts
  identity.ts
  oauth_store.ts

src/adapters/cloudflare/
  d1_achievement_store.ts
  d1_user_store.ts
  d1_oauth_store.ts
  workers_ai_classifier.ts
  google_identity.ts

src/adapters/local/
  sqlite_database.ts
  sqlite_achievement_store.ts
  local_identity.ts
  heuristic_classifier.ts

src/transports/mcp/
  tools.ts
  executor.ts
  json_rpc.ts
  http_handler.ts

src/runtimes/
  cloudflare_worker.ts
  local_node.ts
```

Do not create a monorepo or duplicate the entire application before these seams are proven. Extract one vertical slice at a time and keep the Worker route behaviour covered by contract tests.

## Phase 0: contract baseline and safety net

Goal: establish what must remain compatible before changing UI or storage.

Work:

- Record the current REST routes, methods, status codes, content types, authentication requirements, and response envelopes.
- Record the current MCP initialize, ping, tools/list, tools/call, notifications, malformed JSON, empty input, and batch behaviour.
- Add contract tests for all six existing MCP tools, including success, missing field, malformed field, unauthorized, and user-scoping cases.
- Add tests for bearer token creation, hashing, rotation, revocation, and blocked token use.
- Add tests for Google OAuth PKCE state, nonce, callback errors, session creation, and logout.
- Add tests for classifier output parsing, low-confidence handling, quarantine, retry, and reclassification.
- Add tests for export, import dry-run, reorder, delete, filtering, and pagination once the latter exists.
- Add a small fixture dataset that contains work, personal, diary, project, and skill records.
- Add a request ID to structured server logs and preserve it in error responses.
- Define stable error codes such as `AUTH_REQUIRED`, `FORBIDDEN`, `INVALID_INPUT`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`, and `INTERNAL_ERROR`.

Acceptance:

- The current hosted endpoints pass the contract suite.
- A local test runner can execute domain and transport tests without Cloudflare credentials.
- A failing compatibility test blocks later phases from silently changing MCP or REST behaviour.

## Phase 1: visual foundation and theme system

Goal: turn the portfolio-inspired refresh into a coherent system that can support the rest of the product.

Visual direction:

- Warm paper surfaces, burnt orange accent, dark ink text, muted editorial metadata, and restrained borders.
- Large but compact page titles, monospaced labels for dates and technical metadata, and generous horizontal rhythm.
- Achievement rows should read like a living ledger rather than a dense admin table.
- Keep the current server-rendered approach and add small progressive-enhancement scripts where interaction needs them.

Theme behaviour:

- Add an explicit three-state switcher: `system`, `light`, and `dark`.
- Store the preference under a versioned key such as `bragger.theme`.
- Apply an early inline head script before first paint so a stored dark preference does not flash a light page.
- Use semantic tokens (`--surface`, `--surface-raised`, `--ink`, `--muted`, `--border`, `--accent`, `--focus`) instead of hard-coded colour values.
- Honour `prefers-color-scheme` only when the user selects `system`.
- Keep focus outlines visible and test contrast in both themes.
- Respect `prefers-reduced-motion`; animations should be short and optional.
- Ensure the toggle works with keyboard input, has an accessible name, and exposes its current state.
- Avoid external font and image dependencies in local offline mode. Use the current system and monospace stacks as fallbacks.

Shared primitives:

- Page shell with brand, navigation, account controls, and environment/status indicator.
- Editorial section header with eyebrow, title, description, and action slot.
- Achievement row with date, type, title, project, skills, and action menu.
- Empty state, error state, loading state, confirmation dialog, toast, badge, filter chip, and pagination controls.
- Form field primitives with inline validation, character limits, keyboard order, and server error mapping.

Acceptance:

- Every current route renders in system, light, and dark modes.
- Theme preference survives navigation and reload.
- No flash of the wrong theme on a normal browser load.
- Keyboard-only navigation, focus visibility, reduced motion, and minimum contrast are manually checked.

## Phase 2: dashboard information architecture

Goal: make the daily workflow fast while preserving the portfolio-like visual language.

Dashboard improvements:

- Keep the editorial ledger as the primary view.
- Add a compact summary showing recent activity, active projects, top skills, and an unclassified/review count.
- Add URL-addressable filters: `q`, `project`, `kind`, `from`, `to`, `status`, `view`, and `page`.
- Preserve filters across pagination and browser back/forward navigation.
- Add saved views locally first; do not require a new server table until the interaction is validated.
- Add a review queue for ambiguous classifier results and incomplete entries.
- Add a timeline view for chronological review and a project view for portfolio preparation.
- Add an optional focus mode that removes summary chrome and shows the writing flow.

Create and edit flow:

- Make quick capture one short form with a clear default type and optional project/skill fields.
- Keep advanced metadata collapsed until requested.
- Support edit, duplicate, archive/delete with an explicit confirmation for destructive actions.
- Preserve server-side validation and return field-level errors without losing the draft.
- Add a draft recovery mechanism in the browser for interrupted local or hosted forms.

Portfolio and export surfaces:

- Add a project profile page with selected achievements, skills, dates, and a concise narrative.
- Add a review screen before exporting.
- Support Markdown, JSON, and print-friendly HTML first; add PDF only when its layout is stable.
- Keep private fields out of public/portfolio exports unless explicitly selected.

Backend support:

- Add cursor pagination with a stable `(occurred_on, id)` ordering.
- Add indexes for `(user_id, kind, occurred_on, id)`, `(user_id, project)`, and any filter that is proven hot by query evidence.
- Select explicit columns instead of `SELECT *` in list and export queries.
- Return total counts only when requested because counting every filtered view can be expensive.
- Add ETags or a cheap revision marker to read-heavy dashboard responses.

Acceptance:

- A user can capture, find, edit, review, and export an achievement without losing context.
- The URL fully describes a filtered dashboard view.
- Large fixture data remains responsive without loading every achievement into memory.

## Phase 3: hosted backend hardening and self-host profile

Goal: make deployment configuration safe and predictable before adding another runtime.

Configuration:

- Add `wrangler.selfhost.example.toml` as a tracked template.
- Add `wrangler.selfhost.toml` to ignore rules for private local configuration.
- Add a deployment guard that rejects the production worker name, production D1 database ID, and production `SITE_URL` when a self-host profile is selected.
- Make environment modes explicit: hosted, self-hosted Cloudflare, local Node, and test.
- Add `SIGNUP_MODE=open|allowlist|single-user`.
- Add `CLASSIFIER_PROVIDER=workers-ai|heuristic|none`.
- Add `MCP_OAUTH=on|off`.
- Keep hosted defaults compatible with the current deployment; use restrictive defaults in self-host templates.

Security and reliability:

- Add health and readiness endpoints that do not disclose secrets or personal data.
- Validate URL, project, skill, title, description, and export size limits in one shared module.
- Validate Google issuer, audience, signature, expiry, and nonce rather than trusting decoded claims.
- Rate-limit login, OAuth callbacks, token creation, classifier calls, and expensive exports.
- Clean expired sessions, OAuth state, authorization codes, and PKCE transactions on a scheduled or bounded path.
- Add security headers, same-origin checks where appropriate, and sanitized public error messages.
- Add audit events for login, token rotation, import, export, delete, and account-link actions.
- Ensure logs never contain access tokens, session secrets, authorization codes, raw diary text, or provider keys.

Acceptance:

- A self-host profile can be configured without editing production identifiers accidentally.
- Configuration errors fail at startup with actionable messages.
- Health checks distinguish a live process from a ready database.
- Hosted contract tests continue to pass unchanged.

## Phase 4: shared domain core and Cloudflare adapters

Goal: remove runtime-specific logic from business rules while keeping the existing Worker stable.

Work:

- Introduce shared domain types and validators behind existing route functions.
- Define storage ports whose methods always receive an explicit `userId`.
- Move achievement create/update/delete/reorder/filter policies into application services.
- Wrap the current D1 queries in adapters without changing query semantics.
- Move Workers AI parsing and confidence/quarantine policy behind the classifier port.
- Move Google identity and local session policy behind the identity port.
- Move MCP tool definitions and argument validation into a transport-neutral executor.
- Keep Cloudflare bindings at the edge adapter and runtime entry point.

Tenant and data rules:

- Every storage read and mutation must scope by authenticated user ID.
- Never accept a client-supplied user ID as authority.
- Preserve ownership checks when an achievement references a project or skill.
- Use idempotency keys for mutations that can be retried by a browser or MCP client.
- Record a mutation receipt when an idempotency key is accepted.

Acceptance:

- The Worker still serves the same public routes and MCP tools.
- Domain tests run without D1 or Workers AI.
- A second adapter can implement the same ports without importing Cloudflare types.

## Phase 5: local runtime, SQLite, and offline MCP

Goal: deliver a genuinely useful local installation with no hosted dependencies.

Recommended first implementation:

- Add a small Node `node:http` runtime rather than introducing a framework.
- Use SQLite through a conservative, well-supported adapter such as `better-sqlite3`; evaluate Node built-in SQLite only after the runtime contract is stable.
- Keep local data under `./data/bragger.sqlite` by default and allow an absolute `DATABASE_PATH` override.
- Enable foreign keys, WAL mode, a busy timeout, and bounded transactions.
- Run migrations on startup with a local schema version table.
- Do not read production `wrangler.toml` or production secrets.

Local defaults:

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

First-run flow:

- `GET /setup` appears when no owner exists.
- The user creates the owner account and a password.
- Passwords use a slow, memory-hard password hash and are never stored in plaintext.
- The user creates an MCP bearer token and sees the raw token once.
- The local server creates a normal session cookie for the browser.
- `/health` reports process and database readiness.
- A clear local-mode indicator appears in the UI.

Offline behaviour:

- No Google login, Workers AI, remote font, telemetry, or outbound request is required.
- The heuristic classifier suggests project and skill metadata from local dictionaries and simple text rules.
- Low-confidence suggestions go to review and never silently alter a record.
- The same six MCP tools work over a local HTTP MCP endpoint and through the existing stdio bridge once its endpoint is configurable.
- The local MCP token is hashed at rest, revocable, rotatable, scoped, and shown only once.

Acceptance:

- A fresh machine can run setup, create an achievement, search it, export it, and call MCP with networking disabled.
- Restarting the local server preserves data and sessions according to the documented policy.
- The local runtime passes the same transport and domain contract suite as the Worker.

## Phase 6: import, export, backup, and restore

Goal: make the local installation safe to adopt before sync exists.

Data envelope:

- Use a versioned JSON envelope with `format`, `version`, `exported_at`, `source`, and `records` fields.
- Include stable record IDs, timestamps, type, project, skills, and revision metadata.
- Keep full private backups separate from portfolio exports.
- Never export password hashes, session cookies, raw bearer tokens, OAuth secrets, or provider keys.
- Preserve enough metadata to restore ordering and relationships.

Import workflow:

- Default to a dry run that reports creates, updates, skips, conflicts, invalid records, and ID remaps.
- Show the report before applying changes.
- Apply imports in a transaction with an append-only audit entry.
- Support a generated rollback package or inverse operation for the imported mutation set.
- Enforce input size and record count limits.
- Reject unknown future format versions unless the user explicitly chooses a compatible mode.

Backup workflow:

- Provide a CLI and UI action to create a timestamped backup.
- Document filesystem permissions and restore steps.
- Add a backup freshness indicator without uploading anything.

Acceptance:

- A user can move a private dataset between two local installations without server credentials.
- A dry run is required before destructive overwrite or merge behaviour.
- Restore tests cover partial, duplicate, invalid, and interrupted input.

## Phase 7: Docker and self-hosting documentation

Goal: make local hosting repeatable for developers and small private deployments.

Work:

- Add a multi-stage Dockerfile only after native Node runtime tests pass.
- Add a minimal compose file with a persistent `/data` volume and loopback-safe defaults for local use.
- Add an example reverse-proxy configuration with TLS and forwarded-header guidance.
- Document secrets, backup, upgrades, migrations, health checks, logs, and disaster recovery.
- Document how to expose MCP safely; recommend private network or an authenticated reverse proxy.
- Add a self-host checklist that explicitly distinguishes local, private LAN, and public internet deployments.
- Add a smoke test that starts the container, runs setup, writes an achievement, calls health, and performs an MCP tool call.

Acceptance:

- `docker compose up` produces a usable instance with persistent data.
- Upgrading the image does not silently delete the database.
- The documentation contains a tested backup and restore path.

## Phase 8: browser local-first cache and optional sync

Goal: improve resilience while retaining the local server as the durable source for local mode.

This phase is optional and follows the local runtime. The browser cache must never become the only copy of a user’s history.

Client storage:

- Use IndexedDB for drafts, recent reads, pending mutations, and saved views.
- Add an opaque client ID and a mutation queue.
- Include `client_mutation_id`, `created_at`, `updated_at`, `base_revision`, and `deleted_at` where relevant.
- Display offline, pending, synced, and conflict states clearly.
- Retry idempotent mutations with bounded backoff and a visible retry action.

Server sync contract:

- Add an opt-in `/api/sync` protocol with cursor-based pulls and batched pushes.
- Add mutation receipts so retries are safe.
- Use per-record revisions or server timestamps; do not rely on client clocks for authority.
- Define conflict policy by record type: field merge only where safe, otherwise preserve both versions and require review.
- Allow selective project sync and an explicit account-link flow.
- Provide dry run, pause, unlink, and rollback controls.

Hosted sync rules:

- No local record is uploaded until the user chooses an account and scope.
- Do not automatically upload private/diary entries because a browser is online.
- Make the connected account and last sync time visible.
- A failed sync must leave the local record available and explain what needs review.

Acceptance:

- The user can work offline, reconnect, inspect pending changes, and resolve a conflict.
- Duplicate retries do not create duplicate achievements.
- Disconnecting the hosted account stops future network requests and keeps the local dataset usable.

## Phase 9: performance and observability optimization

Goal: optimize based on measured bottlenecks rather than adding speculative infrastructure.

Database:

- Measure query timings and row counts in development and self-host mode.
- Add indexes only for observed filters and ordering.
- Avoid loading full descriptions into list views when the UI needs summaries.
- Bound export and classifier batch sizes.
- Use prepared statements and transactions for bulk mutations.
- Vacuum/backup guidance should be explicit and scheduled by the operator.

Application:

- Cache immutable or revisioned read results with ETags.
- Cache classifier results using a content hash, classifier version, and prompt/rule version.
- Use bounded concurrency for classifier calls.
- Make retry policies specific to error type and preserve idempotency.
- Keep error pages useful without exposing internal stack traces.

Observability:

- Log request ID, route, method, status, duration, authenticated actor class, and adapter name.
- Record classifier latency, confidence distribution, retry count, and failure class without raw private text.
- Add local diagnostics that can be downloaded by the user.
- Add a redaction test for logs and exported diagnostics.
- Track MCP tool latency and error codes separately from HTTP transport errors.

Acceptance:

- Performance changes are tied to a measured query, render, classifier, or transport bottleneck.
- Diagnostics can be shared without leaking credentials or achievement content.

## Phase 10: release and maintenance loop

Goal: make the project easy to evolve without breaking hosted or local users.

Release lanes:

- Hosted Worker: production migrations, contract suite, OAuth verification, deploy, live health check, live MCP metadata check.
- Self-host Cloudflare: template validation, migration dry run, production-identifier guard, health check.
- Local Node: fresh install, restart persistence, offline smoke test, export/import, MCP call.
- Docker: clean volume, persistent volume, upgrade, backup/restore, reverse-proxy smoke test.

Versioning:

- Version the export format and sync protocol independently from the app version.
- Treat MCP tool names and required arguments as compatibility surfaces.
- Document deprecations before removing routes or fields.
- Add migration notes for schema and configuration changes.

## Recommended implementation order

The recommended order keeps the current product usable while reducing future rewrite risk:

1. Phase 0 contract baseline.
2. Phase 1 design tokens, three-state theme switcher, accessibility, and shared UI primitives.
3. Phase 2 dashboard information architecture, filters, review queue, and exports.
4. Phase 3 deployment guards, configuration modes, health checks, and security hardening.
5. Phase 4 shared domain ports and Cloudflare adapters.
6. Phase 5 local Node/SQLite runtime with heuristic classification and offline MCP.
7. Phase 6 explicit backup, restore, import, and export tooling.
8. Phase 7 Docker and self-host documentation.
9. Phase 8 optional browser cache and hosted sync.
10. Phase 9 measured optimization and Phase 10 release automation.

The light/dark request belongs in Phase 1 and should ship independently of local mode. Local-first is feasible; it should begin with a local server and durable SQLite data, then add browser cache and optional hosted sync only after the standalone workflow is trustworthy.

## Explicit non-goals for the first local release

- Replacing `bragger.online`.
- Requiring Cloudflare, Google OAuth, Workers AI, or an internet connection.
- Renaming or removing existing MCP tools.
- A full client-side SPA rewrite.
- Multi-user teams and organization billing.
- Postgres, vector search, real-time collaboration, or mobile apps.
- Automatic production import or background upload of private records.
- Treating browser storage as the permanent source of truth.

## Definition of done for the roadmap

- Hosted mode remains compatible and deployable.
- A developer can run the local mode on loopback with one documented command.
- Local mode can create, search, edit, export, restore, and call MCP with networking disabled.
- The UI has a tested system/light/dark choice and a visible local/hosted status.
- Self-host configuration cannot accidentally point at production identifiers.
- Import/export and sync have dry-run, conflict, and rollback semantics.
- Backend optimizations are measured, bounded, and covered by contract or domain tests.
