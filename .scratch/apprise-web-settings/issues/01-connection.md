# 01: Configure the Apprise connection

**What to build:** A Superuser can configure the Apprise API address, configuration key and optional API username and password from Settings. The running global notification route uses saved changes without a restart. Existing installations retain their environment overrides, and Settings identifies values managed by the environment. The flow remains usable when configuration is incomplete or a Stored secret is unreadable.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] A Superuser can save, replace and clear applicable connection values in Settings, with clear confirmation when a change is saved and applied or when applying it fails.
- [ ] Key-only and username/password authentication work for normal notification delivery; existing environment-configured installations continue working and environment values take precedence.
- [ ] Stored values survive restart; changes apply at runtime without interrupting queued notifications or replacing a working configuration when reload fails.
- [ ] The Apprise API address uses HTTPS except for HTTP hosts permitted by the approved private-network policy. Validation protects the actual network connection and redirects consistently for delivery and connection checks.
- [ ] Credentials use encrypted storage and do not appear in API responses, logs, audit events, browser storage or browser URLs. Configuration changes are audited without credential values.
- [ ] Incomplete or unreadable stored configuration leaves Requestarr and Settings reachable, with a useful explanation.
- [ ] The API contract, role and CSRF checks, adapter fixtures, persistence and restart coverage, failure paths, and keyboard and narrow-screen behavior cover the completed flow.

