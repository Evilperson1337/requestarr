# Release and visual audit, 2026-12-08

No product code was changed to write this. Fixes made afterwards are listed under "Fixed after the audit" below. Captures: `audit-2026-12-08/` (mocked API, made with a temporary spec that has since been deleted). Live screens could not be re-captured: `audit-2026-12-07/capture.mjs` needs the local administrator password.

## Fixed after the audit (2026-12-08)

`scripts/check.sh` then passed (633 browser tests, integration suite); `govulncheck` and `npm audit` report none. Captures: `audit-2026-12-08/after-*.png`.

- **B-1:** the grouping test sets explicit `AddedAt` values; 5 of 5 integration runs passed.
- **B-2:** `golang.org/x/text` v0.41.0.
- **B-5:** `vite` 8.4.2, `source-map-js` 1.3.0.
- **V-1:** phones scroll the cover rail with no arrows; desktop pages (`web/tests/cover-rails.spec.ts`).
- **V-3:** no repeated year; the author shows under the title.
- **V-4:** the idle search status row takes no space.

Second round, same day:

- **B-3:** `references/source/` restored. `references/mockups/` and the SignalLuxe handoff stay deleted, and the pointers name the Obsidian reference.
- **B-4:** the Obsidian folder is ignored by git; the work is committed in pieces.
- **B-6:** `docs/research/PROJECT_STATUS.md` rewritten from checked facts.
- **V-2:** arrows stay at the sides (register D-7).
- **V-5:** register D-5 and D-6, enforced by `web/scripts/check-labels.mjs`.
- **V-6:** the "not supported" note sits in the copy row.
- **V-7:** one line with an ellipsis (register D-8).

## Release blockers

| ID | Finding | Evidence | Fix |
|---|---|---|---|
| B-1 | The release gate fails at random. `TestBrowseLibraryGroupsCopiesAndKeepsIssuesSourceSpecificIntegration` failed 2 of 4 runs | `scripts/check.sh` run, then `make test-integration` x3 (pass, pass, fail) | A test bug, not a product bug. Both copies of the `tmdb 9001` group have the same added time, so the display title falls to a random UUID tie-break (`library_browse.go:254`). The test's first loop (`library_browse_integration_test.go:57`) assumes Plex's "Old Catalog Title" wins. Give the Jellyfin copy a later `AddedAt` and assert "Current Catalog Title" |
| B-2 | Reachable Go vulnerabilities in `golang.org/x/text@v0.38.0`: GO-2026-6629 (panic) and GO-2026-5970 (infinite loop) | `govulncheck ./...`, traces via `stdlib.OpenDBFromPool` in `migrate.go:25` | `go get golang.org/x/text@v0.41.0`, `go mod tidy`, rerun the gate |
| B-3 | The working tree deletes `references/source/` (manifest, README, SNAPSHOT), `references/mockups/` and `references/requestarr-signalluxe-handoff/` | `git status` | Documented steps still point at them: `CLAUDE.md:56,64,68`, `docs/ARCHITECTURE.md:119`, `docs/UI_UX.md:3`, `docs/ACCESSIBILITY_AUDIT.md:29,41`, `docs/DECISIONS.md:429`. `scripts/fetch-references.sh` writes under `references/source/`. Restore the manifest, or update the pointers in the same commit as the deletion |
| B-4 | 58 MB `references/Requestarr-Obsidian/` is untracked, and 64 modified files are uncommitted | `git status` | Decide whether to commit the reference or ignore it; commit the work in reviewable pieces before tagging |
| B-5 | npm reports two high advisories: `vite` and `source-map-js`. Both have fixes, and both are reported even with `--omit=dev` | `npm audit --omit=dev` | `npm audit fix`, then rebuild and rerun the browser suite. Check whether `vite` belongs in `devDependencies` |
| B-6 | The status source is stale. `docs/research/PROJECT_STATUS.md` was last edited 2026-11-05. Its gap list says there is no log viewer (`ServerLogs.tsx` exists) and that release has not run (tags reach `v0.1.0-rc.12`) | `git log` on the file | Rewrite the gap list. `CLAUDE.md` names this file as the status source |

## Release-relevant, not blocking

- No `Content-Security-Policy` header. `securityHeaders` in `internal/httpapi/router.go:710` sets nosniff, frame and referrer headers only. A CSP has to allow the external artwork hosts.
- Still true from the gap list: no recorded security review, no screen-reader pass, and frontend mocks not checked against `api/openapi.yaml`.
- Live services: you have now used real Plex, Jellyfin, RomM, Audiobookshelf and IGDB, but no acceptance run is recorded.
- Checked and fine: Go formatting, `go vet`, `go test`, `goreleaser check` and `check-release-config.sh`. Session cookies are HttpOnly with Secure and SameSite. The one SQL built with `Sprintf` (`issues.go:151`) only fills in placeholder numbers and a fixed role list.

## Visual cohesion with the Obsidian reference

| ID | Sev | Screen | Finding | Reference |
|---|---|---|---|---|
| V-1 | H | Home and Library, phone | Introduced on 2026-12-08 by the shelf-paging change. On a 390px phone a page shows two oversized covers, with the arrows half off the screen edges. The reference uses a sideways-scrolling row with a third cover peeking in and no arrows | `library-v6/mobile.png`, `v5/mobile.png`; `audit-2026-12-08/library-phone.png` |
| V-2 | M | Home and Library, desktop | Both references put small ‹ › arrows in the shelf header, top right. Both tabs now put them on the sides of the row. Decision: header (reference) or sides (current) | `v5/desktop.png`, `library-v6/desktop.png` |
| V-3 | M | Library item dialog (audiobook, album, game) | The year shows twice: "Audiobook · 2010" in the eyebrow and "(2010)" after the title. The audiobook view also omits the author, although `details.authors` now carries it | `audiobook-v3/desktop.png`; `audit-2026-12-08/library-audiobook-dialog-desktop.png` |
| V-4 | M | Home | The search card has an empty band between the field and its divider line | `audit-2026-12-08/home-desktop.png` |
| V-5 | M | All | Title Case capitalises minor words ("Search Or Paste A Link…", "New Movies And Shows In Your Libraries", "Open The Full Queue"), but "of" is lowercase by decision D-2. Placeholders are Title Case on Home and sentence case on Library ("Search your library…"). A rule for minor words and for placeholders is needed | D-1, D-2 |
| V-6 | L | Library item dialog (audiobook) | "Issue reporting is not supported for this media type." stands alone between two rules, and the copy row leaves an empty action area, so the dialog reads as having gaps | `audit-2026-12-08/library-audiobook-dialog-desktop.png` |
| V-7 | L | Rails | Long titles wrap onto two lines, which makes rows uneven. `library-v6` truncates with an ellipsis; `v5` Home wraps. Pick one | both references |

Register (`corrections-register-2026-12-07.md`): L-1 is done in code ("Report An Issue", "Open In {source}"), so the register is stale there. Still open for the owner: S-2, S-15 and S-36 (all need a decision or confirmation). R-4 and N-3 need checking with real artwork.

Not re-captured in this pass: Settings, Requests, Issues, Notifications, Account, Get Started and Logs. Their last live capture is `audit-2026-12-07/`; changes since then are covered by the browser suite only. To finish this pass, run `node .scratch/obsidian-redesign/audit-2026-12-07/capture.mjs` with the administrator password on stdin.
