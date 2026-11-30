# 11 Authentication settings and users (WS D: auth-v3, users-v3)

Status: ready-for-agent

## What to build
- Authentication tabs: OIDC, Provider, Mapping, Local administrator. The draft is shared across OIDC and mappings. Discovery is not full authentication.
- Group-to-role mapping only. No direct OIDC approval rules.
- Local administrator: recovery password shown once, session revocation, changes only the current local administrator's password.
- Users: server `roleChoices`, protected local administrator and current user, role source indicator, a confirmation that revokes sessions. New users default to Viewer or Requester per the server setting.

## Rules
- Lockout prevention is enforced server-side. The UI only explains.
- Environment-managed OIDC is read-only.
- Clear entered secrets after submission or test, as the existing contract does.

## Acceptance criteria
- [ ] Playwright: `authentication-settings.spec.ts`, `people-policy.spec.ts`, `people-local-admin.spec.ts`, `settings-roles.spec.ts` pass.
- [ ] Go: last superuser cannot be demoted (409 `last_superuser`); role change revokes that user's sessions.
- [ ] Gates as in ticket 01.

## Comments
