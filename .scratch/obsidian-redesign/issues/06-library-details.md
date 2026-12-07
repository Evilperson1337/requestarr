# 06 Library details and availability evidence (WS B: library-details-v3)

Status: done

## What to build
- Details dialog per media type with source-specific metadata and access links. Exact copy for each issue state.
- Per-copy actions. Technical detail is collapsed by default.
- Distinguish unknown metadata from partial coverage.
- Multi-source grouping follows D050: prefer shared catalog/provider identity; fall back to exact normalized media type, title and year when copies have no common identity. Conflicting IDs from the same namespace remain separate.

## Rules
- Access link shown only when the library source provides a URL. When absent, no simulated access.
- Issue reporting from details only for supported domain categories. No audiobook issue reporting without an API category (handoff).
- Temporary library failure must not change availability shown here (invariant).

## Acceptance criteria
- [x] Playwright per media type (`web/tests/library-details.spec.ts`): movie, TV, game, audiobook and album each check their coverage state and their link behaviour; the report check is the album and audiobook cases. Song is not checked: the Library does not list songs (`/library/items` excludes them), so no song details dialog exists to test.
- [x] Unknown metadata and partial coverage render different text and carry different `data-coverage` values (tested for game and TV).
- [x] Gates: `make web-check` and `make web-test` (see Comments).

## Comments
- 2026-11-30: Built the details states. `metadataCoverage` in `LibraryItemDialog.tsx` counts only the details each media type can give: none is unknown, some is partial, all is complete. The dialog says which, and says when the library gives no link, instead of showing an empty field. No link is simulated.
- Multi-source grouping (open item 24) is implemented under D050. Each grouped title retains per-Source links and Issue actions; Issue records remain attached to their original inventory item under D030. The availability invariant (a failed or partial sync keeps prior availability) is covered by `TestFailedOrPartialSourceSyncNeverRemovesAnything` and `TestAvailabilityOutlivesASourceThatDropsTheItem`.

## Deferred
- No remaining deferrals for this ticket.
