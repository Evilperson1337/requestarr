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
