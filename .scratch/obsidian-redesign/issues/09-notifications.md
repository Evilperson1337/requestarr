# 09 Notifications (WS C: notifications-v3)

Status: ready-for-agent
Needs contract extension: structured filters and mark-all-read (see `traceability.md`, row 15). Existing read, count and destination behaviour is preserved.

## What to build
- Chronological list, All and Unread filters, typed category and artwork.
- Mark all as read.
- Links are truthful: each notification opens the destination it names, or none.

## Acceptance criteria
- [ ] OpenAPI extension for filter query and read-all, plus Go handler tests (auth required; only the caller's notifications are affected).
- [ ] Read-all is idempotent (second call is a no-op with the same count).
- [ ] Playwright: `notifications-unread.spec.ts` passes; filter and read-all cases added.
- [ ] Gates as in ticket 01, plus `make test-integration` if a migration is added.

## Comments
