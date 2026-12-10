# Requestarr project status

Date: 2026-12-08. Replaces the 2026-10-24 assessment, which is in git history. Scope reference: [V1_SCOPE](../V1_SCOPE.md). The V1 build was tracked as tickets 01-28 in `.scratch/v1-completion/`.

## Verdict

**Every V1 required item is implemented. A stable release still needs a recorded live acceptance run, a security review and a manual screen-reader pass.** Release candidates up to `v0.1.0-rc.12` have been published. Work done after rc.12 is not in any published image.

## 1. Checks

`scripts/check.sh` runs formatting, Go tests, `go vet`, the PostgreSQL integration tests, the web type check and the browser tests. It passed on 2026-12-08. `govulncheck ./...` and `npm audit` reported nothing on the same day.

The `Release` workflow succeeded for `v0.1.0-rc.10`, `rc.11` and `rc.12`. What it builds and signs is in [RELEASES](../RELEASES.md).

## 2. V1 scope status

| V1 required item | Status | Notes |
|---|---|---|
| Go service, React/TS UI, PostgreSQL | Done | One binary embeds the UI |
| First-run Get started checklist | Done | Computed from live state (D038) |
| OIDC for people, one local administrator (D040), Keycloak tested | Done | Scripted login against the development Keycloak |
| Viewer, requester and admin roles | Done | Role matrix tests cover every mutating route |
| TMDB, MusicBrainz, IGDB resolvers | Done | See gap 1 |
| Resolved-item dialog | Done | Keyboard operable |
| One request per canonical item | Done | Integration-tested |
| Requests page with search, filter, sort, My Requests, pagination | Done | URL-bookmarkable |
| Auto-subscribe requester, Notify Me | Done | |
| IGDB game platforms with Any and OR matching | Done | Per-platform availability (D021) |
| Request states including cancel, admin actions with audit | Done | |
| Metadata cache and local catalog | Done | Cache expiry and refresh have not been re-verified since 2026-10-24 |
| Audiobook requests by ASIN, Audiobookshelf source (D031) | Done | A book the library holds is previewed from the library record. No retry job for unresolved ASINs. Suggested matches use the title only |
| Plex, Jellyfin, Navidrome, RomM sources | Done | One shared adapter contract suite |
| Background sync into normalized inventory | Done | Persistent runner, no-overlap lease, retry, Sync now |
| Automatic reconciliation and availability notification | Done | A failed sync never creates absence |
| In-app notifications and Apprise | Done | See gap 5 |
| Settings and operational status | Done | Providers, Sources, jobs, recent errors and a server log viewer |
| Artwork shape per media type | Done | |

## 3. Open gaps

1. **No recorded live acceptance run.** The owner has used a deployment with real Plex, Jellyfin, RomM, Audiobookshelf and IGDB, but nothing records what was checked. Navidrome, Apprise, MusicBrainz and Audnexus/Audible have no record of a live run.
2. **No security review.**
3. **Content-Security-Policy is new (2026-12-09).** Scripts, connections and framing are limited to Requestarr's origin; images may also come from the four catalog image hosts. The full browser suite ran on the production build with the policy in report-only mode and reported nothing but the fake hosts in test data. Signed-in pages on a live server have not been checked under it.
4. **Accessibility is not closed** (ticket 26 is `ready-for-human`). Browser tests run axe checks and phone layouts, but nobody has done a manual screen-reader pass. See [the audit](../ACCESSIBILITY_AUDIT.md).
5. **Apprise can deliver twice** after an ambiguous upstream response.
6. **Browser test mocks can drift** from `api/openapi.yaml`. Nothing checks them against it. The Go server's responses are checked.
7. **Visual differences** from the approved screens are tracked in `.scratch/obsidian-redesign/`.

## 4. Next steps

1. Write down a live acceptance run against the real services and fix what it finds.
2. Review sign-in, outbound requests and the administrator routes for security.
3. Do the screen-reader pass.
4. Cut the next release candidate.
