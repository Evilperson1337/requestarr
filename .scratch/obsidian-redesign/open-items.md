# Obsidian redesign: open items (2026-12-01)

Status: the owner has resumed a screen-by-screen comparison against the approved HTML prototypes. Treat the audit below as a work list, not as a completion record. Everything below is either a decision for the owner, a change
that needs an API or data change first, or a remaining visual gap. The author's table is in
`reference-review.md`; the independent review (read-only, against the same references) is summarised
under "Corrections to the author's review". Where the two disagree, this file says so.

## Decisions the owner must make

1. **Brand mark, tagline and sign-in copy.** Resolved on 2026-12-01: the sign-in page uses the reference's gold "R" mark, no tagline, and the reference's wording and left-aligned card. The sidebar also uses the gold "R" mark.
   2. **Sign-in background artwork licence.** Resolved: the owner confirmed on 2026-12-01 that they have the
   rights to ship the bundled WebP files (`web/src/assets/PROVENANCE.md`).
3. **Admin disclosure label.** Decided on 2026-12-01: keep "Administrator sign-in", as the reference says.
4. **App shell.** Decided on 2026-12-01: the shell follows the reference. The sidebar is full height on
   desktop with Workspace and Administration groups. The top bar holds the avatar only; Notifications is
   in the sidebar and on the phone bottom bar, so the bell was removed as a duplicate. On phones a bottom
   bar holds Home, Library, Requests, Notifications and More, and More opens the drawer for the rest.
   The sidebar and phone top bar use the gold "R" mark, as the sign-in page does.

## Needs an API or data change first

5. **Library search and sort across all media:** done. The browse API takes type=all, which searches every
   browsable type. It also takes sort=added (default), title (A to Z) or year (newest release first). Each
   order is keyset-paginated, and a cursor is refused under a different order. The Filters panel has the Sort
   control on a media type's grid and on a search; the shelves keep date order and do not offer it. A title
   cursor carries the item's id, not the title, so it fits the API's cursor limit for any title length.
6. **Shelf totals** are exact now. Shelves keep date order; per-shelf sort is not planned (decided 2026-12-01). The full listing has the Sort control.
7. **Requests partial-season progress:** decided (D047). V1 shows whole-title status only. Per-season progress is a V2 data change.
8. **Automatic approval in the account dialog:** done. The session reports the person's automatic types
   (the policy plus their role and personal grants), and the dialog lists them.
9. **Matches synopsis comparison:** done for movies, TV and games. The catalog synopsis is read from the stored metadata (TMDB overview under movie or tv, IGDB summary); albums, songs and audiobooks show Not stored, because MusicBrainz and the Audible resolver store no description. The library synopsis comes from each source's details (Jellyfin, Plex, RomM, Audiobookshelf; Navidrome gives none).
10. **Settings page status summary:** done, and the breadcrumb is in. Each integration page says how many of its
    services are set up, and how many syncs are failing.

## Visual and interaction gaps still open

11. **Library:** done. The Display menu (grid or list, standard or compact), Reorder shelves, and the
    source filter behind a Filters button. The search covers all media (item 5).
12. **Requests:** done for the toolbar. The media type and page size sit behind a Filters button that opens
    by itself when a filter is in use; Sort stays visible. The subscribed trigger has its bell icon.
13. **Notifications:** done. An unread notice has a gold edge and a faint tint, as well as its dot and weight.
14. **Settings: approvals** (approvals-v4). Done: the policy shows its automatic and manual count, and
    each media type's status in words. The grants are cards: role-based approval with a summary and
    Configure per role, and individual user approval with Edit and Remove per person and an Add user
    control. The policy's legend now sits above its rows, not on the card's edge. The reference's empty
    divider above the heading is left out on purpose (decided 2026-12-01).
15. **Settings: matches.** Checked at 390px: every status can be scrolled fully into the table's frame and none is cut. The check was seen to fail on two injected defects (a frame that hides overflow, a status cut to a fixed width).
16. **Issues:** done. Dates read "Dec 1, 2026", the problem cell shows "Whole item" where there is no part,
    and each row has a chevron.
17. **Account menu:** done. Items have icons, Library preferences matches its siblings, and a divider sits
    above Sign out.
18. **Sign-in card:** checked against `reference/signin-v3/desktop-expanded.png` on 2026-12-01. The card's text is
    left-aligned, the rules sit beside "or", and the disclosure has its border, as the reference shows. At the
    bottom of the screen the artwork stops short of the edge (`.authArt` insets it 7% from the top and 5% from
    the bottom) over the base tint, as it does in the reference; the reference's footer bar ("Interactive
    prototype", a scenario picker) is prototype chrome and is not shipped. No change.
19. **Grants table on phones:** moot. The grants are cards now, not a matrix, so there is no table to clip.
20. **Dialogs other than the account dialog:** checked at 390px. The movie preview, game preview, library item
    and change-role dialogs each keep their close control reachable, and it is the element at its own centre.
    Not covered: `BasicRequestModal` in `RequestModal.tsx`, a fallback for a media type outside movie, TV, game,
    album, song and audiobook. No current type reaches it.

## Found while closing the tickets (2026-12-02)

23. **Request detail view** (`reference/request-detail-v3`): not built. A request is a row of the Requests table;
    there is no detail page that adapts per media type. Ticket 07's build list names it, and no criterion covers it.
    Superseded 2026-12-03 by D049: the owner authorized the request-detail dialog, which uses the existing shared request data.
24. **Library grouping across sources** (ticket 06): resolved 2026-12-06 by D050. One canonical title groups
    shared catalog/provider identities, with exact normalized media type, title and year as a fallback when
    copies have no common identity. Conflicting IDs from the same namespace remain separate. Each Source copy
    keeps its own link and Issue target.
25. **Shell differences from the references:** the Home nav item now reads Home, and the desktop search screen has
    the Home / Search breadcrumb. Library shelf arrows are paired with Earlier and Later only in reorder mode.
    Filter controls use the reference's sliders icon, and the Library search field has a magnifier. The other
    page-title rows and active rail styling still need a fresh comparison. The bell is intentionally omitted
    from the top bar by the owner's decision; unread counts remain on the navigation items.
    None blocks use. A Settings title that sat below the whole rail and a Library count that could show
    "undefined items" were fixed earlier.

## Corrections to the author's review

- **Issues** is marked Close in `reference-review.md`, and the independent review disagrees (items 16).
- **Account dialog** is marked Partly for the approval line only; the phone header overlap it found
  was real and is fixed (`4f68631`), so the row's remaining gap is the approval line alone.
- **Sign-in** is marked Close; the independent review rates the card's alignment and the bottom band as
  minor differences (items 18).
- **Notifications, Library and Requests** were marked Close or Partly without the structural gaps the
  independent review listed; the table above now carries those gaps.

## Process gaps

21. **Ticket 15 review gaps:** run as automated checks in `web/tests/review-gaps.spec.ts` and `qa-sweep.spec.ts`.
    Covered now: an administrator's main routes pass axe with no overflow; a 768x1024 tablet joins the sweep;
    a keyboard walk through the Library meets the navigation, media tabs, search, Filters and Display in reading
    order, and each stop's outline or shadow changes when it takes focus (seen to fail when one ring is removed); the
    Notifications and Matches empty states say so in words. Still not covered: real artwork (the checks use
    placeholders), a screen-reader pass (axe only, no assistive technology), and the full keyboard path
    through every dialog's inner controls.
22. **Tickets 01–14** are `done`; the Library grouping deferral in D048 was superseded by D050. The request-detail deferral was superseded by D049.
    Ticket 15 remains `needs-review` for the coverage gaps in item 21.

## Where things are

- Screenshots from the independent review: the scratchpad review folder (session-local; regenerate with
  the specs in `web/tests` if needed).
- The author's review record: `.scratch/obsidian-redesign/reference-review.md`.
- Test status at the stop point: `make web-test` passes (531 tests); `make test` and `make vet` pass.
