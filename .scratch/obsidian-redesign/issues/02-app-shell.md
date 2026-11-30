# 02 App shell: rails, settings navigation, account menu (WS A)

Status: ready-for-agent
Covers: shell for all 32 areas. Preserves approved primary nav and permissions.

## What to build
- Primary rail (208px desktop) and secondary rail (208px) for Settings, Logs and Account. Mobile reflows to a top bar with a sheet.
- Settings navigation groups as in `reference/settings-v4/`.
- Account menu component (shared by the rail and mobile header).
- Route-level loading boundaries. The route bar is announced by screen readers.

## Acceptance criteria
- [ ] Nav items and their visibility match `web/src/navigation.ts` and `docs/UI_UX.md` for viewer, requester, admin and superuser. Existing `nav.ts` and `smoke.spec.ts` assertions pass.
- [ ] No document-level horizontal overflow at 1440x900, 1000x800, 390x844 and a short landscape viewport. Tables scroll inside their own container.
- [ ] Keyboard: skip link, rail and menu operable without a mouse; menu closes on Escape and returns focus.
- [ ] Playwright responsive screenshot check committed for each viewport. Visual comparison against `reference/settings-v4` and `reference/library-v6` done and noted in Comments.
- [ ] Gates as in ticket 01.

## Comments
