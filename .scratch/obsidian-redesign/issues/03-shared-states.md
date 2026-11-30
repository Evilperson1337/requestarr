# 03 Shared states and feedback (WS A, F: states-v3)

Status: ready-for-agent
Covers: states-v3 and every screen's pending/error/empty states.

## What to build
A single set of components (in `web/src/components/states/`) for: initial connection failure, expired session, 403, 404, partial data, stale data, rate limit with server `Retry-After`, skeleton loading, empty, and uncertain mutation.

## Rules
- Cached data is shown only when the server authorized it. Permission loss clears sensitive data before the state renders.
- Uncertain mutation: after a failed or timed-out write, the UI reloads authoritative state and offers resubmission only after reconciliation. Never shows success.
- Rate limit shows the server's retry time and does not hammer the API.

## Acceptance criteria
- [ ] Each state has a Go or API-level test for the status code it depends on, and a Playwright test for the visible text and focus.
- [ ] Rate-limit test uses the `Retry-After` header from the fake server; the countdown does not invent a time.
- [ ] Uncertain-mutation test: a fake that times out after commit results in reconciled success (no duplicate), and in a retry prompt when the server has no record.
- [ ] Status messages use `role="status"` or `role="alert"` and are tested.
- [ ] Gates as in ticket 01.

## Comments
