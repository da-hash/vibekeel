---
name: migrate
description: Plan and rehearse a database schema or data migration so it can't lose data or take the app down - an expand/contract plan, a rehearsal on a disposable copy of the database, integrity checks before and after, the right deploy order, and a recovery you have actually tested. Use before changing tables, columns, indexes or constraints, backfilling or transforming data, splitting or merging tables, or moving data between systems.
argument-hint: "[the schema or data change]"
---

# Migrate data safely

Most data-loss incidents come from migrations that were only ever run once, in production. This skill turns a
migration into a procedure that was **rehearsed and proven reversible** before it touches real data.
Input: `$ARGUMENTS`. Run `/vibekeel:impact` first if you don't know everything that reads this data.

## 1. Plan with expand / contract

Never rename, retype or drop in one step while the app is running. Split the change:

1. **Expand**: add the new structure (nullable column, new table, new index created concurrently). Old code
   keeps working.
2. **Migrate**: write to both, backfill in batches (small transactions, resumable, throttled), verify.
3. **Switch**: deploy code that reads the new structure.
4. **Contract**: after a safe period with no reads of the old structure, remove it in a separate deploy.

For each step, write down: the exact SQL/migration file, whether it locks (and for how long on this table size),
how long it takes at production volume, and how to undo it.

Watch for: `NOT NULL` without a default on a big table, non-concurrent index builds, foreign keys that validate
the whole table, type changes that rewrite the table, and anything that runs inside one huge transaction.

## 2. Integrity checks (write them before the migration)

Queries that must give the same answer before and after (or the expected new answer):
- row counts per table touched; counts per status or type;
- sums or checksums of key columns (money, quantities);
- no orphans (child rows without parents), no unexpected `NULL`s, uniqueness still holds;
- a sample of specific records compared field by field.

Save them as a script (`scripts/migration-checks/<name>.sql` or a test), so the rehearsal and production use the
same checks.

## 3. Rehearse on a disposable copy

- Get a copy at realistic size: a restored backup or a sanitized snapshot. Never rehearse on production,
  and keep personal data out of laptops (use sanitized data or a disposable cloud database).
- Run: integrity checks → migration → integrity checks → app smoke test against the copy → **rollback** →
  integrity checks again. Time each step.
- Record it as evidence: `node "<vibekeel>/scripts/gate.js" run migrate-<name> --check "before::…" --check
  "migrate::…" --check "after::…" --check "rollback::…" --check "after-rollback::…"`.
- If the rollback isn't clean, you don't have a rollback: fix the plan and rehearse again.

## 4. Deploy order

Write the order down and follow it:

1. Backup taken **and restore tested** (`/vibekeel:deploy` covers backups). Note the backup ID.
2. Expand migration (low-traffic window if it locks).
3. Deploy code that writes both / tolerates both shapes.
4. Backfill in batches, with progress logged and the integrity checks run at the end.
5. Deploy code that reads the new shape. Watch errors and key metrics.
6. Contract migration only in a later release, after the old shape is unused.

Migrations run as their own step (`prisma migrate deploy`, `rails db:migrate`, `alembic upgrade head`), not on
every app boot, so they run once and failures are visible. vibekeel's deploy guard asks before production
migration commands without a fresh launch gate.

## 5. Recovery you have proven

For each step: the undo (down migration or a forward fix), the point after which you restore from backup instead,
and how long the restore takes. "We have backups" isn't a plan until a restore was timed.

```
## Migration: <name>
| Step | Change | Locks? / duration at prod size | Undo | Rehearsed |
## Integrity checks (before = after?)
## Rehearsal evidence: .vibekeel/gates/migrate-<name>.json (commit …)
## Deploy order and owner
## Recovery: backup <id>, restore time <…>, point of no return <…>
```
