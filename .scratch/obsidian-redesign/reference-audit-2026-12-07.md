# Reference audit, 2026-12-07 (full screen sweep)

Scope: live test instance `http://127.0.0.1:18082`, rebuilt 2026-12-07 from the current workspace, compared with `references/Requestarr-Obsidian/reference/*`.
Captures: `.scratch/obsidian-redesign/audit-2026-12-07/` (`capture.mjs`, `dialogs.mjs`, `tv-audio.mjs`, `overlap.mjs` are the scripts; mocked match review from a temporary spec, since removed).

Read this with the data caveats below. Trial data differs from the references (no requests, no notifications, some seeded demo items, Apprise and TMDB not configured), so data differences are not counted as design gaps.

## Coverage

| Area | Desktop | Phone | Notes |
|---|---|---|---|
| Home (search) | yes | yes | Phone header defect (below) |
| Library (shelves) | yes | yes | |
| Library item dialogs: movie, TV, album, game | yes | not this pass | Audiobook captured earlier, not re-compared |
| Requests | yes | yes | Trial list empty, so no populated rows |
| Request detail dialog | no | no | No requests in the trial |
| Issues list | yes | yes | Detail dialog covered by the owner-approved prototype |
| Issue report dialog (step 1) | yes | no | Reference is single-screen; see decision note |
| Notifications | yes | yes | Trial has none, so the empty state only |
| Get Started | yes | yes | |
| Account page and My Account dialog | yes | dialog yes | |
| Sign-in (local form) | yes | yes | OIDC-enabled state not captured |
| Settings: Media Libraries | yes | yes | |
| Settings: Editor (Configure Plex) | yes | no | |
| Settings: Metadata Providers | yes | yes | |
| Settings: Notification Delivery | yes | yes | |
| Settings: Approval Policies | yes | yes | |
| Settings: Users | yes | yes | Trial has one user |
| Settings: Authentication | yes | yes | Trial has OIDC off |
| Settings: Stored Credentials | yes | yes | No issues in trial |
| Settings: Activity | yes | yes | No failing source in trial |
| Settings: Matches (empty) | yes | yes | |
| Settings: Matches (review, mocked) | yes | yes | Mocked, not live data |
| Logs | yes | yes | |

Not covered at all: states-v3 (loading, empty, offline, expired, denied, rate-limited, stale, partial, uncertain, missing, retry failure), tablet and landscape captures, on-behalf request dialog, movie/TV/song/audiobook preview dialogs (checked in earlier sessions, not re-compared), populated Requests and Notifications, the request detail dialog, failure callouts (Media Libraries, Activity), the OIDC-enabled sign-in, and keyboard and screen-reader paths.

## Defects (fix regardless of design)

1. **Phone Home: avatar overlaps the logo.** Fixed (CSS in `web/src/styles.css`, regression test `web/tests/phone-header.spec.ts`). Measured before the fix with `overlap.mjs`; all nine routes measure clear.
2. **Summary casing:** fixed. Owner decision: "of" stays lowercase in summary lines (for example "1 of 3 configured"). Changed in `SettingsPage.tsx` and the "Kind of Problem" label in `LibraryItemDialog.tsx`.

The full list of corrections, with severity, reference and decisions needed, is in `corrections-register-2026-12-07.md`. Treat that file as the work list; this file is the coverage record.

## Latest state captures (2026-12-07, `audit-2026-12-07/states/`)

- **Sign-in, OIDC enabled:** matches the reference structure. Heading is Title Case by owner policy.
- **Requests, populated (mocked):** reference has a "Media / requested content" header and lowercase "Availability unknown"; ours uses Title Case headers. Reference has outlined "Notify me"; ours is plain "Notify Me". Reference ends with "Load more requests"; ours "End of results". No artwork in the mock.
- **Request detail, populated (mocked):** close to `request-detail-v3`. Missing the separator row. Eyebrow reads "Request Details / Movie"; the reference uses "Request details / TV" for its sample.
- **Notifications, populated (mocked):** every row is labelled "OTHER" because the API has no category. CTA reads "Open" instead of "View item / View request / View issue". No cover artwork. On tablet the bottom bar shows a red "3" on Notifications; the reference does not.
- **Activity, failure (mocked):** ours uses a separate "Recent Errors" card with "Run Details". The reference uses an inline callout under Library Synchronization. An extra red "1" appears on the Integrations heading. The "Development connection logs" disclosure is missing. The refresh-failure banner state (controls disabled) is not reproduced yet.
- **Settings, Media Libraries at 768px:** ours collapses the settings rail into horizontal tabs. The reference keeps a left rail and a card grid at tablet width.
- **Notifications at 768px:** the reference keeps the left rail at about 900px; ours switches to the bottom bar at 768px.

## Design gaps, by screen

**Approval Policies** (largest)
- Reference: one card for media categories with icons; "Automatic / Manual by default" labels; gold toggles when on; summary "N automatic · M manual" in the card header.
- Ours: plain list, no icons, grey toggles, no state label, summary placed above the list.
- Role rows: reference has Configure buttons and status text ("All media", "Media policy only"); ours is a grant card.
- Individual approval: reference has a gold "+ Add user" button and Edit / remove per person; ours has "Add A Person" select.
- Ours always shows a "Reason for this change" textarea that the reference lacks. Keep if the audit log needs it.

**Media Libraries**
- No summary line with "sync issue · View sync activity" (reference).
- Buttons: reference Configure / Sync now; ours Settings / Sync Now.
- Unconfigured Set Up: reference is the gold primary; ours is an outline.
- Failure callout inside the card missing (not captured; no failing source).
- Ours shows a "Stored Secrets" banner the reference doesn't have on this page.

**Editor (Configure Plex)**
- Reference: Connection and Credentials sections; "Stored credential" status; "Clear stored credential" link; "Connection test" card with "Test saved connection"; "Remove integration" link; Cancel and "Save and apply".
- Ours: one column with "Save And Apply", "Test Connection", "Clear Stored Value" and "Remove" buttons.
- Behaviour is covered by earlier tests; the layout differs.

**Metadata Providers**
- Reference: "1 of 2 configured · 1 built-in" line; a warning callout on IGDB ("Game search unavailable until configured."); "About MusicBrainz ↗" link; gold Set up on the unconfigured card.
- Ours: "1 Of 3 Configured", no callout, no About link, outline Set Up.
- Ours lists TMDB as Not Configured in the trial; the reference shows it configured. Confirm this is only trial data, since Get Started reads TMDB as configured in the reference.

**Notification Delivery**
- Reference Apprise card: server-address row ("Environment managed", REQUESTARR_APPRISE_URL), "Configuration key: Credential saved", "Apprise documentation ↗" link, gold/outline Configure.
- Ours: plain "Not Configured" card with Set Up. Trial data differs, but the details grid and docs link are design.

**Users**
- Reference: "Role guide" link; "Set by groups at last sign-in" lines under roles; a group-mapping notice; user avatars.
- Ours: none of these. The default-role card is present in both.

**Activity**
- Reference: failure callout under Library Synchronization ("RomM · Last sync failed … Run details"); a "Development connection logs" disclosure.
- Ours: no failure callout and no development-logs disclosure on the page; "No Recent Job Errors" appears in its own card.

**Stored Credentials**
- Reference: "Encrypted credential storage enabled" callout with a lock icon and bold heading; "8 registered · 3 requiring attention" and a "Needs attention (3)" tab; status colours (Environment override, Unreadable, Restart required); "Clear stored value" and "View settings ↗" actions.
- Ours: plain callout line; "8 registered · 0 requiring attention" (trial data); underlined "View Settings" links.
- Ours does have the Needs Attention tab; only the status variants need a failing fixture.

**Authentication**
- Reference: "Enable OIDC" is a toggle; a "Set by environment" callout over the provider fields; "Provider discovery" block with "Test discovery"; Save and Discard footer.
- Ours: "Enable OIDC" is a checkbox; "Hide Settings" button; "Test OIDC connection"; no footer.
- Ours copies the redirect address button as "Copy Redirect Address" (reference "Copy").

**Matches (review)**
- Reference: a text-only catalog and library record, with no artwork blocks; "Synopsis comparison" and "Identity comparison" tables with "Differences & unknowns".
- Ours (mocked): large "No artwork stored" placeholders push the actions and comparisons far down the desktop view (the footer sits at the bottom at 1000px).
- Phone: reference has "← Queue" and "1 of 5" in the header; ours has a settings breadcrumb.

**Sign-in**
- Reference default: "Sign in to Requestarr" card with a gold "Sign in with Keycloak" button, "or", and an "Administrator sign-in" disclosure.
- Ours in the trial: "Administrator sign-in" form first, with "Sign In With OIDC" as a secondary button and "Back to the sign-in options".
- Likely a state difference (OIDC off in the trial). Must capture with OIDC enabled to decide.

**Logs**
- Reference intro copy and "Show / Filter / Follow New Records / Refresh" controls; "Inspect" per row.
- Ours: "Minimum severity" and "Filter records" labels, a log-entry table and an extra paragraph about the buffer. Close; copy differs.

**Account**
- The page and the dialog both exist; the dialog matches the reference well.
- Ours has a "Full Account Page" link in the dialog footer; the reference has none.

**Library item dialogs (movie, TV, album, game)**
- TV matches the reference closely (Series Coverage, Available In rows).
- Album: reference copy row uses "Report An Issue"; ours uses "Report issue", and our Plex row is "Open in Plex ↗". Labels differ.
- Game: reference "Open In RomM" and "Report An Issue"; ours "Open in RomM ↗" and "Report issue".
- Consider this one copy-label pass.
- Trial items show a "Sample inventory" banner and "Demo access · no live server" text, from seeded data. Not app copy (no source string matches).

**Issue report dialog**
- Reference: single screen with "What content is affected?", "What's wrong? (required)", Description, "Submit report".
- Ours: three-step wizard (Problem, Affected Content, Details).
- Decision needed: the open-items note says owner-approved B2 prototypes supersede the earlier report reference. Confirm the wizard is the approved flow before any change.

**Library phone**
- Reference: no brand bar; "Library" title with bell and avatar.
- Ours: brand bar with avatar; a shelf arrow pair on phone.
- Tabs clip ("Aud…"); reference shows all tabs.
- Search placeholder: reference "Search your library…"; ours "Search By Title…".
- Bottom nav is accepted (owner decision: Notifications in the bar).

**Get Started**
- Reference desktop: status column ("Done" / "To do") beside the title; action on the right; "Library sync still pending" under the progress bar.
- Ours: status and description stacked; no sync-pending line.
- Reference phone has a "Get started" chip in the header; ours does not.

**Requests** (no data)
- Reference: table with media, request status, availability, subscription and actions.
- Ours with no data: empty state only. The populated table could not be captured; a mocked capture is needed.

## Data caveats (not design gaps)

- No requests, no notifications and one user in the trial.
- TMDB, Apprise and Audiobookshelf show different states from the references.
- OIDC is off, so the sign-in default form appears.
- Some seeded demo items carry "Sample inventory" and "Demo access" text.

## Next steps before fixing

1. Decide the issue report flow: wizard (current) or single screen (reference).
2. Decide the summary casing rule: "of" lowercase or Title Case.
3. Capture the uncovered states: OIDC-enabled sign-in, populated Requests and Notifications, request detail, failure callouts (Media Libraries and Activity), and the states-v3 set at 390 and 1440. Add tablet and landscape.
4. Then fix the defects first (phone Home overlap, summary casing), then the design gaps in order of size: Approval Policies, Media Libraries, Editor, Metadata, Get Started, Matches review, Authentication, Users, Stored Credentials, Notification Delivery, Logs, Library labels.

## Audit gaps worked through 2026-12-08

- **states-v3 stale and uncertain:** copy now matches the reference. The stale notice reads "Showing the last successfully retrieved results… Availability may have changed." The uncertain view is titled "Change Not Confirmed" with the action "Check Current Status".
- **states-v3 retry failure:** a Try Again that fails again shows "Still unable to reach the server. Try again when the connection is restored." Only a press of Try Again sets it (App.tsx), so the strict-mode double session check does not trigger it. Test: states.spec.ts.
- **states-v3 reconciled:** after "Check Current Status" the grants reload and say "Current grants loaded. Nothing was submitted twice." Test: states.spec.ts (lost-save test).
- **Not changed:** the connection title "Requestarr Can’t Be Reached" (reference: "Connection unavailable"). Kept as the app's own wording.
- **on-behalf-v3:** once a person is chosen the picker says "Requester: {name} · Submitted by you." and the button reads "Request for {first name}". Tests: request-on-behalf.spec.ts.
- **on-behalf-v3, not built:** the reference's searchable person combobox (ours is a select, which is enough for a short list) and "Manual approval expected" (the people list carries no approval data).
- **album, song, audiobook previews:** the catalog note moved into the footer, as on movies, with the line "Requests are shared with other users.". The button reads "Request album" (or song, audiobook, game) instead of "Create request". On screens wider than 600px the note has its own row above the buttons; phones keep the compact footer, because the taller footer moved the cast rail under it (movie-preview.spec.ts).
- **album, song, audiobook content:** not compared on real data. The API returns tracks, and the capture fixture left them out. Ratings, awards and publisher are data, not design.
- **Keyboard pass (done, 2026-12-08):** a failed retry keeps focus on Try Again, so Enter retries again (states.spec.ts). Focus was being lost because the whole connection view was swapped for the checking line during each retry; that is fixed in App.tsx. The on-behalf person is chosen with the arrow keys, and the requester line and button name follow (request-on-behalf.spec.ts, which also runs axe on the dialog).
- **Not done:** a screen-reader pass on these flows. It needs a person with a screen reader; axe runs in the existing a11y specs.

## Library item dialog, movie view (library-details-v3/movie.png), 2026-12-08

The register's L-6 said the item dialog matched the reference. That was checked for TV only. The movie view was not compared, and it differed in several places. A user report (screenshot of a Jellyfin movie) showed it. Changed in `LibraryItemDialog.tsx`:

- The media type is a gold eyebrow above the title. The title no longer carries the year.
- The facts line reads "year · runtime · rating" (for example "1995 · 96 min · PG"). The runtime was "1h 36m" and is now "96 min".
- Genres are gold text separated by dots, not pills. The list keeps its name "Genres".
- The synopsis label names its source ("Synopsis · Plex metadata").
- Available In shows a copy count ("2 copies"). Each copy has its type and issue count on one line ("Movie · No open issues") and its detail below.
- The open action is the gold primary button. A copy with no link shows "Open In Jellyfin ↗" disabled, with the reason as its title.
- Source Details moved below the copies list.

Tests updated: the heading assertions in `home-recent.spec.ts` and `library-issues.spec.ts` (the library dialog's title no longer has the year; the issue page keeps it), and the runtime assertion ("116 min").

Not changed, on purpose: the metadata-gap line ("Some details are missing from Plex"), "Added {date}" and the rating line. The reference screenshot does not show them, but they are real data the library gave. The footer keeps "Sources: …" rather than the reference's demo label. The reference shows per-copy "Details" disclosures, and we keep one Source Details disclosure.

## Library item dialog, per item type (2026-12-08, follow-up)

Direction from the owner: each library item uses its own item layout (movie-v4, tv-v2, album-v6, song-v4, audiobook-v3, game-v5), not the library-details layout. Done in `LibraryItemDialog.tsx`, which now uses the same chrome as the item previews for every type:

- The media kind is a gold eyebrow with the year (`Movie · 1995`, `Album · 2000`).
- Movies and series leave the year to the facts line and use the title alone. Album, game and audiobook titles keep the year in the heading, as their previews do.
- Album covers are square and hang over a flat band (`movieBanner flat`, `movieIdentity overlap`), as on the album preview. Audiobook covers are square too.
- The facts line reads runtime and rating, and for albums the track count. Genres are the same pills as the item previews.
- The status panel says "In Your Library" with the copies.
- The Open In buttons sit in the footer (gold for the first copy with a link, disabled with a reason when a copy has none). Report and View Issues stay per copy.

Not shown, because the library item does not carry the data: credits on the item previews (director, artist, author, developer), TV season and episode counts, platforms, and the cast. The library details carry only synopsis, rating, genres, content rating, runtime and tracks.

Verified: web check; the full browser suite (627 tests); the movie library dialog by screenshot against movie-v4. The album capture was not taken, because the temporary spec could not open the Music shelf with its fixture. Album, game and audiobook visuals are therefore checked by tests only, not by screenshot.
