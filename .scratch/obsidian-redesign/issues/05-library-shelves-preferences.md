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
- [x] Signing out removes the previous account's shelves and titles from the page (`library-shelves.spec.ts`). The Library page is keyed by the person and their role in `App.tsx`, so a change of either remounts it and drops its data. A role change without sign-out is not reachable from the UI, so the key is verified by reading, not by a test.
- [x] Gates: `make web-check` and `make web-test` (425 passed) on this change.

## Comments
- 2026-11-30: Built. Migration `000044_account_library_preferences`; `GET`/`PUT /account/preferences` for any signed-in person, documented in OpenAPI; shelves are derived from the saved order and the enabled libraries (`library_sources.authoritative_media_types`, song counts as album). The Library opens on five shelves with View all and Earlier/Later controls. The grid, search and source filter sit behind View all, with their old wording.
- Not done: display preferences beyond order (grid or list per shelf), sort and filter per shelf, the mobile reorder control as a separate control (Earlier and Later serve), and the client-state clearing above.
- 2026-11-30: Closed the two gaps. Signing out clears the shelves (test), the Library is keyed by person and role, and the shelf controls are 44px (the quiet button style was 34px and the phone test caught it). Full web suite: 425 passed.
- 2026-11-30: Shelves now show a count per shelf (`N items`, `N+ items` when more pages exist) and scroll arrows beside Earlier/Later; View all has the 44px target. Full web suite: 517 passed.
- 2026-11-30: Screenshot review against the reference. Fixed: library shelves were wrapping into grids, so they are now single horizontal rails at a uniform card width. Requests cards stack on phones (below 720px) as in requests-v4 mobile. Full web suite: 517 passed.
- 2026-11-30: Library pages carry an exact `total` (entries matching the type, search and source across all pages). Shelves and the grid show it. Replaces the `N+` count. Integration test covers the total across pages. Full web suite: 517 passed.
