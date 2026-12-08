# Approved screens against the app, 2026-12-08

Compared from desktop captures with fixture data and blank covers. Phone layouts were not compared screen by screen.
Pair sheets are in `pairs/`. Pass means the same structure and controls, with small differences noted.

## Pass (15, plus 1 replaced; matches-v4 is described below)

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

## Partial (16)

| Screen | What differs | Kind |
|---|---|---|
| v5 Home | Heading and recent-request cards now match. "Recently Available" is an extra shelf; shelf titles say "New ... in Your Libraries" | Layout |
| tv-v2 | Picker now above the synopsis. No per-season library status; no trailer or IMDb links | Data |
| game-v5 | Platform heading and help now match. No platform icons, per-platform library status, publisher or extra links | Data and icons |
| album-v6 | Track list now shows for the whole album. One source link, not four; no footer selection summary | Layout |
| song-v4 | "Appears On" is now rows, without covers or years | Data |
| audiobook-v3 | No publisher, release date, identifiers or rating | Data not available |
| issues-v3 | "Manage Issue" is on the left, not the right | Layout |
| get-started-v3 | No status circles or check icons; different description layout | Layout |
| settings-v4 | Cards lack the media-types subtitle | Layout |
| editor-v3 | No Show toggle; Save and Apply in the body, Cancel alone in the footer | Layout |
| metadata-v3 | Per-field save buttons; "TMDb" spelling. Provider card page not re-compared | Layout |
| auth-v3 | Checkbox instead of toggle; nested boxes; "Hide Settings" | Layout |
| users-v3 | "Local Administrator" pill wraps | Layout |
| approvals-v4 | Toggles on the left; no category icons; singular names | Layout |
| password-v1 | Centred; no eyebrow; no Show toggles | Layout |
| states-v3 | Card inside a card; no icon | Layout |

## Fail (0)

matches-v4 failed in the first pass and was rebuilt the same day: record cards, identity comparison above the synopsis, action bar clear of the phone tab bar.
It now passes with these differences: the queue sits inside Settings rather than its own sidebar; only stored fields are compared (no runtime or director).
