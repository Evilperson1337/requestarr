# 15 Cross-cutting QA and release gates

Status: ready-for-agent
Runs after tickets 01–14. Each ticket also meets its own gates.

## Acceptance criteria
- [ ] All 32 traceability rows link to a merged component, an API (existing or extension) and at least one passing test. Update `traceability.md`.
- [ ] Axe run across every route and dialog at the four viewports; zero serious or critical violations.
- [ ] Keyboard: focus trap, Escape, focus restoration, and visible focus rings for every dialog.
- [ ] Reduced motion honoured (test with emulated preference).
- [ ] 200% zoom and landscape checks for the sign-in, Requests and Library pages.
- [ ] Independent review (specialist agent or human) of implementation against reference screenshots and contracts, recorded in Comments.
- [ ] Provenance recorded for every bundled artwork and logo.
- [ ] Exact reproduction commands recorded in this file.

## Comments
