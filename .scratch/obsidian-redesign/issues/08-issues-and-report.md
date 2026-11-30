# 08 Issues ledger and report form (WS C: issues-v3, report-v3)

Status: ready-for-agent

## What to build
- Issues ledger and details: source, type, affected selection, history, reporters, status notes, comments, permissions. Current issue model limits apply (`internal/issues`).
- Single adaptive report page. "Other" requires a description of at most 2000 characters. A duplicate report joins the existing issue when the server says so. Source-specific fields. Affected IDs are preserved.

## Acceptance criteria
- [ ] Go: description > 2000 chars is refused with 400 and a field error; "Other" without description is refused.
- [ ] Playwright: duplicate report shows the joined issue, not a new one, when the server returns the existing ID.
- [ ] Viewer can report but cannot change status (authorization test).
- [ ] Gates as in ticket 01.

## Comments
