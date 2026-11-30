# 05 Library shelves and per-account preferences (WS B: library-v6)

Status: ready-for-agent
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
- [ ] Go handler tests: unauthenticated 401; another user's preferences never returned (account isolation).
- [ ] Migration test in `make test-integration`.
- [ ] Playwright: reorder by keyboard and by mobile control persists across navigation and reload.
- [ ] Disabled media types never render a shelf; a newly enabled type appends.
- [ ] Session or role change clears preference data from client state (test).
- [ ] Gates as in ticket 01, plus `make test-integration`.

## Comments
