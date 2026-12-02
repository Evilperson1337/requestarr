# 02 App shell: rails, settings navigation, account menu (WS A)

Status: needs-review
Covers: shell for all 32 areas. Preserves approved primary nav and permissions.

## What to build
- Primary rail (208px desktop) and secondary rail (208px) for Settings, Logs and Account. Mobile reflows to a top bar with a sheet.
- Settings navigation groups as in `reference/settings-v4/`.
- Account menu component (shared by the rail and mobile header).
- Route-level loading boundaries. The route bar is announced by screen readers.

## Acceptance criteria
- [ ] Nav items and their visibility match `web/src/navigation.ts` and `docs/UI_UX.md` for viewer, requester, admin and superuser. Existing `nav.ts` and `smoke.spec.ts` assertions pass.
- [x] No document-level horizontal overflow at 1440x900, 1000x800, 390x844 and a short landscape viewport (`web/tests/shell.spec.ts`, signed-in requester on Library). The primary rail track is 208px (same file). The Settings secondary rail is not done.
- [ ] Not done: there is no skip link. Escape and focus return on the account menu are tested.
- [x] The account name opens a menu holding Sign out; Escape closes it and returns focus to the name (`shell.spec.ts`).
- [ ] Not done: no screenshot comparison against `reference/settings-v4` or `reference/library-v6`.
- [ ] Gates as in ticket 01 (pending the full run noted in Comments).

## Comments

- 2026-11-30: Rail track set to the approved 208px token (`--ra-sidebar-width`). The rail has a 12px inset inside that track, so the visible rail is 196px.
- Not done: the secondary rail, the account menu, the route-level loading boundaries and the skip link. These need a separate slice.

- 2026-11-30: Rail width set to the approved 208px token (`--ra-sidebar-width`). The 12px inset on the rail sits inside that track, so the page content width is 196px at desktop. Overflow test added across the four viewports.
- Not done: the secondary rail, the account menu, the route-level loading boundaries and skip link. These need a separate slice.
- 2026-11-30: Account menu and Settings secondary rail built. Screenshots at 1440px checked by eye: the rail is a column, and the menu opens above the account name. Full web suite: 406 passed.
- Not done: a Logs secondary rail (Logs has no sections yet), the General / Requests / Notifications groups from UI_UX.md, and the skip link.
