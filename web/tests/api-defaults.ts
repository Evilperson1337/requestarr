import type { Route } from './contract'

// The smallest body api/openapi.yaml allows for each read a page makes on load, so a
// test mocks only the endpoints it is about and the rest answer as an empty instance.
// Any other request gets the server's own 404 shape.
const emptyBodies: Record<string, unknown> = {
    '/account/preferences': { libraryShelves: [] },
    '/admin/checklist': { items: [], dismissed: false, visible: false },
    '/admin/diagnostics-tokens': { tokens: [], maxActive: 5 },
    '/admin/job-runs': { sources: [] },
    '/admin/library-connections': { connections: [] },
    '/admin/match-suggestions': { items: [] },
    '/admin/secrets': { enabled: false, secrets: [] },
    '/admin/settings/approval-grants': { revision: 0, grantableRoles: [], grants: [] },
    '/admin/settings/apprise': { url: '', username: '', urlFromEnvironment: false, usernameFromEnvironment: false, keyFromEnvironment: false, passwordFromEnvironment: false, keyConfigured: false, passwordConfigured: false, keyUnreadable: false, passwordUnreadable: false, secretsEnabled: false, configured: false, richAvailable: false, richEnabled: false, disabledEvents: [] },
    '/admin/settings/approvals': { autoApproveTypes: [] },
    '/admin/settings/people': { defaultRole: 'viewer' },
    '/admin/status': { providers: [], sources: [], recentErrors: [] },
    '/admin/users': { users: [], rolesFromGroups: false },
    '/auth/options': { oidcEnabled: false, providerName: '' },
    '/issues': { items: [], nextCursor: null },
    '/issues/summary': { open: 0 },
    '/library/items': { items: [], nextCursor: null, total: 0 },
    '/library/recent': { items: [] },
    '/notifications': { items: [], asOf: '2026-01-01T00:00:00Z' },
    '/notifications/summary': { unread: 0 },
    '/requests': { items: [], nextCursor: null },
    '/requests/summary': { requested: 0 },
    '/search/types': { types: [] },
}

export function emptyResponse(route: Route) {
    const request = route.request()
    const path = new URL(request.url()).pathname.replace('/api/v1', '')
    const body = request.method() === 'GET' ? emptyBodies[path] : undefined
    return body === undefined
        ? { status: 404, json: { error: { code: 'not_found', message: `unmocked ${request.method()} ${path}`, requestId: 'req-test' } } }
        : { json: body }
}

export const fallback = (route: Route) => route.fulfill(emptyResponse(route))
