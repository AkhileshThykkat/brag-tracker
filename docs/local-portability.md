# Local backup and restore

The local runtime can create a versioned JSON backup containing achievement data only. It never reads or writes password hashes, bearer-token hashes, browser sessions, OAuth secrets, or provider keys into the backup. The backup is suitable for moving records between local Bragger instances, but it should still be treated as private because the records themselves may contain sensitive work or diary content.

## Create a backup

Run the commands from the repository root. The local process must already have an owner in the selected database.

```sh
node --experimental-strip-types scripts/local/backup.mjs \
  --database ./data/bragger.sqlite \
  --output ./bragger-backup.json
```

Without `--output`, the JSON is written to standard output. The backup contains a format name, version, export timestamp, an opaque source instance ID, and records across `work`, `personal`, and `diary` kinds. It does not contain the local owner email or name.

## Dry-run first

Import always starts as a dry-run. It reports `creates`, `skips`, `conflicts`, and `invalid` records without inserting achievements.

```sh
node --experimental-strip-types scripts/local/import.mjs \
  ./bragger-backup.json \
  --database ./data/bragger.sqlite \
  --dry-run
```

Save the `plan_hash` from that report. A dry-run may create only local bookkeeping metadata and a portability index; it does not create, update, or delete achievement records.

## Apply an reviewed plan

Applying requires the plan hash from a dry-run. The importer recalculates the plan inside the write transaction and refuses to apply if the backup or database has changed. Invalid records also block the apply, so the restore cannot silently become partial.

```sh
node --experimental-strip-types scripts/local/import.mjs \
  ./bragger-backup.json \
  --database ./data/bragger.sqlite \
  --apply \
  --plan-hash PLAN_HASH_FROM_DRY_RUN
```

The restore is append-only. Existing records are never updated or deleted:

- `skip` means the same source record was already restored or identical content already exists.
- `conflict` means the same source record identity exists with different content. Resolve it by reviewing the backup; the importer leaves the local record untouched.
- `invalid` means the record failed the local achievement validation rules or contained unsupported fields.
- `create` means a new achievement will be appended. Its local ID and creation timestamp are assigned by the target database; the source ID remains in the portability index.

The portability index is an internal SQLite table used to make repeated restores idempotent and to detect changed source records. It contains opaque source IDs, target achievement IDs, and content hashes; it contains no credentials.

## JSON contract

The current envelope is `bragger-local-backup` version `1`. Records include the achievement fields, kind, source ID, original creation timestamp, and sort order. Import accepts only the documented fields and validates every record before any apply transaction begins. Future incompatible envelope changes must use a new version rather than silently changing version 1 semantics.

Keep backup files outside public directories and protect them with the same care as the original database. Restore into a disposable copy first when testing an unfamiliar backup.
