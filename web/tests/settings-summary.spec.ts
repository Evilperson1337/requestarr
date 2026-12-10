import { expect, test } from './contract'
import { fallback } from './api-defaults'
import { capabilitiesFor } from './capabilities'

// Each integration page says how many of its services are set up, and how many syncs are failing.
test('each integration page summarises what is configured, and the failing syncs', async ({ page }) => {
    const run = { sourceId: 'source-1', trigger: 'schedule', id: 'r1', status: 'failed', startedAt: '2026-11-30T12:00:00Z', finishedAt: '2026-11-30T12:01:00Z', error: 'library unreachable' }
    await page.route('**/api/v1/**', route => {
        const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'superuser', email: 'a@example.test', displayName: 'Admin' }, capabilities: capabilitiesFor('superuser'), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path === '/admin/status') return route.fulfill({ json: {
            providers: [{ key: 'tmdb', name: 'TMDB', configured: true }, { key: 'musicbrainz', name: 'MusicBrainz', configured: false }, { key: 'igdb', name: 'IGDB', configured: false }, { key: 'apprise', name: 'Apprise', configured: true }],
            sources: [
                { slug: 'jellyfin', name: 'Jellyfin', configured: true, lastRun: run, lastSuccessAt: null, lastSnapshotAt: null, lastError: 'library unreachable' },
                { slug: 'plex', name: 'Plex', configured: false, lastRun: null, lastSuccessAt: null, lastSnapshotAt: null, lastError: '' },
            ],
            recentErrors: [],
        } })
        if (path === '/admin/library-connections') return route.fulfill({ json: { connections: [] } })
        if (path === '/admin/secrets') return route.fulfill({ json: { enabled: true, secrets: [] } })
        if (path === '/admin/job-runs') return route.fulfill({ json: { sources: [] } })
        if (path === '/admin/users') return route.fulfill({ json: { users: [], rolesFromGroups: false } })
        if (path === '/admin/match-suggestions') return route.fulfill({ json: { items: [] } })
        return fallback(route)
    })
    await page.goto('/settings?tab=libraries')
    await expect(page.getByText('1 of 2 configured · 1 sync issue')).toBeVisible()
    await expect(page.getByText('1 sync issue')).toBeVisible()
    await page.goto('/settings?tab=metadata')
    await expect(page.getByText('1 of 2 configured · 1 built-in')).toBeVisible()
    await page.goto('/settings?tab=notifications')
    await expect(page.getByText('1 of 1 configured')).toBeVisible()
})
