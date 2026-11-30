# 03 Shared states and feedback (WS A, F: states-v3)

Status: needs-review
Covers: states-v3 and every screen's pending/error/empty states.

## What to build
A single set of components (in `web/src/components/states/`) for: initial connection failure, expired session, 403, 404, partial data, stale data, rate limit with server `Retry-After`, skeleton loading, empty, and uncertain mutation.

## Rules
- Cached data is shown only when the server authorized it. Permission loss clears sensitive data before the state renders.
- Uncertain mutation: after a failed or timed-out write, the UI reloads authoritative state and offers resubmission only after reconciliation. Never shows success.
- Rate limit shows the server's retry time and does not hammer the API.

## Acceptance criteria
- [x] Session states have Playwright tests for their visible text and focus: `web/tests/states.spec.ts`. Go tests are not needed (no backend change).
- [ ] Not done for empty, skeleton, partial and stale: the components exist in `web/src/components/states/StateViews.tsx` but no real screen uses them yet.
- [x] Rate-limit test uses the `Retry-After` header from the fake server (30s), disables retry until the countdown ends, and says "wait a moment" with no header value (`states.spec.ts`).
- [x] Uncertain mutation: the approval grants save shows "couldn’t confirm the change" when the response never arrives, offers "Check the current state" and never shows success (`states.spec.ts`). Not done: the reconciled-success path (no duplicate) is not tested.
- [x] Failures use `role="alert"` and progress uses `role="status"`; the connection state passes axe.
- [x] Gates as in ticket 01.

## Comments

- 2026-11-30: Session check fixed. A failed `/auth/me` used to show the sign-in page; now only a 401 does, and any other failure shows "Requestarr can’t be reached" with Try again. `ErrorState` maps other failures to 403, 404, 429 and 5xx views.
- Not done: wiring empty, skeleton, partial and stale states into Requests, Library and Issues. Those screens still have their own loading and empty text.
