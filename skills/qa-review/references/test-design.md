# Focused test design

Pick scenarios from the actual change and its evidence. Do not include every category by default.

## Functional and UI

- Acceptance-criteria happy paths.
- Invalid, missing, malformed, empty, boundary and unexpected input.
- Roles and permissions; feature-flag on/off and transitions.
- Loading, empty, success, error, retry, refresh and back-navigation states.
- Repeated actions, double submit, persistence after reload.
- Light/dark mode, narrow screens, keyboard and screen-reader access, when UI changed.

## API and integration

- Auth, method, headers, status codes, response contract.
- Required, optional and null fields; types; pagination and filtering.
- Compatibility with existing callers and older clients.
- Timeouts, retries, idempotency, concurrency, rate limits, partial failure.
- A dependency that is down, slow or returns garbage.

## Data and lifecycle

- Migrations on existing records, backfill, rollback, backward compatibility.
- Create, update, delete, archive, restore, copy, merge, move, as relevant.
- Duplicate events, stale references, missing related records, ownership changes.
- Dates, time zones, DST, expiry, locale, rounding and currency, when relevant.

## Regression order

1. The behaviour that changed.
2. Callers and dependents of changed functions, modules and contracts.
3. Shared code and nearby high-value flows.
4. Past bugs in the same area (`git log` on the files).
5. Permissions, data integrity, lifecycle and failure recovery.
6. Existing automated tests guarding the same contract: do they still assert the right thing?

## Test case fields

ID · priority · area · preconditions and data · steps or request · expected result · source of the
expected result (criteria, spec, code, or "assumption") · basis (observed or inferred).

Prefer one sharp scenario over five overlapping ones. If an automated test would be cheap and durable,
say where it belongs and what it should assert.
