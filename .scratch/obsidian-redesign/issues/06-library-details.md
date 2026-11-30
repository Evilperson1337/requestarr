# 06 Library details and availability evidence (WS B: library-details-v3)

Status: ready-for-agent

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
- [ ] Playwright per media type: album, audiobook, game, movie, song, TV, report, each showing source links and absent-link behaviour.
- [ ] Unknown metadata and partial coverage render different text (tested).
- [ ] Editions and platforms stay separate in grouping (Go unit test on the grouping function).
- [ ] Gates as in ticket 01.

## Comments
