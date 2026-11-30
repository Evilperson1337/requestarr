# 12 Approval grants and effective policy (WS D: approvals-v4)

Status: ready-for-agent
Needs: a new decision entry before work starts (it changes who can approve). Write it in `docs/DECISIONS.md` as D046 with the proposal below, then proceed unless the user objects.

## Proposed decision (D046, to be recorded)
- Global category switches, plus exact effective roles Admin, Superuser and Requester, plus immutable individual user IDs. A grant applies to all or selected categories.
- Additive only: a grant can allow approval for a recipient. Viewer elevation is never allowed. Direct OIDC group policy is not allowed.
- No retroactive change: existing requests keep their state when grants change.
- Existing defaults are preserved on migration. Admin and Superuser role names are configurable, not hard-coded.
- Recipient is evaluated, not the actor. Grant management requires `manageAccess` or equivalent, with an audit reason. Concurrent updates use a version check.

## Acceptance criteria
- [ ] Append-only migration; migration test in `make test-integration`; existing policy rows migrate to identical behaviour.
- [ ] Go tests: viewer cannot receive a grant; grant evaluated against recipient; revocation takes effect on the next evaluation; concurrent update returns conflict.
- [ ] Playwright: `approvals.spec.ts` passes; new cases for category, role and individual grants.
- [ ] Gates as in ticket 01, plus `make test-integration`.

## Comments
