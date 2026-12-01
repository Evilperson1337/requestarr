# 08 Issues ledger and report form (WS C: issues-v3, report-v3)

Status: needs-review

## What to build
- Issues ledger and details: source, type, affected selection, history, reporters, status notes, comments, permissions. Current issue model limits apply (`internal/issues`).
- Single adaptive report page. "Other" requires a description of at most 2000 characters. A duplicate report joins the existing issue when the server says so. Source-specific fields. Affected IDs are preserved.

## Acceptance criteria
- [x] Go: description > 2000 chars and "Other" without description are refused with 422 `invalid_issue`, as `api/openapi.yaml` documents.
  - Refused, as tested: a description over 2,000 characters and an Other report without words both fail `ValidateIssue` (`internal/domain/issue_test.go`, boundary at exactly 2,000 accepted and 2,001 refused). The HTTP layer answers 422 `invalid_issue`, which `api/openapi.yaml` documents.
  - Decision: keep 422 `invalid_issue`. The contract is the source of truth (AGENTS.md), and changing the status code would break clients. The original "400 with a field error" wording is withdrawn.
- [x] Playwright: a report the server joins shows "Added to the existing report." (`library-issues.spec.ts`, joined response).
- [x] Viewer can report but cannot change status: `TestIssueListFiltersAndTransitionsRespectRoles` (Go) and the reporter test in `library-issues.spec.ts`.
- [x] Gates: `make test`, `make vet`, `make web-check` (see Comments).

## Comments
- 2026-11-30: Survey. Most behaviour was built and tested already. Added the description boundary tests. Not verified: the ledger and detail features listed under "What to build" (history, status notes, permissions) beyond the existing tests, and the 400 field-error criterion, which conflicts with the contract.
- 2026-11-30: Criterion updated to the contract (422 `invalid_issue`) by decision, not by a code change.
- 2026-11-30: Issues list is a ledger table (issues-v3): media with the title as the row link, reported problem, source, reported date and status. Phone width stacks each row. The title link covers its row, so the whole row is clickable. Playwright: library-issues assertion now reads the row. Full web suite: 518 passed.
