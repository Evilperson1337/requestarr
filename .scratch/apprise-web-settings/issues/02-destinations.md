# 02: Manage Apprise destinations

**What to build:** A Superuser can add and remove Apprise service URLs from the existing global route in Settings. Existing destinations and other configuration are preserved, and the UI refuses changes it cannot safely preserve. Destinations are shown in a way that makes them identifiable without disclosing their credentials.

**Blocked by:** 01 — Configure the Apprise connection.

**Status:** ready-for-agent

- [ ] A Superuser can view redacted destination information, add a service URL and remove a destination without silently discarding other destinations or configuration.
- [ ] If the route changed after it was loaded, saving reports a conflict and requires a reload. Documentation states that another client can still change the route between the check and the save.
- [ ] Unsupported formats or upstream modes are left unchanged and explained; upstream authentication failures, timeouts and ambiguous saves do not report success.
- [ ] Destination credentials are not exposed in logs, audit events, browser storage, returned browser URLs or raw upstream responses. Mutations are audited without secret values.
- [ ] The API contract, Superuser authorization and CSRF checks, deterministic upstream fixtures, failure paths, preservation and conflict behavior, and accessible phone and keyboard flows are covered by tests.

