# Obsidian redesign: implementation spec (reconciled)

Status: in progress. Decision: D045 (`docs/DECISIONS.md`). Source handoff: `references/Requestarr-Obsidian/` (read `AGENT-PROMPT.md`, `IMPLEMENTATION.md`, `QA.md`). Traceability: `traceability.md`. Tickets: `issues/`.

## Authority

1. `references/Requestarr-Obsidian/reference/<area>/index.html` plus its screenshots: approved visual and interaction authority. Not shipped as code.
2. `references/Requestarr-Obsidian/design/tokens.css`: approved token foundation.
3. `references/Requestarr-Obsidian/normalized/`: palette previews only. Not authority.
4. `references/Requestarr-Obsidian/components.html`, `index.html`: review aids. Not shipped.
5. Repo contracts: `AGENTS.md`, `docs/DECISIONS.md` (D001+), `docs/UI_UX.md`, `api/openapi.yaml`, `internal/domain/role.go`. These win over handoff fixtures.

## Reconciliation against the repository (2026-11-30)

- The handoff's `docs/source-baseline/` copies of AGENTS.md, DECISIONS.md, UI_UX.md, openapi.yaml, role.go and App.tsx are byte-identical to the repository. No contract drift.
- Material conflict resolved: the production UI uses the SignalLuxe theme (D044, `web/src/styles.css`), which the handoff supersedes. Recorded in D045 and AGENTS.md / UI_UX.md. No other decision is reversed.
- Baseline before changes: `make test`, `make vet`, `make web-check` and `make web-test` (383 Playwright tests) all pass.
- The production web app is React 19 with one `styles.css` (about 2,970 lines, class names checked by `scripts/check-classnames.mjs`). Components live in `web/src/components`, pages in `web/src/pages`. There is no account page and no shared state/skeleton primitives yet, so those are new.
- The handoff's 32 approved areas correspond to the 32 `reference/` folders. Several target screens have no production equivalent (account-v3, states-v3, approvals grants, library preferences, enriched matches). These need contract extensions.

## Process rules

- Vertical slices. Each ticket delivers production React components, real API calls, and tests (unit or Go handler, plus Playwright and axe where it has UI). Deterministic provider fakes only.
- New contract fields go in `api/openapi.yaml` first, then in Go, then in an append-only migration if they store state (`db/migrations/`). Never edit an applied migration.
- Authorization tests for every new endpoint: unauthorized, viewer, requester, admin, superuser, as the route level requires.
- Never fake success, progress, approvals, links, metadata, or artwork. Absent evidence renders as absent.
- Required gates per ticket: `make fmt`, `make test`, `make vet`, `make web-check`, `make web-test`. Store or migration changes also need `make test-integration`.
- Commits: Conventional Commits. Ticket status: `ready-for-agent` → `done` or `needs-review` (see `docs/agents/issue-tracker.md`).
- Reviews: independent review of each ticket against the reference screenshot and the contract. Recorded in the ticket's Comments section.

## Open decisions (resolve from spec unless noted)

- Background art: no clean licensed asset is bundled yet. Ticket 01 uses a locally generated gradient placeholder and records provenance. The user is asked before shipping any artwork that is not clean or licensed.
- Ticket 12 (approval grants) changes who can approve. It needs a new decision entry, which will be written before that ticket starts.
