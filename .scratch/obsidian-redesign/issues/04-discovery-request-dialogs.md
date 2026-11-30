# 04 Discovery, search and request dialogs (WS B: v5, search-v2, movie-v4, tv-v2, album-v6, song-v4, game-v5, audiobook-v3)

Status: ready-for-agent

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
- [ ] Each of the 8 variants has a Playwright test for its metadata profile and artwork ratio (computed `aspect-ratio`).
- [ ] Game: selecting `Any` clears explicit platforms and the submitted payload contains no contradictory platforms. Test against `ValidatePlatformSelection`.
- [ ] Request submission goes through the shared request endpoint; a second request for the same canonical item joins the existing one.
- [ ] Axe passes on each dialog variant; focus is trapped and restored on close.
- [ ] Existing `search*.spec.ts`, `movie-preview`, `tv-preview`, `game-preview`, `audiobook-preview`, `music-preview` pass (updated where the approved layout changes, with reasons in Comments).
- [ ] Gates as in ticket 01.

## Comments
