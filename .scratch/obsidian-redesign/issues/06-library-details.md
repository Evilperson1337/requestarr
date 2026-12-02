# 06 Library details and availability evidence (WS B: library-details-v3)

Status: needs-review

## What to build
- Details dialog per media type with source-specific metadata and access links. Exact copy for each issue state.
- Per-copy actions. Technical detail is collapsed by default.
- Distinguish unknown metadata from partial coverage.
- Multi-source grouping is an enhancement: group only on stable identity evidence. Editions and platforms are never merged.

## Rules
- Access link shown only when the library source provides a URL. When absent, no simulated access.
- Issue reporting from details only for supported domain categories. No audiobook issue reporting without an API category (handoff).
- Temporary library failure must not change availability shown here (invariant).

## Acceptance criteria
- [x] Playwright per media type (`web/tests/library-details.spec.ts`): movie, TV, game, audiobook and album each check their coverage state and their link behaviour; the report check is the album and audiobook cases. Song is not checked: the Library does not list songs (`/library/items` excludes them), so no song details dialog exists to test.
- [x] Unknown metadata and partial coverage render different text and carry different `data-coverage` values (tested for game and TV).
- [ ] Not done: there is no grouping function. The Library lists one entry per source (`DISTINCT ON source, title, year`), and cross-source grouping is an enhancement this slice did not build.
- [x] Gates: `make web-check` and `make web-test` (see Comments).

## Comments
- 2026-11-30: Built the details states. `metadataCoverage` in `LibraryItemDialog.tsx` counts only the details each media type can give: none is unknown, some is partial, all is complete. The dialog says which, and says when the library gives no link, instead of showing an empty field. No link is simulated.
- Not done: multi-source grouping (see the criterion above); a decision for the owner is open (open item 24). The availability invariant (a failed or partial sync keeps prior availability) is covered by `TestFailedOrPartialSourceSyncNeverRemovesAnything` and `TestAvailabilityOutlivesASourceThatDropsTheItem`.
