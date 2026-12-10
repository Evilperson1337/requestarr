# Approved screens against the app, 2026-12-08

Compared from desktop captures with fixture data and blank covers. Phone layouts were not compared screen by screen.
Pair sheets are in `pairs/`. Pass means the same structure and controls, with small differences noted.

## Pass (25 with the table below, plus 1 replaced; matches-v4 is described further down)

| Screen | Remaining difference |
|---|---|
| movie-v4 | Note is a footer button, not a body disclosure |
| search-v2 | Results sit inside the search card |
| library-v6 | Side arrows (D-7); no sort control on All Media |
| requests-v4 | Taller rows; pages instead of "load more" |
| request-detail-v3 | Header background is an inset band |
| on-behalf-v3 | None seen |
| notifications-v3 | None seen |
| account-v3 | Looser spacing; `/account` page has no approved screen |
| delivery-v3 | Minor |
| credentials-v3 | None seen |
| activity-v3 | None seen |
| logs-v3 | None seen |
| signin-v3 | Per D-4 |
| report-v3 | Three-step flow per D-3 |
| library-details-v3 | Replaced by the owner's per-type direction |

## Also passing after the 2026-12-09 round

| Screen | Change |
|---|---|
| album-v6 | Track list, search links and footer summary match (fixed 2026-12-09) |
| issues-v3 | Manage Issue now on the right (fixed 2026-12-09) |
| get-started-v3 | Status marks added (fixed 2026-12-09) |
| settings-v4 | Library cards name their media (fixed 2026-12-09) |
| editor-v3 | Save and Apply in the footer; Show on credentials (fixed 2026-12-09) |
| auth-v3 | Toggles; settings in one card, always open (fixed 2026-12-09) |
| users-v3 | Badges stay on one line (fixed 2026-12-09) |
| approvals-v4 | Icons, plural names, switches on the right (fixed 2026-12-09) |
| password-v1 | Eyebrow, Show buttons, session notice (fixed 2026-12-09) |
| states-v3 | Icon tile; flat inside other cards (fixed 2026-12-09) |

## Partial (6)

| Screen | What differs | Kind |
|---|---|---|
| v5 Home | Heading, cards and shelf titles match. "Recently Available" is an extra shelf | Layout |
| tv-v2 | Picker now above the synopsis. No per-season library status; no trailer or IMDb links | Data |
| game-v5 | Platform heading and help now match. No platform icons, per-platform library status, publisher or extra links | Data and icons |
| song-v4 | Search links now match. "Appears On" is rows without covers or years | Data |
| audiobook-v3 | No publisher, release date, identifiers or rating | Data not available |
| metadata-v3 | Kinds and TMDB spelling fixed. Cards still edit inline with a Save button per field, not a Set Up dialog | Layout |

## Fail (0)

matches-v4 failed in the first pass and was rebuilt the same day: record cards, identity comparison above the synopsis, action bar clear of the phone tab bar.
It now passes with these differences: the queue sits inside Settings rather than its own sidebar; only stored fields are compared (no runtime or director).
