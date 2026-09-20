# Runtime adapters

The shared contracts in `src/core` and `src/ports` describe Bragger's domain without choosing a runtime. Concrete adapters live under `src/adapters` and translate that model to the existing Cloudflare D1 and local SQLite representations.

Every achievement storage method accepts `userId` before any record identifier. The adapters also put the tenant predicate in every SQL read and write. A record belonging to another user therefore behaves like a missing record, and reorder operations reject IDs outside the requesting tenant.

## Local composition

The local runtime already opens SQLite with `openLocalDatabase`, applies its migrations, and adds the sync metadata columns. The adapter can be composed without changing the current local HTTP server:

```ts
import { openLocalDatabase } from "../../src/local/database.ts";
import { createHeuristicClassifier } from "../../src/adapters/local/heuristic-classifier.ts";
import { createSqliteAchievementStore } from "../../src/adapters/local/sqlite-achievement-store.ts";
import { createSqliteIdentity } from "../../src/adapters/local/sqlite-identity.ts";

const database = await openLocalDatabase("./data/bragger.sqlite");
const achievements = createSqliteAchievementStore(database);
const identity = createSqliteIdentity(database);
const classifier = createHeuristicClassifier();

const currentUserId = "1";
const page = await achievements.list(currentUserId, { kind: "work", limit: 50 });
const decision = await classifier.classify(currentUserId, {
  title: "Release pipeline",
  summary: "Deployed the release pipeline",
  whatIDid: "Added a guarded rollout",
  impact: "Fewer failed releases",
  project: "Bragger",
  skills: ["TypeScript"],
}, { allowNetwork: false });
```

`SqliteAchievementStore` writes the core camelCase model to the existing snake_case tables. It uses the local `revision`, `updated_at`, and `deleted_at` columns for optimistic writes and soft deletion. `SqliteIdentity` understands the current scrypt password records, hashed bearer tokens, and hashed local sessions; raw credentials never enter a core record or export.

## Hosted composition

The hosted Worker can construct the D1 adapter at a future wiring seam while retaining the current handlers:

```ts
import { createD1AchievementStore } from "../../src/adapters/cloudflare/d1-achievement-store.ts";
import { createD1Identity } from "../../src/adapters/cloudflare/d1-identity.ts";
import { createWorkersAIClassifier } from "../../src/adapters/cloudflare/workers-ai-classifier.ts";

const achievements = createD1AchievementStore(env.DB);
const identity = createD1Identity(env.DB, {
  resolveSession: (sessionId) => existingGoogleSessionResolver(sessionId, env.JWT_SECRET),
});
const classifier = createWorkersAIClassifier({
  run: (model, input) => env.AI.run(model, input),
});
```

The default D1 adapter targets the schema currently deployed by migrations 0001–0006. That schema has `created_at` and `sort_order`, but does not yet have the local sync columns. In this mode the adapter reports `version: 1`, uses `created_at` as `updatedAt`, and performs a physical delete. `hasSyncMetadata: true` is an explicit opt-in for a later additive D1 migration that adds `revision`, `updated_at`, and `deleted_at`; it is not enabled by this change.

`D1Identity` fully implements hashed bearer-token lookup. Hosted browser sessions remain an injected hook because the current product uses signed Google session JWTs and those are intentionally not reimplemented inside the adapter. Password authentication returns `null` for hosted mode, matching the existing Google-only login policy. `WorkersAIClassifier` accepts a narrow runner interface, honors `allowNetwork`, and can fall back to `HeuristicClassifier` when policy or a provider failure prevents an AI request.

## Adapter invariants

- Core and port modules contain no Cloudflare or Node imports.
- Storage IDs are strings at the seam; the D1 and SQLite adapters validate and convert them to safe positive numeric IDs.
- Inputs pass through the shared core validator before SQL writes.
- Pagination cursors encode the stable sort tuple rather than exposing a database offset.
- Local writes update the per-user revision inside the same SQLite transaction as the achievement change.
- Classifier results include provider, version, confidence, reason, and classification time.
- Identity adapters return only a user-scoped `Identity`; token and password material stays inside the adapter.

## Verification

Run the adapter contract tests with:

```sh
node --test tests/adapters/*.test.mjs
pnpm exec tsc --noEmit
```

The D1 tests use a small prepared-statement double, so they verify SQL binding and tenant predicates without requiring a Cloudflare account. The SQLite tests use an in-memory database and exercise CRUD, optimistic versions, soft deletion, sessions, classifiers, and cross-tenant reads.
