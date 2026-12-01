# 13 Operations: activity, match investigation, logs (WS E: activity-v3, matches-v4, logs-v3)

Status: needs-review
Needs contract extension: enriched match evidence and affected-request preview (`traceability.md`, row 26).

## What to build
- Activity: sync sources, status and history; finish time for the last success; indeterminate running state; scheduled and manual triggers. No fake percentages. Polling with retry. Development diagnostics only when the capability allows.
- Match investigation: independent catalog and candidate library records, exact links, real artwork when present, provenance, media-specific comparison fields. Distinguish missing evidence from conflict. Filter by differences. Strong ID conflicts require explicit investigation. Shows affected requests. No numeric confidence.
- Accept and dismiss keep their existing semantics. Review later is non-mutating.
- Logs: dense table, severity and text filter, structured details, five-second incremental polling, incoming entries are buffered while a row is inspected, bounded in-memory retention, restart handling.
- Diagnostics tokens: superuser only. One-time disclosure. Expiry 7, 30 or 90 days. Maximum five active. Server-side revocation. Never a real token in screenshots or logs.

## Acceptance criteria
- [x] Playwright: `server-logs`, `development-logs`, `diagnostics-tokens`, `status` pass. New: buffered entries while inspecting (`server-logs.spec.ts`, new record held until the open record is closed). Token shown once and the sixth active token refused are already covered by `diagnostics-tokens.spec.ts`.
- [x] Match investigation built to the approved spec (`issues/13-match-evidence-spec.md`): evidence endpoint, `acknowledgeConflict` on Accept with a 409 `strong_id_conflict`, and the investigation panel (`match-investigation.spec.ts`).
- [x] Source failure never generates removals: the invariant is existing, and the library browse query keeps prior availability (see ticket 06 Comments). No new test here.
- [x] Gates: `make fmt`, `make test`, `make vet`, `make web-check`, `make test-integration`, `make web-test`.

## Comments
- 2026-11-30: Logs: a row can be inspected. Its record shows in a details panel, and records that arrive while it is open are held, with a control to show them. Closing the record shows them. Activity already shows the last success time and the running state without a percentage.
- Not done: match investigation. The current suggestion carries title, year, platform and a non-numeric confidence, but no independent catalog or library record, artwork, provenance, or media-specific comparison fields. Those need an enriched evidence endpoint and an affected-request preview, which is a contract extension. It should be decided and specified before it is built, so it is not started here.
- 2026-11-30: Built the approved match-evidence extension. Migration 000045 (conflict acknowledgement event). Store: `MatchEvidence` and `ReviewMatchSuggestionWith` (conflict check inside the locked review). Handlers: `GET /admin/match-suggestions/{id}`, optional body on accept. Web: Investigate panel per suggestion.
- Not built from the spec: media-specific comparison fields. The spec allowed them only where both sides store them, and no such fields were verified in the stored metadata, so none are compared yet.
- 2026-11-30: Matches queue quick fix. Desktop review actions are one column of equal-width buttons. Below 720px each suggestion is a card (catalog, library, reason, then actions in one row). Full web suite: 518 passed. The split queue and detail pane of matches-v4 are not built.
- 2026-11-30: Matches rebuilt as a split queue and review pane (matches-v4): a searchable, media-filtered queue beside the selected match; Review later, Not a match and Confirm match in the footer; "Title only" flagged in text. The wide settings section gives the split room. Phones stack the review under the queue. Dropped the per-row Accept and Dismiss buttons. Full web suite: 518 passed.
