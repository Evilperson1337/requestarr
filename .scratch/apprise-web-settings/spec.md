# Apprise configuration in Settings

Status: ready-for-agent

## Problem Statement

A Superuser cannot configure the global Apprise notification route entirely in Requestarr. The Apprise API address must be supplied through the environment, the configuration key is entered separately, and destinations must be managed through Apprise itself. This makes initial setup and later maintenance harder and obscures which values are active.

## Solution

Provide a Settings flow for the Apprise API address, configuration key, optional API username and password, and destination service URLs. The flow preserves existing destinations, supports existing environment overrides, and offers an explicit test notification. Settings explains configuration, connection, and conflict problems without exposing credentials or silently replacing existing configuration.

## User Stories

1. As a Superuser, I want to enter the Apprise API address in Settings, so that I can configure Requestarr without editing environment variables.
2. As a Superuser, I want to enter the configuration key in Settings, so that Requestarr sends through my existing global route.
3. As a Superuser, I want to use an existing environment-managed address or key, so that an upgrade does not break an existing installation.
4. As a Superuser, I want Settings to identify each environment-managed value, so that I know where to change it.
5. As a Superuser, I want saved connection changes to apply without restarting Requestarr, so that I can finish setup in the portal.
6. As a Superuser, I want to configure key-only access, so that an Apprise API without Basic authentication works.
7. As a Superuser, I want to configure an API username and password, so that an Apprise API requiring Basic authentication works.
8. As a Superuser, I want to replace or clear stored credentials without seeing their existing values, so that I can maintain access safely.
9. As a Superuser, I want a clear explanation when stored secrets are unavailable or unreadable, so that I can restore the Master key or enter them again.
10. As a Superuser, I want incomplete settings to remain editable, so that a missing value cannot lock me out of the setup page.
11. As a Superuser, I want to add an Apprise service URL, so that I can configure a notification destination without leaving Requestarr.
12. As a Superuser, I want to see enough redacted information to identify configured destinations, so that I can manage them without exposing their credentials.
13. As a Superuser, I want to remove a destination, so that it no longer receives notifications from the global route.
14. As a Superuser, I want existing destinations preserved when I edit the route, so that setup does not silently interrupt another destination.
15. As a Superuser, I want an unsupported configuration to remain untouched with an explanation, so that Requestarr does not discard settings it cannot preserve.
16. As a Superuser, I want to be told when another client has changed the route since I loaded it, so that I can reload before saving.
17. As a Superuser, I want the remaining concurrent-edit limitation documented, so that I understand that a change between the check and save can still be overwritten.
18. As a Superuser, I want to send a test notification explicitly, so that I can check real delivery through the saved route.
19. As a Superuser, I want confirmed success, confirmed failure, and uncertain delivery described accurately, so that I know whether to investigate or retry.
20. As a Superuser, I want uncertain test sends not to retry automatically, so that an unclear upstream response does not cause an unsolicited duplicate.
21. As a Superuser, I want connection errors and upstream authentication failures explained without revealing secrets, so that I can correct the setup.
22. As a Superuser, I want to use an allowed private-network HTTP address, so that I can connect to an Apprise API on my network.
23. As a Superuser, I want public Apprise addresses to use HTTPS, so that credentials are protected in transit.
24. As a Superuser, I want the editor to work with a keyboard and at phone width, so that setup is accessible.
25. As an Admin, Requester, or Viewer, I want restricted configuration actions refused, so that only a Superuser can change notification delivery.
26. As an operator, I want configuration changes recorded without credential values, so that changes are auditable without leaking secrets.
27. As an operator, I want a failed reload to retain the previous running configuration and report the problem, so that a save is not falsely reported as applied.
28. As an operator, I want existing queued notifications and the global delivery worker to continue behaving as before, so that configuring Apprise does not lose notification events.
29. As a Subscriber, I want my native inbox behavior unchanged, so that the global Apprise route does not change who receives in-app notifications.
30. As an operator, I want setup instructions and environment precedence documented, so that I can deploy and maintain the integration.

## Implementation Decisions

- D051 is the authority for this change and amends the environment-only Apprise address decisions. The existing global route remains global; native notification behavior is unchanged.
- Keep environment values as overrides. Identify environment ownership in Settings and retain compatible behavior for existing installations.
- Support Apprise service URLs, key-only access, and optional Basic authentication. Treat configuration keys, API passwords, and destination URLs as credentials; never log them or place them in browser storage. Retain the existing encrypted Stored secret and Master key model.
- A Superuser manages the connection and destinations. Mutations and test sends require CSRF protection, bounded request bodies, and value-free audit events.
- Use existing application settings, secret resolution, and provider snapshot seams where they fit. Resolve configuration at startup and on change; apply only a successfully rebuilt configuration. A missing or unreadable stored credential must leave Settings reachable.
- Preserve the selected existing route. Refuse an edit when an upstream configuration cannot be round-tripped safely. Compare the loaded route with the current route before saving and require reload when a conflict is detected. Document that this comparison and save are not atomic.
- Apply the approved private-network exception to the Apprise API connection. Validate destinations at the actual network boundary as well as at input, disable unsafe redirects, bound timeouts and response sizes, and supply a User-Agent.
- Test delivery is an explicit single action through the saved route. It is separate from normal notification events and must not automatically retry an ambiguous send.
- Update the API contract before implementation, then update Settings and operator documentation. Migration changes, if necessary, are append-only.

## Testing Decisions

- Prefer observable behavior at the highest practical seam: drive the real Settings HTTP endpoints and service with a deterministic fake Apprise API, and exercise the browser flow against contract-checked responses. Assert outcomes and side effects rather than private implementation details.
- Reuse the existing connection-service draft tests and encrypted connection/credential integration tests as prior art for validation, persistence, environment precedence, and failure handling. Use the existing Apprise client tests as prior art for bounded requests and redirect rejection.
- Cover unauthorized, Viewer, Requester, Admin, and Superuser access, plus CSRF on mutations. Verify environment overrides, incomplete settings, encrypted storage, unreadable secrets, boot, immediate reload, failed reload, and value-free audit records.
- Exercise private-network and HTTPS rules at the actual dial boundary, including DNS results and redirects. Test Basic and key-only authentication, upstream failures and timeouts, route preservation, unsupported formats, conflicts, and the documented race limitation.
- Exercise a single test send for confirmed success, failure, and uncertain outcomes, ensuring no automatic retry or normal inbox event. Check keyboard operation and narrow-screen usability.
- Run the repository's required checks, including provider failure-path and relevant PostgreSQL integration tests. Record a real Apprise delivery check separately if a live service is available; deterministic fixtures do not prove live delivery.

## Out of Scope

- Installing or operating an Apprise API server.
- Replacing Apprise with destination-specific adapters or building guided forms for individual services.
- Per-user external routes or changes to native inbox subscriptions.
- Exactly-once external notification delivery or an atomic cross-client Apprise configuration save.

## Further Notes

The existing local implementation tickets are ordered by their blocking edges. They may need refinement when the upstream configuration format and safe preservation strategy are implemented. The user-facing documentation must state that a change by another Apprise client between the conflict check and save can still be overwritten.
