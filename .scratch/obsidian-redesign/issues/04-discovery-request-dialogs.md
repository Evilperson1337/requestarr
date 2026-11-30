# 04 Discovery, search and request dialogs (WS B: v5, search-v2, movie-v4, tv-v2, album-v6, song-v4, game-v5, audiobook-v3)

Status: needs-review

## What to build
- Home (v5) with the URL resolver field, supported-provider hints, recent shared requests, recently available items, and admin-only Needs Review. No trending or recommendation shelves (D032, AGENTS.md).
- Search (search-v2): automatic movie, TV and game search; explicit album, song and audiobook search; ASIN and direct URL for audiobooks (D031). Provider errors are inline. Absent status is not shown as unavailable.
- Media dialog variants (640px compact, 940px media): movie-v4, tv-v2, album-v6, song-v4, game-v5, audiobook-v3. Each variant has its own metadata profile and artwork ratio.

## Rules
- Movie and TV trailer link only when the provider supplies a URL. Cast portraits only when sourced.
- Album: whole release versus specific tracks. Song: associated releases and shared subscription.
- Games: IGDB platforms are dynamic. `Any` is mutually exclusive with explicit selections (`ValidatePlatformSelection`). The all-selected visual state must not send a contradictory payload. OR fulfillment. No official website link.
- Audiobook: square cover, author, narrator, duration, language, edition, Audible link. No sample playback.
- Verified external links only. No generic homepage substitute.

## Acceptance criteria
- [x] Artwork ratio is tested for movie, TV, game (2:3), album, song and audiobook (1:1) by measuring the rendered cover (`artwork.ts`, one test per preview spec). Not covered: the metadata profile of each variant beyond the existing per-spec facts tests.
- [x] Game: choosing Any clears explicit platforms, choosing a platform clears Any, and the payload is `{any:true, platformKeys:[]}` (`game-preview.spec.ts`). The server-side `ValidatePlatformSelection` rule was already covered by Go tests.
- [ ] Request submission goes through the shared request endpoint; a second request for the same canonical item joins the existing one.
- [x] Axe passes on each dialog variant: TV was the one without a check and now has one. Focus restore is tested for movie only.
- [x] Existing `search*.spec.ts`, `movie-preview`, `tv-preview`, `game-preview`, `audiobook-preview`, `music-preview` pass. No assertions were changed for this ticket.
- [ ] Gates as in ticket 01 (pending the full run noted in Comments).

## Comments
- 2026-11-30: Survey of existing coverage against this ticket. Most behaviour was already implemented and tested (search, all eight variants, shared requests, game platforms). This slice adds what the criteria named and the tests lacked: artwork ratio for six media types, the game Any/platform exclusivity payload, and an axe check on TV.
- Not done: the layout changes the handoff asks for (640px compact and 940px media dialog sizes, full screen on small screens), the trailer and cast-portrait rules, and focus restoration on the other dialog variants. Those need the dialog primitive from ticket 01, which is not built yet.
