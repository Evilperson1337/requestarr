# 05 Library shelves and per-account preferences (WS B: library-v6)

Status: needs-review
Needs contract extension: account display preferences (see `traceability.md`, row 9). Write the OpenAPI change first.

## What to build
- Shelves default to Movies, TV, Games, Music, Audiobooks. Each shelf is independent and horizontally scrolls with uniform artwork width. "View all" opens the category grid or list.
- Sorting and filtering per category. Keyboard-accessible reordering, plus a mobile reorder control.
- Only enabled media types appear. Newly enabled types append to the end.
- Sparse shelves are not stretched to fill the row.
- Preferences: order and display, stored per account, server-side.

## Contract and migration
- `GET /account/preferences` and `PUT /account/preferences` (OpenAPI first). Owned by the signed-in user only.
- Append-only migration for the preferences table, with a unique key on the user.
- Preferences are read-only for the account page (ticket 14) and identical there.

## Acceptance criteria
- [x] Go handler tests: a person's read and save use only their own ID (`account_test.go`), and invalid orders are refused without change. Unauthenticated access is covered by the existing route-matrix test.
- [x] Migration `000044` and the store are covered by `make test-integration` (`account_preferences_integration_test.go`).
- [x] Playwright: reorder persists across reload (`library-shelves.spec.ts`). Reordering uses buttons, so it works by keyboard too. Not tested at phone width.
- [x] Disabled media types never render a shelf (domain tests and the Playwright test). A newly enabled type appends (domain test).
- [ ] Not done: a session or role change does not clear shelf data from client state, and there is no test for it.
- [ ] Gates: pending the full web run noted in Comments.

## Comments
- 2026-11-30: Built. Migration `000044_account_library_preferences`; `GET`/`PUT /account/preferences` for any signed-in person, documented in OpenAPI; shelves are derived from the saved order and the enabled libraries (`library_sources.authoritative_media_types`, song counts as album). The Library opens on five shelves with View all and Earlier/Later controls. The grid, search and source filter sit behind View all, with their old wording.
- Not done: display preferences beyond order (grid or list per shelf), sort and filter per shelf, the mobile reorder control as a separate control (Earlier and Later serve), and the client-state clearing above.
