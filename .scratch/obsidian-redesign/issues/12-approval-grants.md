# 12 Approval grants and effective policy (WS D: approvals-v4)

Status: done
Decision: D046 in `docs/DECISIONS.md`, accepted with the recommendations (Requester grant allowed with a warning; role choices from the server; Admin and Superuser grants allowed).

## Proposed decision (D046, to be recorded)
- Global category switches, plus exact effective roles Admin, Superuser and Requester, plus immutable individual user IDs. A grant applies to all or selected categories.
- Additive only: a grant can allow approval for a recipient. Viewer elevation is never allowed. Direct OIDC group policy is not allowed.
- No retroactive change: existing requests keep their state when grants change.
- Existing defaults are preserved on migration. Admin and Superuser role names are configurable, not hard-coded.
- Recipient is evaluated, not the actor. Grant management requires `manageAccess` or equivalent, with an audit reason. Concurrent updates use a version check.

## Acceptance criteria
- [x] Append-only migration `000043_approval_grants`; `make test-integration` passes (`TestApprovalGrantsReplaceWithRevisionAndAudit`, `TestApprovalGrantAllowsMatchesRoleOrPersonAndMediaOnly`). The migration creates no grants, so existing approval behaviour is unchanged.
- [x] Go tests: viewer cannot receive a grant (`TestApprovalGrantsSaveRejectsStaleRevisionViewersUnknownPeopleAndBadInput`, and the DB CHECK); grant evaluated against recipient (`TestOnBehalfGrantUsesTheRecipientNotTheActor`); a grant change applies to the next creation (the set is read at creation; `TestGrantApprovesRequesterRequestAndRecordsGrantReason`); a stale revision returns 409 and changes nothing (`TestApprovalGrantsSaveAdvancesTheRevisionAndRefusesAReplay`, integration test). Grant writes are superuser-only (`TestApprovalGrantsWriteIsSuperuserOnly`, role matrix row, superuser route list).
- [x] Revocation: `TestApprovalGrantAllowsMatchesRoleOrPersonAndMediaOnly` clears the grants and confirms the next evaluation no longer approves that role. Creation reads the set each time, so a revoked grant cannot approve a new Request.
- [x] Playwright: `approvals.spec.ts` passes; `approval-grants.spec.ts` (5 tests) covers the requester warning, adding and removing a person, a viewer never offered, the stale-save conflict, admin read-only, and axe.
- [x] Gates: `make fmt`, `make test`, `make vet`, `make web-check`, `make test-integration`, and `make web-test` (388 passed).

## Comments

- 2026-11-30: Implemented D046. Files: `db/migrations/000043_approval_grants.*`, `internal/domain/approval_grant.go`, `internal/store/postgres/approval_grants.go`, `internal/requests/service.go` (grant check and the `grant` reason), `internal/httpapi/settings.go` (GET for admins, PUT for superusers), `api/openapi.yaml`, `web/src/components/ApprovalGrants.tsx`.
- Not done in this ticket: the enriched Requests list does not show the grant that approved a Request. The audit event carries the reason (`grant` or `policy`) for the history view.
- Not done: Requests already created before a grant are never approved by it (by design, D046).
- 2026-11-30: Fixed in the same run: the editor crashed on partial API responses (guarded in `ApprovalGrants.tsx`), and screen-reader-only labels inside `.table-wrap` widened the page at 390px (`.table-wrap` is now `position: relative`).
