# Corrections register, 2026-12-07

Built from the full sweep in `reference-audit-2026-12-07.md` and the captures in `audit-2026-12-07/` and `audit-2026-12-07/states/`. No product code was changed to write this list. Where the reference and our build differ on a decision that is already made, the decision wins.

## Decided

| ID | Decision | Source |
|---|---|---|
| D-1 | Labels use Title Case | owner, this session |
| D-2 | Summary lines keep lowercase "of" (for example "1 of 3 configured") | owner, this session |
| D-3 | Issue report keeps the three-step workflow (Problem, Affected Content, Details); the single-page reference is superseded | owner, this session; B2 "One Decision at a Time" checkpoint |
| D-4 | Sign-in keeps "Sign In with Keycloak" as the primary action when OIDC is on, with the "Administrator sign-in" disclosure | verified matches reference; no change |
| D-5 | Title Case keeps small words lowercase mid-label ("Report an Issue", "Open in Plex"); verb particles stay capitalized ("Sign In"). This supersedes the reference's "Report An Issue" and "Open In Plex" (L-1, done). `web/scripts/check-labels.mjs` enforces it | owner approved the recommendation, 2026-12-08 |
| D-6 | Placeholders use sentence case | same |
| D-7 | Cover rails keep their arrows at the sides, not in the shelf header as in `v5` and `library-v6` (audit V-2) | same |
| D-8 | Rail titles stay on one line with an ellipsis, as in `library-v6` (audit V-7) | agent's pick, 2026-12-08; reversible |

## Fixed this session (verify on the live build, then close)

| ID | Item | Where | Evidence |
|---|---|---|---|
| F-1 | Phone Home: account button overlapped the logo | `web/src/styles.css` (`.appMain.page-home .appTopBar`, max-width 899px) | `overlap.mjs` all nine routes clear; `web/tests/phone-header.spec.ts` red without the rule, green with it |
| F-2 | Summary lines used "Of" | `web/src/pages/SettingsPage.tsx` (three summary lines); `web/src/components/LibraryItemDialog.tsx` ("Kind of Problem" label) | Full browser suite 610 passed |

## Open corrections

Severity: **H** = visible structure or behaviour differs from the approved reference; **M** = layout or copy; **L** = minor polish. "Decision" means the owner needs to choose before we change it.

### Settings

| ID | Sev | Screen | Correction | Reference | Decision needed |
|---|---|---|---|---|---|
| S-1 | H | **Decided 2026-12-07: keep the shared settings frame.** The reference's card framing would change every settings page. The policy rows keep the media icons still missing (accepted; a follow-up if wanted). The count and gold toggles are in place | `reference/approvals-v4/desktop.png` | None |
| S-2 | H | **Partly done 2026-12-07.** Each role row has a Configure button and its scope in words ("No Media", "All Media", or the chosen types). Still open: the reference's "Media policy only" wording for the Requester row, which needs a decision on what Requester means when no grant is set | `reference/approvals-v4/desktop.png` | Requester wording |
| S-3 | H | **Fixed 2026-12-07** (`ApprovalGrants.tsx`, `styles.css`; `approval-grants.spec.ts` updated). A gold "+ Add User" in the Individual User Approval header opens a "Grant Individual Approval" dialog: pick a person, then All Media or Specific Categories, then Save Approval. Each person keeps Edit and Remove. The grant still persists only through Save Approval Grants | `reference/approvals-v4/user.png` | None |
| S-4 | M | **Decided 2026-12-08: keep the reason box.** The label says it is recorded in the audit log, and the server stores it. Removing it would lose that record | `reference/approvals-v4/desktop.png` | None |
| S-5 | H | **Fixed 2026-12-07** (`SettingsPage.tsx`; test `route-states.spec.ts`) | Summary line now ends "View sync activity →", linking to Activity. The issue count reads "1 Sync Issue" | `reference/settings-v4/desktop.png`, `tablet.png` | None |
| S-6 | M | Media Libraries | Buttons: Configure and "Sync now" (ours: Settings, "Sync Now") | same | Fixed: card button reads "Configure" (was "Settings"); "Sync Now" kept in Title Case, per the label rule |
| S-7 | M | Media Libraries | Unconfigured Set Up is the gold primary (ours outline) | same | Fixed: "Set Up" is the gold primary button; configured cards use the outline "Configure" |
| S-8 | H | **Fixed 2026-12-07** (`LibraryConnections.tsx`, `styles.css`; test in `route-states.spec.ts`) | A failed library shows an in-card callout: "⚠ Last sync failed", "Last success: …", the server's error, and "View details →" to Activity. Its button reads "Retry Sync" (accessible name "Retry sync <name>", so the visible text is in the name). The status line ("Sync failed") was already there and is unchanged | `reference/settings-v4/tablet.png` | None |
| S-9 | L | **Decided 2026-12-08: keep the Stored Secrets banner.** It says where the stored values are and that an environment value wins, which the library cards depend on | `reference/settings-v4/desktop.png` | None |
| S-10 | M | **Fixed 2026-12-07** (`SettingsPage.tsx`; `settings-summary.spec.ts` updated) | Summary now counts TMDB and IGDB as configurable ("1 of 2 Configured") and MusicBrainz as "1 Built-In". The server reports MusicBrainz as always configured, so it is built in, not optional | `reference/metadata-v3/desktop.png` | None |
| S-11 | M | Metadata Providers | Warning callout on an unconfigured provider ("Game search unavailable until configured.") | same | Fixed: unconfigured TMDB and IGDB cards carry a warning line ("…search unavailable until configured.") |
| S-12 | L | Metadata Providers | "About MusicBrainz ↗" link on the built-in card | same | Fixed: MusicBrainz card links "About MusicBrainz ↗" |
| S-13 | M | Metadata Providers | Gold Set up on the unconfigured card; outline Configure on the configured card | same | Fixed: same as S-7 (gold Set Up, outline Configure) |
| S-14 | M | **Fixed 2026-12-07** (`ProviderIntegrations.tsx`, `styles.css`; test in `route-states.spec.ts`). The Apprise card shows "Server address: Environment managed · REQUESTARR_APPRISE_URL" and an "Apprise documentation ↗" link. The configuration-key row is left to the secret field, which already shows "Stored credential" | `reference/delivery-v3/managed.png` | None |
| S-15 | M | Users | "Role guide" link at the top right of User management | `reference/users-v3/desktop.png` | Decided: no "Role guide" link added. No role guide content exists in the app, and a link to nothing would be worse. Needs the content first |
| S-16 | M | **Decided 2026-12-08: keep.** The group-mapping note is already shown when roles come from groups, so it appears only when it applies | `reference/users-v3/desktop.png` | None |
| S-17 | L | Users | Avatars in user rows | same | Fixed: user rows carry an initial in a circle in place of an avatar (no avatar images are stored) |
| S-18 | H | **Fixed 2026-12-07** (`SettingsPage.tsx`, `styles.css`; tests in `route-states.spec.ts`, updated `status`, `shell`, `a11y`) | Failure is now an inline callout under Library Synchronization ("RomM · Last sync failed", "Run details"). The separate Recent Errors card is removed. With no failures, the shared empty view "No recent job errors." stays, as an earlier ticket decided | `reference/activity-v3/desktop.png`, `detail.png` | None |
| S-19 | H | **Fixed 2026-12-08** (`SettingsPage.tsx`, `styles.css`; test in `route-states.spec.ts`). A failed status refresh keeps the last status, shows "Could not refresh operational status … synchronization controls are disabled. Try Refresh again." above the bar, and locks the Sync Now controls until a refresh works | `reference/activity-v3/refresh-failure.png` | None |
| S-20 | M | **Fixed 2026-12-08.** The Development Connection Logs disclosure already sat at the bottom of Activity; it now carries the "Optional diagnostics" hint | `reference/activity-v3/desktop.png` | None |
| S-21 | L | Activity | Failed status: warning icon ⚠ and amber text (ours amber, no icon) | same | Fixed: a failed sync run in Sync History carries a ⚠ mark as well as its colour |
| S-22 | M | **Fixed 2026-12-08.** The red count badge on the Activity rail item is removed. The count is still in the status line ("1 Source With Sync Issues") and the summary | `reference/activity-v3/refresh-failure.png` | None |
| S-23 | M | **Fixed 2026-12-07** (`CredentialsReview.tsx`, `styles.css`). A lock-icon callout with a bold heading: "Encrypted credential storage enabled" (or "is not configured"). The lock is an inline SVG | `reference/credentials-v3/desktop.png` | None |
| S-24 | M | **Present in code (2026-12-07); visual check needs a failing fixture.** The secret field already labels "Environment Override", "Stored Secret Unreadable" and "Restart Required". Not compared against the reference's colours | `reference/credentials-v3/desktop.png` | Fixed: status words are coloured with a dot (unreadable red, overridden amber, stored green) and carry the reference notes ("Stored value is not used.", "Restore the original encryption key…", "Saved change awaits restart."). Checked on a capture (s24-credentials-1440.png). Not added: the reference "Clear stored value" action on overridden rows; ours keeps "View Settings" |
| S-25 | L | **Decided 2026-12-07: keep "View Settings" without an arrow.** The link stays inside the app, so the arrow (which the reference uses) would suggest an external link | `reference/credentials-v3/desktop.png` | None |
| S-26 | M | **Already in place (2026-12-07).** The "Enable OIDC" control is a `role="switch"` toggle; the earlier "checkbox" note was wrong | `reference/auth-v3/desktop.png` | None |
| S-27 | M | **Already in place (2026-12-07).** The "Set by environment." callout sits above the provider fields | `reference/auth-v3/environment.png` | None |
| S-28 | M | **Fixed 2026-12-07** (`AuthenticationSettings.tsx`, `styles.css`; `authentication-settings.spec.ts` updated). A "Provider Discovery" block with the reference's description, a "Test Discovery" button and the note "Testing clears any newly entered client secret." The note matches the code, which clears the secret field on test. Title Case per the owner's rule | `reference/auth-v3/desktop.png` | None |
| S-29 | L | **Decided 2026-12-07: keep ours.** "Copy Redirect Address" says what is copied; the reference's bare "Copy" does not. Title Case per the owner's rule | `reference/auth-v3/desktop.png` | None |
| S-30 | M | **Fixed 2026-12-07** (`AuthenticationSettings.tsx`, `styles.css`). The editable form ends with a save-state line ("Unsaved changes", "All changes saved", or "Nothing saved yet"), a Discard Changes button when there are edits, and Save. No test yet for the footer: it needs a fuller auth fixture | `reference/auth-v3/desktop.png` | Fixed and tested: the footer test in authentication-settings.spec.ts covers "Nothing saved yet", "All changes saved", "Unsaved changes" and Discard Changes |
| S-31 | M | **Fixed 2026-12-07** (`SecretField.tsx`, `styles.css`; tests renamed). Stored secrets show "✓ Stored credential" beside the field name, and clearing is a red "Clear Stored Credential" link under the field. This changes every secret field, as decided. The reference's credentials page says "Clear stored value"; we use the editor's wording everywhere | `reference/editor-v3/desktop.png` | None |
| S-32 | M | **Decided 2026-12-07: keep "Test Connection" and "Remove".** The test checks the form's values, so "Test saved connection" would be wrong; the tests use these names. The card and the heading are in place | `reference/editor-v3/desktop.png` | None |
| S-33 | L | **Decided 2026-12-07: keep the form's action row.** The card's Cancel stays where it is. Low severity | `reference/editor-v3/desktop.png` | None |
| S-34 | L | Logs | Intro copy and control labels ("Show", "Filter", "Follow New Records") | `reference/logs-v3/desktop.png` | Decided: control labels are already Title Case ("Show", "Filter", "Follow New Records"); intro copy not compared against the reference yet |
| S-35 | L | **Decided 2026-12-08: keep "Full Account Page".** It is the only route to the full account settings from the dialog | `reference/account-v3/desktop.png` | None |
| S-36 | M | Settings (tablet) | **Shell fixed 2026-12-07:** 601–899px now uses the left rail and top bar, not the phone bottom bar. **Still open:** the Settings two-column layout (settings rail beside content) starts at 1100px, so at 768px the tab groups stack above the content. Moving that breakpoint would leave about 320px for content | `reference/settings-v4/tablet.png` (1000px) | Decided: keep the Settings tabs stacked above the content from 601px to 1099px, and the side-by-side layout from 1100px. At 768px the side rail would leave about 320px for content. Recommended, not yet confirmed by owner |

### Requests and Notifications

| ID | Sev | Screen | Correction | Reference | Decision needed |
|---|---|---|---|---|---|
| R-1 | M | **Decided 2026-12-08: keep Title Case headers.** The owner's Title Case rule applies to labels, and column headers are labels | `reference/requests-v4/desktop.png` | None |
| R-2 | M | Requests | "Notify Me" is plain text; reference shows an outline button | same | Fixed: Notify Me is an outline (secondary) button in the Requests row |
| R-3 | L | Requests | End-of-list text "End of results" (reference "Load more requests") | same | Decided: keep "Next Page" cursor paging (stable order, back links); the end line "End of results" stays. Reference "Load more" would need an appending model |
| R-4 | M | Requests | Cover placeholders (no artwork in trial) | same | Verify with real artwork |
| R-5 | L | Request detail | Reference eyebrow "Request details / TV" and season rows; ours matches the structure for movies | `reference/request-detail-v3/desktop.png` | Decided: the eyebrow stays Title Case ("Request Details / TV") under the label rule; the TV selection lists its seasons and episodes as rows, which matches the structure |
| N-1 | — | Notifications | **Not a product defect (2026-12-07).** The API already returns `category` from the event key (`CategoryFor` in `internal/notifications/inbox.go`), and the UI has category chips. The populated capture showed "OTHER" because its mocked fixture omitted `category`, and the UI falls back to "Other". Re-check on the live instance with real events | `reference/notifications-v3/desktop.png` | None; no API change |
| N-2 | M | Notifications | CTA labels "View item ›", "View request ›", "View issue ›" (ours "Open") | same | No |
| N-3 | M | Notifications | Cover thumbnails on rows (ours blank) | same | Verify with real artwork |
| N-4 | L | Notifications | Row layout: CTA and time on the right, Mark read to the left of it (ours stacks the CTA under the text) | same | Fixed: the link and time sit in a right-hand `.feedAside` column after Mark Read; on phones they sit in one row under it. Test added (notifications.spec.ts) |

### Library

| ID | Sev | Screen | Correction | Reference | Decision needed |
|---|---|---|---|---|---|
| L-1 | M | Library item dialog (album, game) | Labels: "Report An Issue" and "Report An Issue in Jellyfin" (ours "Report issue"); "Open In Plex" (ours "Open in Plex ↗"); "Open In RomM" | `reference/library-details-v3/album.png`, `game.png`, `desktop.png` | Title Case rule applies; confirm the ↗ glyph |
| L-2 | M | **Decided 2026-12-08: keep the phone brand bar.** The shell decision puts the gold R mark on phones, and the bar carries the account and navigation | `reference/library-v6/mobile.png` | None |
| L-3 | M | Library phone | Tab row clips "Audiobooks" at 390px; reference fits all tabs | same | Decided: keep the sideways scroll. The five-tab row cannot fit 390px even with no gaps, so the cut at the edge is the scroll cue (capture lib-phone-check-2026-12-08.png) |
| L-4 | L | Library phone | Search placeholder "Search By Title…" (ours) vs "Search your library…" (reference) | same | Fixed: placeholder now "Search your library…" (recommended wording, copy decision taken) |
| L-5 | L | **Fixed 2026-12-08** (`LibraryPage.tsx`, `styles.css`). Phones hide the shelf arrows and keep "View all", as the reference shows | `reference/library-v6/mobile.png` | None |
| L-6 | M | Library | Item dialog for TV matches the reference; no change | `reference/library-details-v3/desktop.png` | Corrected 2026-12-08: only the TV view had been compared. The movie view differed in several places and is fixed (see reference-audit-2026-12-07.md, library item dialog). Album, game and audiobook views are still to compare |

### Home, Get Started, Matches, Sign-in

| ID | Sev | Screen | Correction | Reference | Decision needed |
|---|---|---|---|---|---|
| G-1 | M | **Fixed 2026-12-08** (`styles.css`). The status sits after the title, beside the action, as in the reference | `reference/get-started-v3/desktop.png` | None |
| G-2 | L | **Not done 2026-12-08.** "Library sync still pending" needs a server field saying a library is connected but has not finished a sync. The checklist does not carry that today; deriving it from the detail text would be a guess | `reference/get-started-v3/desktop.png` | Fixed: checklist items carry `pending` (a connected library without a completed snapshot); Get Started shows "Sync Pending" (openapi.yaml, checklist_test.go, setup.spec.ts) |
| G-3 | L | **Decided 2026-12-08: skip.** The phone bottom bar already gives Get Started a place, and a header chip would repeat it | `reference/get-started-v3/mobile.png` | None |
| M-1 | H | **Fixed 2026-12-08** (`MatchInvestigation.tsx`). The "No artwork stored" block is no longer drawn; the comparison words carry the item | `reference/matches-v4/desktop.png` | None |
| M-2 | M | Matches review (phone) | "← Queue" back link and "1 of 5" counter in the header | `reference/matches-v4/mobile.png` | Fixed: on phones a match under review replaces the queue, with "← Queue" and "N of M" (match-investigation.spec.ts). Breadcrumb line not added |
| M-3 | M | Matches review | Identity and synopsis comparisons sit below the fold on desktop; confirm the layout at 1440 | `reference/matches-v4/desktop.png` | Decided: keep the review beside the queue in Settings. Captured at 1440x900 (matches-desktop-1440.png): the identity comparison sits below the fold, and the confirm bar is not sticky. Both are scroll, not defects; the reference page is a separate full-page review, which is out of scope for the Settings tab |
| H-1 | L | Home (search) | Desktop breadcrumb and search layout match the reference | `reference/search-v2/desktop.png` | None |

## States-v3 captures (2026-12-07)

Captured at 390 and 1440 with temporary mocks in `.scratch/obsidian-redesign/states-check-2026-12-07/` (offline, expired, rate, partial, loading, missing, denied, empty). The spec was deleted after the run.

| ID | Sev | State | Finding | Reference | Decision needed |
|---|---|---|---|---|---|
| T-1 | H | **Fixed 2026-12-07** (`SettingsPage.tsx`; test `route-states.spec.ts`) | A 403 on the Users list left "Loading users…" on screen indefinitely. Now shows "You don’t have access to users" (other errors: "Could not load users"). Also: a non-admin on `/settings` or `/logs` saw Notifications; now sees "You Don’t Have Access To This" | `reference/states-v3/1440-denied.png` ("You don’t have access", Return home) | No; it's a bug |
| T-2 | H | **Fixed 2026-12-07** (`App.tsx`; test `route-states.spec.ts`) | An unknown path (`/no-such-page`) rendered the Home search. Now shows "Not Found" (`NotFound` in `StateViews.tsx`) | `reference/states-v3/1440-missing.png` | No; it's a bug |
| T-3 | M | **Fixed 2026-12-07** (`RequestsPage.tsx`; test `route-states.spec.ts`) | A 429 on Requests showed the raw server message with the request id. Now uses the shared `RateLimited` view: "Too Many Requests", "Wait 30 seconds, then try again.", with Try Again disabled until the wait ends. This wording is ours, not the reference's "Please wait before trying this search again", so one rate-limit message applies across the app | `reference/states-v3/390-rate.png` | None |
| T-4 | M | Offline | Full-page card reads "Requestarr Can’t Be Reached", "Check your connection to the server, then try again. Nothing has been changed.", button "Try Again". The reference reads "Connection unavailable", "Retry connection". The "Nothing has been changed" line is ours and deliberate | `reference/states-v3/1440-offline.png` | Decided 2026-12-07: keep ours. "Nothing has been changed" is accurate for a dropped connection and the reference's copy does not say it |
| T-5 | — | **Resolved 2026-12-07: keep ours.** The partial capture (with a failing items request) shows "Could not load the Movies shelf." with Try Again, and the other shelves stay usable. The reference's generic "Library unavailable" would hide which shelf failed. The earlier skeleton came from the mock | `reference/states-v3/1000-partial.png` | None |
| T-6 | — | Empty, loading, expired | Captured and matching the shape of the reference (empty: search-led; loading: skeleton; expired: sign-in). Visual fine detail not compared yet | `reference/states-v3/*-empty.png`, `*-loading.png`, `*-expired.png` | None |

Not captured this pass: stale, uncertain (the save-lost path is covered by a test), and the reference's "reconciled" and "retry-failure" screens.

## Not yet captured or compared

- **States-v3:** stale, uncertain, retry failure, and reconciled at 390 and 1440. Partial needs a corrected capture (T-5). Offline, expired, denied, rate, missing, loading and empty are captured (see the states table above).
- **On-behalf request dialog** (`on-behalf-v3`).
- **Song, audiobook and album preview dialogs** (`song-v4`, `audiobook-v3`, `album-v6`).
- **Tablet and landscape** for Home, Library and Settings: captured in `audit-2026-12-07/states/` but not compared.
- **Keyboard and screen-reader passes** across all screens.
- **Real artwork** for the Requests, Notifications and Matches screens (the trial has placeholders).

## Bug found and fixed 2026-12-07 (not in the reference)

- **Settings tab did not follow a link to another tab.** The tab was read from the address once, on mount. A link such as "View sync activity" or "View details" from inside Settings changed the address but left the old tab open. `SettingsPage.tsx` now follows the address when it changes.

## Owner decisions applied 2026-12-07 ("go with your recommendation")

- **S-36 (tablet layout):** the left rail and top bar now apply from 601px up. The bottom tab bar and collapsed rail stay phone-only (600px and below). Changed in `web/src/styles.css` (the rail block and the phone top-bar block, both moved from 899px to 600px). Full browser suite: 610 passed. Screenshots at 768px for Home, Library, Requests, Notifications and Settings show no horizontal overflow (`.scratch/obsidian-redesign/tablet-check-2026-12-07/`).
- **N-1 (notification category):** no change. The category already exists in the API. The "OTHER" labels came from the mock.

## Decisions still needed from you (remaining)

1. **S-4:** keep the "Reason for this change" textarea on Approval Policies?
2. **S-9, S-22:** keep the Stored Secrets banner and the red nav badge?
3. **S-36:** what should the tablet layout be (phone layout, or the icon rail from the reference)?
4. **S-16:** should the group-mapping notice ship on Users?
5. **N-1:** add a notification category to the API so rows can be labelled Availability, Requests and Issues?
6. **M-1:** remove the artwork placeholder blocks on Matches?
7. **L-2, L-5:** keep the phone brand bar and the shelf arrows on Library?
8. **S-35:** keep "Full Account Page" in the account dialog?
