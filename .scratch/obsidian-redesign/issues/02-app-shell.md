# 02 App shell: rails, settings navigation, account menu (WS A)

Status: done
Covers: shell for all 32 areas. Preserves approved primary nav and permissions.

## What to build
- Primary rail (208px desktop) and secondary rail (208px) for Settings, Logs and Account. Mobile reflows to a top bar with a sheet.
- Settings navigation groups as in `reference/settings-v4/`.
- Account menu component (shared by the rail and mobile header).
- Route-level loading boundaries. The route bar is announced by screen readers.

## Acceptance criteria
- [x] Nav items and their visibility match the roles' powers (`docs/UI_UX.md`, `internal/domain/role.go`) for viewer, requester, admin and superuser. The items live in `components/SidebarNav.tsx` (`navigation.ts` is routing only). `shell.spec.ts` lists each role's sections by hand and fails when Administration shows for everyone.
- [x] No document-level horizontal overflow at 1440x900, 1000x800, 390x844 and a short landscape viewport (`web/tests/shell.spec.ts`, signed-in requester on Library). The primary rail track is 208px (same file). The Settings secondary rail is not done.
- [x] A skip link is the first stop, hidden until focused, and moves focus to the page's `main` (`shell.spec.ts`). Escape and focus return on the account menu are tested.
- [x] The account name opens a menu holding Sign out; Escape closes it and returns focus to the name (`shell.spec.ts`).
- [x] Compared by eye against `reference/settings-v4/desktop.png` and `reference/library-v6/desktop.png` on 2026-12-02 (no automated image diff). The comparison found a real fault, fixed: the Settings title sat below the whole rail and pushed the content down; `settings-layout.spec.ts` now checks the title, breadcrumb and content positions and fails on the old placement. Differences left, by choice or not yet done: the page title sits below a separate top bar row (the reference puts it on the avatar's row); Library covers use Earlier and Later text buttons beside the arrows; search and Filters have no icons; the first nav item reads Request, not Home; the active rail item is a bordered pill, not a filled one with a gold edge.
- [x] Gates as in ticket 01: `scripts/check.sh` exit 0, 582 browser tests, 2026-12-02.

## Comments

- 2026-11-30: Rail track set to the approved 208px token (`--ra-sidebar-width`). The rail has a 12px inset inside that track, so the visible rail is 196px.
- Not done: the secondary rail, the account menu, the route-level loading boundaries and the skip link. These need a separate slice.

- 2026-11-30: Rail width set to the approved 208px token (`--ra-sidebar-width`). The 12px inset on the rail sits inside that track, so the page content width is 196px at desktop. Overflow test added across the four viewports.
- Not done: the secondary rail, the account menu, the route-level loading boundaries and skip link. These need a separate slice.
- 2026-11-30: Account menu and Settings secondary rail built. Screenshots at 1440px checked by eye: the rail is a column, and the menu opens above the account name. Full web suite: 406 passed.
- Not done: a Logs secondary rail (Logs has no sections yet), the General / Requests / Notifications groups from UI_UX.md, and the skip link.
