# 15 Cross-cutting QA and release gates

Status: needs-review
Runs after tickets 01–14. Each ticket also meets its own gates.

## Acceptance criteria
- [x] Traceability: `traceability.md` now has a status table for all 32 areas, with each area's ticket status and open items. Only area 23 (approval grants) is `done`; the rest are `needs-review` with their gaps named.
- [x] Axe run across 12 main routes at the four viewports (`web/tests/qa-sweep.spec.ts`, WCAG 2 A and AA): zero serious or critical violations. Dialogs are covered by their own specs (axe on the media, library, match and user dialogs). The sweep found real overflow at 1000px on Logs and Users; both are fixed.
- [ ] Partly: focus trap, Escape and focus restoration are tested for the media, game, TV, library and match dialogs. Not verified for every dialog (the account menu and the user change dialog have no focus-return test).
- [x] Reduced motion: the skeleton animation is off when reduced motion is requested (`qa-sweep.spec.ts`).
- [ ] Partly: landscape (844x390) is in the sweep. The 200% zoom check is not done.
- [ ] Not done: no independent review. No specialist agent was run, and no side-by-side review against the reference screenshots was recorded.
- [ ] Not done: provenance for the sign-in background (still the SignalLuxe artwork; see ticket 14). Logo provenance is not recorded here.
- [x] Reproduction commands (below).

## Comments
- 2026-11-30: Ran the sweep. First run: 3 failures (two routes overflowed at 1000px, and the reduced-motion check had no skeleton on screen, so it passed vacuously). Fixed: the Settings rail now starts at 1100px, so a laptop keeps the content wide enough; wrapping controls and fields shrink to their cells; the reduced-motion test holds the skeleton on screen. Full web suite: 509 passed.
- Reproduce: `make web-check`; `make web-test`; `npx playwright test tests/qa-sweep.spec.ts` (from `web/`); `make test`; `make vet`; `make test-integration` (needs Docker, or `REQUESTARR_TEST_DATABASE_URL`).
- Open before release: independent review, the 200% zoom check, focus tests for the remaining dialogs, and provenance for the sign-in background and logos.
