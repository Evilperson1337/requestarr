# Obsidian redesign: open items (2026-12-01)

Status: the redesign work stops here. Everything below is either a decision for the owner, a change
that needs an API or data change first, or a remaining visual gap. The author's table is in
`reference-review.md`; the independent review (read-only, against the same references) is summarised
under "Corrections to the author's review". Where the two disagree, this file says so.

## Decisions the owner must make

1. **Brand mark, tagline and sign-in copy.** The sign-in screen keeps the four-point mark, the header
   tagline "A shared media request & availability portal" and our description copy, where signin-v3
   has a gold rounded "R", no tagline and different copy. Kept on purpose; the choice is the owner's.
2. **Sign-in background artwork licence.** The bundled WebP files are the approved design artwork from
   the handoff. The handoff does not state a licence (`web/src/assets/PROVENANCE.md`).
3. **Admin disclosure label.** Now "Administrator sign-in", as the reference says. Confirm.
4. **App shell.** The reference uses a full-height sidebar with Workspace and Administration groups, a
   bell in the top bar, and on phones a bottom tab bar. The app uses a floating sidebar card, has no
   bell, and on phones shows a Menu button. Changing the shell is a product-level layout decision.

## Needs an API or data change first

5. **Library search and sort across all media.** The browse API searches one media type and sorts by
   date added only. The reference has one search and a sort choice across all media.
6. **Shelf totals** are exact now; per-shelf sort and display options need the API too.
7. **Requests partial-season progress.** The API has no per-season availability.
8. **Approval policy in the account dialog.** The session does not carry automatic-approval rules.
9. **Matches synopsis comparison.** No synopsis is stored.
10. **Settings page status summary** ("4 of 5 configured") and breadcrumb: the summary needs counts
    per integration page, which the status API may already have; check before building.

## Visual and interaction gaps still open

11. **Library:** Filters button and Display menu (grid or list view, artwork density, layout
    customisation). The list view is the largest of these.
12. **Requests:** search and filters are restyled as heavy pills; the reference uses a lighter
    search with a Filters button and a sort select. The subscribed trigger has no bell icon.
13. **Notifications:** the unread state is a dot and weight, not the reference's gold bar and tint.
14. **Settings: approvals** (approvals-v4). The matrix is plain checkboxes; the reference uses toggles,
    role rows and per-user cards. The heading is smaller than on the integration pages, and an empty
    divider sits above it. Raised by the independent review; not yet built.
15. **Settings: matches.** The independent review said the Status column clips on a phone. Not re-checked
    since the split pane was built.
16. **Issues:** numeric dates (12/1/2026) where Requests uses "Dec 1, 2026"; no "Whole item" sub-label; no
    row chevron. Raised by the independent review. The author's table says Close.
17. **Account menu:** no item icons, and "Library preferences" is shown as an underlined link while its
    siblings are not. No divider above Sign out.
18. **Sign-in card:** centred card text (the reference is left-aligned), no rules either side of "or",
    the disclosure has no border, and an empty band sits at the bottom of the screen where the
    prototype's footer was. Raised by the independent review.
19. **Grants table on phones** clips the Game and Audiobook columns and uses native 13px checkboxes.
    Not reviewed by the author; raised by the independent review.
20. **Dialogs other than the account dialog** share the overlay and close fixes, but each was not tested
    one by one for the header overlap.

## Corrections to the author's review

- **Issues** is marked Close in `reference-review.md`, and the independent review disagrees (items 16).
- **Account dialog** is marked Partly for the approval line only; the phone header overlap it found
  was real and is fixed (`4f68631`), so the row's remaining gap is the approval line alone.
- **Sign-in** is marked Close; the independent review rates the card's alignment and the bottom band as
  minor differences (items 18).
- **Notifications, Library and Requests** were marked Close or Partly without the structural gaps the
  independent review listed; the table above now carries those gaps.

## Process gaps

21. **Ticket 15** lists "independent review" as open. The independent review was run (read-only,
    fresh context) and its findings are above. Only the items it verified are listed; it did not check
    real artwork, loading, error or empty states, tablet width, the admin view, or the screen reader and
    full keyboard path.
22. **Tickets 01–14** are still `needs-review`. Their acceptance criteria were met for the work done;
    the items above are the honest remainder.

## Where things are

- Screenshots from the independent review: the scratchpad review folder (session-local; regenerate with
  the specs in `web/tests` if needed).
- The author's review record: `.scratch/obsidian-redesign/reference-review.md`.
- Test status at the stop point: `make web-test` passes (531 tests); `make test` and `make vet` pass.
