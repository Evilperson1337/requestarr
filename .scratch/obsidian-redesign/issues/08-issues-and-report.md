# 08 Issues ledger and report form (WS C: issues-v3, report-v3)

Status: needs-review

## What to build
- Issues ledger and details: source, type, affected selection, history, reporters, status notes, comments, permissions. Current issue model limits apply (`internal/issues`).
- Single adaptive report page. "Other" requires a description of at most 2000 characters. A duplicate report joins the existing issue when the server says so. Source-specific fields. Affected IDs are preserved.

## Acceptance criteria
- [ ] Go: description > 2000 chars is refused with 400 and a field error; "Other" without description is refused.
  - Refused, as tested: a description over 2,000 characters and an Other report without words both fail `ValidateIssue` (`internal/domain/issue_test.go`, boundary at exactly 2,000 accepted and 2,001 refused). The HTTP layer answers 422 `invalid_issue`, which `api/openapi.yaml` documents.
  - Conflict, not resolved: this ticket says 400 with a field error. The contract says 422 with a generic message, and AGENTS.md says the contract wins. Changing it would break clients, so the status code is left as documented until you decide.
- [x] Playwright: a report the server joins shows "Added to the existing report." (`library-issues.spec.ts`, joined response).
- [x] Viewer can report but cannot change status: `TestIssueListFiltersAndTransitionsRespectRoles` (Go) and the reporter test in `library-issues.spec.ts`.
- [x] Gates: `make test`, `make vet`, `make web-check` (see Comments).

## Comments
- 2026-11-30: Survey. Most behaviour was built and tested already. Added the description boundary tests. Not verified: the ledger and detail features listed under "What to build" (history, status notes, permissions) beyond the existing tests, and the 400 field-error criterion, which conflicts with the contract.
