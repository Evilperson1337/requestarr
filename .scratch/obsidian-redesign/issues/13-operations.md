# 13 Operations: activity, match investigation, logs (WS E: activity-v3, matches-v4, logs-v3)

Status: ready-for-agent
Needs contract extension: enriched match evidence and affected-request preview (`traceability.md`, row 26).

## What to build
- Activity: sync sources, status and history; finish time for the last success; indeterminate running state; scheduled and manual triggers. No fake percentages. Polling with retry. Development diagnostics only when the capability allows.
- Match investigation: independent catalog and candidate library records, exact links, real artwork when present, provenance, media-specific comparison fields. Distinguish missing evidence from conflict. Filter by differences. Strong ID conflicts require explicit investigation. Shows affected requests. No numeric confidence.
- Accept and dismiss keep their existing semantics. Review later is non-mutating.
- Logs: dense table, severity and text filter, structured details, five-second incremental polling, incoming entries are buffered while a row is inspected, bounded in-memory retention, restart handling.
- Diagnostics tokens: superuser only. One-time disclosure. Expiry 7, 30 or 90 days. Maximum five active. Server-side revocation. Never a real token in screenshots or logs.

## Acceptance criteria
- [ ] Playwright: `server-logs`, `development-logs`, `diagnostics-tokens`, `status` pass. New: buffered entries while inspecting; token shown once; sixth active token refused.
- [ ] Go: match preview endpoint compares independently; conflict and missing are distinct; affected-request preview is authorized.
- [ ] Source failure never generates removals (existing invariant; regression test kept).
- [ ] Gates as in ticket 01.

## Comments
