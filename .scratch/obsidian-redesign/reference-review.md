# Side-by-side review against the Obsidian references (2026-11-30)

Method: Playwright screenshots of the production app at desktop (1440x900), phone (390x844) and the
other viewports in the brief, compared with `references/Requestarr-Obsidian/reference/<screen>/`.
Screenshots were taken with mock data, so artwork is placeholder text in both app and reference cases.
This is the author's review. It is not an independent review; ticket 15 still lists that as open.

| Screen | Reference | Status | Remaining difference (and why it stays) |
| --- | --- | --- | --- |
| Library | library-v6 | Partly | Media tabs switch the view, with the item count beside the title. Shelves are rails with exact counts, arrows and Earlier/Later. A Display menu offers grid or list view, and standard or compact artwork; the choice is kept in this browser. The source filter applies to shelves and grid. Not built: a Filters button (the source filter is still a select), and search and sort across all media (the API searches one media type and sorts by date added only). |
| Requests | requests-v4 | Partly | Tabs (All requests, My Requests) as in the reference. Each row has a subscription menu (Subscribed, Leave request) or Notify Me, and a "..." menu for Approve, Deny and Cancel request. Not built: the search and filters restyled as in the reference, the bell in the subscribed trigger, the partial-season progress bar (deferred to V2, D047). |
| Notifications | notifications-v3 | Close | Date groups, exact unread count, category chips and covers. Timestamps read as "12 minutes ago" for recent notices and a date for older ones. On phones the text keeps its width and Mark read sits under it. The chips filter the newest 100 notices the page holds. |
| Settings | settings-v4 | Partly | Integrations split into Media libraries, Metadata providers and Notification delivery, each its own page, with the rail grouped as in the reference. Not built: the page title and status summary line ("4 of 5 configured") at the top of each integration page, and the breadcrumb. |
| Issues | issues-v3 | Close | Ledger table; the title link covers the row. |
| Matches | matches-v4 | Close | Split queue and review pane with search and media filter. Each record has its provider or source link (disabled, with its reason, when none is stored), Full details or Source details disclosures that show only stored fields, and the item ID with Copy. The footer stays in view. Field names read as people say them; statuses are coloured and worded. The synopsis comparison (catalog and library, Not stored when empty) is built; the queue counter (N of M pending matches) is built. |
| Account dialog | account-v3 | Partly | Identity, permissions from the session, sign-in method. Automatic approval is not shown: the session does not carry it. |
| Account menu | account-v3 | Partly | Top-bar avatar with name, email, role, My account, Library preferences (a link to the Library, where order is set) and Sign out. |
| Sign-in | signin-v3 | Close | Card, eyebrow, media line, button, disclosure and divider match. The header uses the reference's gold "R" mark with no tagline, and the reference's wording. The sidebar keeps its own mark. |
| Sign-in backdrop | signin-v3 + composition | Close | Approved artwork, gradients, masks, ambient motion (off under reduced motion). Tint baked into the bundled WebP. |
| App shell | all app references | Close | Flat canvas #111317, as in the reference screenshots. |

Not reviewed against a reference: the sign-in session-failure card on the new frame, and the user
management and approval-grant screens at phone width.
