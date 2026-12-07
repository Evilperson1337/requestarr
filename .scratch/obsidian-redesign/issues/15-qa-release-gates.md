# 15 Cross-cutting QA and release gates

Status: needs-review
Runs after tickets 01–14. Each ticket also meets its own gates.

## Acceptance criteria
- [x] Traceability: `traceability.md` now has a status table for all 32 areas, with each area's ticket status and open items. Only area 23 (approval grants) is `done`; the rest are `needs-review` with their gaps named.
- [x] Axe run across 12 main routes at the four viewports (`web/tests/qa-sweep.spec.ts`, WCAG 2 A and AA): zero serious or critical violations. Dialogs are covered by their own specs (axe on the media, library, match and user dialogs). The sweep found real overflow at 1000px on Logs and Users; both are fixed.
- [x] Focus trap, Escape and focus restoration are tested for the media, game, TV, library, match, account and user change dialogs (`account-dialog.spec.ts`, `people-local-admin.spec.ts`).
- [x] Reduced motion: the skeleton animation is off when reduced motion is requested (`qa-sweep.spec.ts`).
- [x] 200% zoom: at 640px CSS width, six main routes and the sign-in screen reflow with no horizontal scrolling (`zoom.spec.ts`). Landscape (844x390) is in the sweep.
- [x] Side-by-side review against the references is recorded in `.scratch/obsidian-redesign/reference-review.md`: one row per screen, with each remaining difference and whether it stays.
- [ ] Independent review: a separate agent reviewed the redesign and its findings are recorded in `open-items.md`. Real artwork, a screen-reader pass and the full keyboard path through every dialog's inner controls remain unchecked.
- [x] Provenance: `web/src/assets/PROVENANCE.md` records the bundled assets and the owner's confirmation of rights to ship the sign-in artwork.
- [x] Reproduction commands (below).

## Comments
- 2026-11-30: Ran the sweep. First run: 3 failures (two routes overflowed at 1000px, and the reduced-motion check had no skeleton on screen, so it passed vacuously). Fixed: the Settings rail now starts at 1100px, so a laptop keeps the content wide enough; wrapping controls and fields shrink to their cells; the reduced-motion test holds the skeleton on screen. Full web suite: 509 passed.
- Reproduce: `make web-check`; `make web-test`; `npx playwright test tests/qa-sweep.spec.ts` (from `web/`); `make test`; `make vet`; `make test-integration` (needs Docker, or `REQUESTARR_TEST_DATABASE_URL`).
- Open before release: independent review, the 200% zoom check, focus tests for the remaining dialogs, and provenance for the sign-in background and logos.
- 2026-11-30: Closed the release gaps: zoom check (`zoom.spec.ts`), change-role focus test, and `PROVENANCE.md`. The sweep's mock moved to `superuser-mock.ts` so both specs share it. Full web suite: 517 passed.
- Still open before release: the independent review, and replacing the unverified SignalLuxe background and mark with licensed or original artwork.
- 2026-12-03: The independent review has taken place, and its findings are recorded in `open-items.md`. The remaining review coverage is listed in item 21. The owner confirmed rights to the sign-in artwork; the unused SignalLuxe assets were removed.
