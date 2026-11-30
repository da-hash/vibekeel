# Review hunts: what to look for and examples

## Parallel paths that drift apart

AI-written changes most often fix one path and forget its sibling. When the diff touches one, open the others:

| If this changed... | ...check this too |
|---|---|
| success handler | error/failure handler, partial success |
| create | update, duplicate/copy, import |
| feature flag on | flag off (and the cleanup when the flag is removed) |
| query select fields | the response type/serializer and every consumer |
| optimistic UI update | the rollback when the request fails |
| sandbox / test-mode code | production code path (and vice versa) |
| web client | mobile client, email templates, exports, admin views |
| API v2 | v1 still supported? |
| validation on the client | the same validation on the server |
| one locale / currency / time zone | the others |

## Silent failures

For each item, name an unexpected error it could hide and say who would notice:
- `catch (e) {}` or `catch` that only logs, then continues as if it succeeded.
- Fallback values that look like real data (`return []`, `return 0`, `?? 'default'`) on a failed fetch.
- Retries that give up quietly; promises without `.catch` / unawaited in request handlers.
- Ignored return values (`fs.write`, `update` returning 0 rows, HTTP status not checked).
- Stub or placeholder implementations left in production code ("TODO: implement", hard-coded success).

## Data and schema compatibility

- New non-null column without a default on a live table; renamed or dropped columns still read by the old version
  during deploy; enum values added in code before the database.
- Serialized formats (JSON in DB, cache, queues, localStorage, webhooks): can the old reader read the new format?
  Can the new reader read data written before?
- Is there a rollback path? Expand (add) → migrate (backfill, dual-write) → contract (remove) in separate releases.

## Concurrency and idempotency

- Double click / double submit creating two records or two charges.
- Webhooks and queue messages delivered twice or out of order: is there an idempotency key or a unique constraint?
- Check-then-act: `if (!exists) create()` without a unique index; read-modify-write without a transaction or version check.
- Long operations triggered from the UI without a disabled state or job status.

## Exploratory heuristics (for charters)

Pick the few that fit the change:
- **Structure, Function, Data, Interfaces, Platform, Operations, Time** - which of these did the change touch?
- **Zero, one, many**; **beginning, middle, end**; **too big, too small, just right**.
- **Interrupt**: back button, refresh, close tab mid-flow, lose network, session expires, two tabs at once.
- **CRUD**: create, read, update, delete, and the same on someone else's data.
- **Timeouts and slowness**: slow API, slow third party, large inputs and lists.
- **Permissions**: logged out, regular user, other user, admin, deactivated user.

A charter is one line: "Explore <area> with <resources/conditions> to discover <kind of risk>", time-boxed to
15-30 minutes, with notes of what was tried and found.

## Test smells (tests that assert nothing)

- Expected value computed by the code under test or a shared helper.
- Asserting on a mock you configured; mocking the very function under test.
- Only "does not throw", `toBeTruthy()`, `toBeDefined()` where a specific value is knowable.
- Snapshot changed in the same commit as the logic, nobody reviewed the snapshot diff.
- Property tests whose `assume()`/filters reject almost every input (vacuous).
- Tests that read source code text or rely on test order.
- Sleeps (`setTimeout`, `time.sleep`) instead of waiting for a condition - flaky by design.
