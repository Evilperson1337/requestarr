# Traceability: 32 approved areas

Columns: reference area · workstream · production source (existing → target) · API (existing or extension) · ticket · test coverage (planned). "Extension" means the approved design needs a contract change that openapi.yaml does not have yet.

| # | Area | WS | Production source (existing → target) | API | Ticket | Tests |
|---|---|---|---|---|---|---|
| 1 | v5 (Home / request entry) | B | `pages/HomePage.tsx`, `RequestRail.tsx` → Home component | `/resolve`, `/library/recent` | 04 | `home-recent`, `home-rail-swipe`, a11y |
| 2 | search-v2 | B | `pages/HomePage.tsx`, `search.ts` → search results | `/search`, `/search/types` | 04 | `search*.spec.ts` |
| 3 | movie-v4 | B | `MovieRequestModal.tsx` → media dialog variant | `/catalog/{id}/preview`, `/requests` | 04 | `movie-preview` |
| 4 | tv-v2 | B | `RequestModal.tsx`, `tv-preview` → media dialog variant | same | 04 | `tv-preview` |
| 5 | album-v6 | B | `CatalogRequestModal.tsx` → media dialog variant | same | 04 | `music-preview` |
| 6 | song-v4 | B | `CatalogRequestModal.tsx` → media dialog variant | same | 04 | `music-preview`, `search-songs` |
| 7 | game-v5 | B | `game` preview in `CatalogRequestModal.tsx` → media dialog variant | `/catalog/{id}/preview`, `/requests` | 04 | `game-preview`, `search-games` |
| 8 | audiobook-v3 | B | `CatalogRequestModal.tsx` → media dialog variant | same | 04 | `audiobook-preview`, `search-audiobooks` |
| 9 | library-v6 | B | `pages/LibraryPage.tsx`, `LibraryTags.tsx` → shelves | `/library/items`, `/library/recent`; extension: account display preferences | 05 | `selection`, extension tests |
| 10 | library-details-v3 | B | `LibraryItemDialog.tsx`, `library-issues.spec.ts` → details dialog | `/library/items/{id}`, `/library/items/{id}/artwork` | 06 | `library-issues` |
| 11 | requests-v4 | C | `pages/RequestsPage.tsx`, `RequestRail.tsx` → Requests page | `/requests`, `/requests/summary` | 07 | `requests.spec.ts` |
| 12 | request-detail-v3 | C | `RequestModal.tsx` → request detail | `/requests/{id}/subscription`, `/requests/{id}/transition` | 07 | `requests.spec.ts` |
| 13 | issues-v3 | C | `pages/IssuesPage.tsx` → Issues ledger | `/issues`, `/issues/{id}`, `/issues/summary` | 08 | `library-issues.spec.ts` |
| 14 | report-v3 | C | issue report form in `LibraryItemDialog.tsx` → report page | `/issues` (POST) | 08 | `library-issues.spec.ts` |
| 15 | notifications-v3 | C | `pages/NotificationsPage.tsx` → notifications page | `/notifications`, `/notifications/summary`, `/notifications/{id}/read`; extension: filters and read-all | 09 | `notifications-unread.spec.ts` |
| 16 | on-behalf-v3 | C | `RequesterPicker.tsx` → on-behalf selector | `/requests` (`onBehalfOf`), `/admin/users` | 07 | `request-on-behalf.spec.ts` |
| 17 | settings-v4 | D | `pages/SettingsPage.tsx`, `SettingsSection.tsx` → settings shell and rail | `/admin/status`, `/admin/job-runs` | 10 | `settings-roles.spec.ts`, `status.spec.ts` |
| 18 | editor-v3 | D | `LibraryConnections.tsx`, `IntegrationCard.tsx` → library connection editor | `/admin/library-connections[/{slug}][/test]` | 10 | `library-connections.spec.ts` |
| 19 | metadata-v3 | D | `ProviderIntegrations.tsx`, `IgdbClientId.tsx` → metadata providers | `/admin/settings/igdb`, `/admin/secrets` | 10 | `settings-secrets.spec.ts` |
| 20 | delivery-v3 | D | `ProviderIntegrations.tsx` (Apprise) → delivery section | `/admin/secrets` (gateway key) | 10 | `settings-secrets.spec.ts` |
| 21 | auth-v3 | D | `AuthenticationSettings.tsx` → authentication tabs | `/admin/settings/authentication[...]` | 11 | `authentication-settings.spec.ts` |
| 22 | users-v3 | D | `SettingsPage.tsx` (Users) → users table | `/admin/users`, `/admin/users/{id}/role`, `/admin/settings/people` | 11 | `people-policy.spec.ts`, `people-local-admin.spec.ts` |
| 23 | approvals-v4 | D | `ApprovalPolicy.tsx` → approval policy and grants | `/admin/settings/approvals`; extension: grants and effective preview | 12 | `approvals.spec.ts` |
| 24 | credentials-v3 | D | `SecretField.tsx`, `SecretsReview.tsx` → stored credentials | `/admin/secrets[/{name}]` | 10 | `settings-secrets.spec.ts` |
| 25 | activity-v3 | E | `SettingsPage.tsx` status, `opstatus` → Activity | `/admin/status`, `/admin/job-runs`, `/admin/sources/{source}/sync` | 13 | `status.spec.ts` |
| 26 | matches-v4 | E | `MatchSuggestions.tsx` → match investigation | `/admin/match-suggestions[...]`; extension: enriched evidence, affected-request preview | 13 | extension tests |
| 27 | logs-v3 | E | `pages/LogsPage.tsx`, `ServerLogs.tsx`, `DevelopmentLogs.tsx`, `DiagnosticsTokens.tsx` → Logs | `/admin/logs`, `/admin/development-logs`, `/admin/diagnostics-tokens[/{id}]` | 13 | `server-logs`, `development-logs`, `diagnostics-tokens` |
| 28 | signin-v3 | F | `SignInPage.tsx`, `AuthScreen.tsx`, `authCard.tsx`, `LocalSignInForm.tsx` → sign-in | `/auth/options`, `/auth/login`, `/auth/local/login` | 14 | `signin-screen`, `local-signin` |
| 29 | password-v1 | F | `pages/ChangePasswordPage.tsx`, `passwordRules.ts` → forced password change | `/auth/local/password` | 14 | `admin-recovery.spec.ts` |
| 30 | get-started-v3 | F | `pages/GetStartedPage.tsx` → Get started checklist | `/admin/checklist[/dismiss]` | 14 | `setup.spec.ts` |
| 31 | account-v3 | F | none → account page | `/auth/me`; extension: account display preferences | 14 | extension tests |
| 32 | states-v3 | A, F | none → shared state components (error, expired, 403, 404, stale, rate limit, empty, skeleton, uncertain mutation) | all | 03 | a11y, state tests |

Cross-cutting: Foundation tokens, shell, and controls (ticket 01, 02) cover all 32 areas. QA and release gates (ticket 15) cover responsive viewports, axe, keyboard, and reduced motion.

## Status at ticket 15 (2026-11-30)

Ticket status is taken from each ticket's `Status:` line. `done` means every criterion is ticked with its verification. `needs-review` means built and tested in part, with the open items named in the ticket. "Open" lists what the ticket still lacks.

| # | Area | Ticket | Status | Open |
|---|---|---|---|---|
| 1 | v5 Home | 04 | needs-review | none beyond ticket 04 |
| 2 | search-v2 | 04 | needs-review | none beyond ticket 04 |
| 3 | movie-v4 | 04 | needs-review | trailer and cast-portrait rules |
| 4 | tv-v2 | 04 | needs-review | trailer and cast-portrait rules |
| 5 | album-v6 | 04 | needs-review | none beyond ticket 04 |
| 6 | song-v4 | 04 | needs-review | songs are not listed in the library, so no library details dialog |
| 7 | game-v5 | 04 | needs-review | none beyond ticket 04 |
| 8 | audiobook-v3 | 04 | needs-review | none beyond ticket 04 |
| 9 | library-v6 | 05 | needs-review | display preferences beyond order (grid or list, sort per shelf) |
| 10 | library-details-v3 | 06 | needs-review | multi-source grouping (an enhancement needing a product decision) |
| 11 | requests-v4 | 07 | needs-review | the detail page adapting to every media type is not verified |
| 12 | request-detail-v3 | 07 | needs-review | season-coverage rule not verified |
| 13 | issues-v3 | 08 | needs-review | ledger history and status notes not verified |
| 14 | report-v3 | 08 | needs-review | the ticket's 400 field-error wording is withdrawn; the contract's 422 applies |
| 15 | notifications-v3 | 09 | needs-review | typed categories and artwork need a stored notification type |
| 16 | on-behalf-v3 | 07 | needs-review | see row 12 |
| 17 | settings-v4 | 10 | needs-review | provider deep links; the secondary rail's General, Requests and Notifications groups |
| 18 | editor-v3 | 10 | needs-review | none beyond ticket 10 |
| 19 | metadata-v3 | 10 | needs-review | provider deep links |
| 20 | delivery-v3 | 10 | needs-review | Apprise and delivery states not checked against the reference |
| 21 | auth-v3 | 11 | needs-review | provider-configuration structure within the OpenID Connect tab |
| 22 | users-v3 | 11 | needs-review | role guide link and avatars left out on purpose |
| 23 | approvals-v4 | 12 | done | none |
| 24 | credentials-v3 | 10 | needs-review | encryption-recovery screen (wording only) |
| 25 | activity-v3 | 13 | needs-review | none beyond ticket 13 |
| 26 | matches-v4 | 13 | needs-review | media-specific comparison fields |
| 27 | logs-v3 | 13 | needs-review | none beyond ticket 13 |
| 28 | signin-v3 | 14 | needs-review | licensed sign-in background asset |
| 29 | password-v1 | 14 | needs-review | none beyond ticket 14 |
| 30 | get-started-v3 | 14 | needs-review | none beyond ticket 14 |
| 31 | account-v3 | 14 | needs-review | effective approval (needs an endpoint) |
| 32 | states-v3 | 03 | needs-review | partial state on Settings; reconciled-success path in uncertain saves |

Only area 23 is `done`. Ticket 01 (foundation) is `needs-review`: Button, Field, Badge, Notice and Dialog exist; IconButton, Switch, Panel and Artwork do not. Ticket 02 (shell) is `needs-review`: the skip link and the Logs rail are missing.
