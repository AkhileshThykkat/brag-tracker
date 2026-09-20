# Shared architecture foundation

The shared seam lives under `src/core` and `src/ports`. It is deliberately
independent of Cloudflare Workers, D1, SQLite, Node, HTTP, and the MCP SDK.
Hosted and local adapters can therefore evolve behind the same contracts.

## Core domain

`src/core/types.ts` is the canonical domain vocabulary:

- `Achievement`, `AchievementInput`, and `AchievementPatch` describe the
  achievement record and its three kinds: `work`, `personal`, and `diary`.
- `User` and `UserId` make ownership explicit.
- IDs are strings at this seam. D1 and SQLite adapters may keep integer primary
  keys internally, but must normalize them before returning core values.
- Core fields use camelCase. Adapters map existing snake_case storage fields at
  their edge instead of teaching the domain about a database.
- `version`, `updatedAt`, and `deletedAt` support optimistic writes and future
  sync without requiring a particular storage engine.

`validation.ts` is the single input-validation seam. It returns structured
issues and a trimmed, normalized value. Create validation requires `title` and
`summary`; patch validation can validate a partial input. The limits are
intentionally aligned with the current hosted safety limits, while URL checks
accept only absolute HTTP(S) links without embedded credentials.

## Ports

The ports are small interfaces with explicit ownership:

- `AchievementStore` requires `userId` on every read and write, including
  pagination, updates, deletes, and reorder operations.
- `UserStore` requires `userId` whenever it addresses an existing user.
- `Classifier` receives `userId` and an explicit `allowNetwork` policy so an
  offline local adapter cannot accidentally call a hosted provider.
- `IdentityPort` keeps sessions and authentication outside domain records.
- `Exporter` produces a format-specific artifact from an explicit user-scoped
  request.
- `SyncPort` applies mutations under a caller-supplied `userId` and pulls a
  user-scoped cursor.

Adapters should depend on these interfaces, not the other way around. The
current Worker and local implementations remain unchanged until a later wiring
phase proves the mappings with adapter contract tests.

## Export contract

Portable JSON uses the stable `bragger.export` schema and version `1`. An
envelope contains the owner identity needed to explain a backup, the source
runtime, and records with stable source IDs, versions, timestamps, ordering,
and tombstones. It contains no passwords, bearer tokens, sessions, OAuth
secrets, or provider keys. A future importer must reject unknown schema versions
or run an explicit migration before applying them.

## Sync contract

A `SyncMutation` is idempotent by `mutationId`, scoped by `userId`, addressed by
`entityId`, and guarded by `baseVersion`. Creates and updates carry a payload;
deletes carry `null`. A cursor is opaque to callers and is bound to a user. The
server returns an explicit `SyncConflict` when the expected version cannot be
applied, including the current server record when available. Conflict handling
belongs to a later adapter/application module; the core contract does not hide a
last-write-wins policy.

## Verification

The tests in `tests/core` run with Node's built-in test runner and import only
the dependency-free core modules. They cover normalized input, required fields,
limits, unsafe links, date/status vocabulary, export versioning, user-scoped
mutation identity, and operation-specific sync payload rules. No runtime or
database is needed to execute them.

