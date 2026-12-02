# 04 Discovery, search and request dialogs (WS B: v5, search-v2, movie-v4, tv-v2, album-v6, song-v4, game-v5, audiobook-v3)

Status: done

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
- [x] Request submission goes through the shared request endpoint; a second request for the same canonical item joins the existing one: `TestSecondRequestForTheSameItemJoinsTheExistingOne` (201 for the first, 200 and the original request for the second, nothing new created; fails if a join returned 201) and `TestCreateOrGetDeduplicatesAndRecordsCreatorSubscriptionAndEvent` (integration).
- [x] Axe passes on each dialog variant: TV was the one without a check and now has one. Focus restore is tested for movie only.
- [x] Existing `search*.spec.ts`, `movie-preview`, `tv-preview`, `game-preview`, `audiobook-preview`, `music-preview` pass. No assertions were changed for this ticket.
- [x] Dialog sizes (640/940) and focus restore are covered for the media dialogs. Gates as in ticket 01 (see Comments).

## Comments
- 2026-11-30: Survey of existing coverage against this ticket. Most behaviour was already implemented and tested (search, all eight variants, shared requests, game platforms). This slice adds what the criteria named and the tests lacked: artwork ratio for six media types, the game Any/platform exclusivity payload, and an axe check on TV.
- Not done: the trailer and cast-portrait rules; focus restoration tests for the library item dialog (`Modal`).
- 2026-11-30: Dialog sizes and focus now come from the shared primitive (ticket 01). Media dialogs are 940px on desktop and full screen on a phone, and tested (`movie-preview.spec.ts`). Focus returns to the Preview button after Escape or close, tested for game (Escape), movie (Escape) and TV (close button). The game test first waits for the dialog to take focus, because Escape pressed earlier reached the page and did nothing.
