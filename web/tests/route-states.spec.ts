import { expect, test, type Page } from './contract'
import { fallback } from './api-defaults'
import { capabilitiesFor } from './capabilities'
import { mockSuperuser } from './superuser-mock'

// States-v3 (T-1, T-2): an unknown page says so, a page the role cannot use says so,
// and a Users list the server refuses says so instead of loading forever.

async function signInAs(page: Page, role: string) {
    await page.route('**/api/v1/**', route => {
        const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u2', role, displayName: 'Person' }, capabilities: capabilitiesFor(role), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        return fallback(route)
    })
}

test('an unknown address says the page was not found rather than showing the Home search', async ({ page }) => {
    await mockSuperuser(page)
    await page.goto('/no-such-page')
    await expect(page.getByRole('alert').filter({ hasText: 'Not Found' })).toBeVisible()
    await expect(page.getByPlaceholder('Search or paste a link…')).toHaveCount(0)
})

test('a requester who opens Settings sees that the role cannot use it, not Notifications', async ({ page }) => {
    await signInAs(page, 'requester')
    await page.goto('/settings')
    await expect(page.getByRole('alert').filter({ hasText: 'You Don’t Have Access to This' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Notifications' })).toHaveCount(0)
})

test('a Users list the server refuses says the person has no access, not that it is loading', async ({ page }) => {
    await mockSuperuser(page)
    await page.route('**/api/v1/admin/users', route => route.fulfill({ status: 403, json: { error: { code: 'forbidden', message: 'no', requestId: 'r' } } }))
    await page.goto('/settings?tab=users')
    await expect(page.getByRole('alert').filter({ hasText: 'You don’t have access to users' })).toBeVisible()
    await expect(page.getByText('Loading users…')).toHaveCount(0)
})

test('a rate-limited Requests load says how long to wait and hides the raw server message and request id', async ({ page }) => {
    await mockSuperuser(page)
    await page.route('**/api/v1/requests**', route => route.fulfill({ status: 429, headers: { 'Retry-After': '30' }, json: { error: { code: 'rate_limited', message: 'slow down', requestId: 'r9' } } }))
    await page.goto('/requests')
    const alert = page.getByRole('alert').filter({ hasText: 'Too Many Requests' })
    await expect(alert).toContainText('Wait 30 seconds')
    await expect(alert).not.toContainText('request r9')
    await expect(alert.getByRole('button', { name: 'Try Again' })).toBeDisabled()
})

test('a failed sync is named as a callout under Library Synchronization, and its Run details opens the run', async ({ page }) => {
    await mockSuperuser(page)
    const run = { sourceId: 'source-1', id: 'run-1', status: 'failed', trigger: 'schedule', startedAt: '2026-11-30T07:15:00Z', finishedAt: '2026-11-30T07:15:18Z', error: 'Connection timed out while reading library.' }
    await page.route('**/api/v1/admin/status', route => route.fulfill({ json: { providers: [], sources: [], recentErrors: [{ source: 'RomM', run }] } }))
    await page.goto('/settings?tab=activity')
    const callout = page.getByRole('note').filter({ hasText: 'RomM · Last sync failed' })
    await expect(callout).toContainText('Connection timed out while reading library.')
    await expect(page.getByRole('heading', { name: 'Recent Errors' })).toHaveCount(0)
    await callout.getByRole('button', { name: 'Run Details' }).click()
    await expect(page.getByRole('heading', { name: 'Sync Run Details' })).toBeVisible()
})

test('a library whose last sync failed shows a callout with its last success, and offers Retry sync', async ({ page }) => {
    await mockSuperuser(page)
    const run = { sourceId: 'source-1', id: 'run-2', status: 'failed', trigger: 'schedule', startedAt: '2026-11-30T07:15:00Z', finishedAt: '2026-11-30T07:15:18Z', error: 'library unreachable' }
    const connection = { slug: 'jellyfin', name: 'Jellyfin', url: 'http://jellyfin.test:8096', urlFromEnvironment: false, urlEnv: 'REQUESTARR_JELLYFIN_URL', saved: true, takesUsername: false, username: '', active: true, missing: [], credentials: [] }
    const source = { slug: 'jellyfin', name: 'Jellyfin', configured: true, lastRun: run, lastSuccessAt: '2026-11-29T04:15:00Z', lastSnapshotAt: null, lastError: 'library unreachable' }
    await page.route('**/api/v1/admin/status', route => route.fulfill({ json: { providers: [], sources: [source], recentErrors: [{ source: 'Jellyfin', run }] } }))
    await page.route('**/api/v1/admin/library-connections', route => route.fulfill({ json: { connections: [connection] } }))
    await page.goto('/settings?tab=libraries')
    const callout = page.getByRole('note').filter({ hasText: 'Last sync failed' })
    await expect(callout).toContainText('Last success:')
    await expect(callout.getByRole('link', { name: 'View details' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Retry sync Jellyfin' })).toBeVisible()
})

test('integration summaries count configurable providers and built-in ones apart, and link from Media Libraries to sync activity', async ({ page }) => {
    await mockSuperuser(page)
    const run = { sourceId: 'source-1', id: 'run-3', status: 'failed', trigger: 'manual', startedAt: '2026-11-30T07:15:00Z', finishedAt: null, error: 'timed out' }
    const source = { slug: 'jellyfin', name: 'Jellyfin', configured: true, lastRun: run, lastSuccessAt: null, lastSnapshotAt: null, lastError: 'timed out' }
    const providers = [{ key: 'tmdb', name: 'TMDB', configured: true }, { key: 'igdb', name: 'IGDB', configured: false }, { key: 'musicbrainz', name: 'MusicBrainz', configured: true }, { key: 'apprise', name: 'Apprise', configured: false }]
    await page.route('**/api/v1/admin/status', route => route.fulfill({ json: { providers, sources: [source], recentErrors: [] } }))
    await page.goto('/settings?tab=metadata')
    await expect(page.getByText('1 of 2 Configured · 1 Built-In')).toBeVisible()
    await page.goto('/settings?tab=libraries')
    await expect(page.getByText('1 Sync Issue')).toBeVisible()
    await page.getByRole('link', { name: 'View sync activity' }).click()
    await expect(page.getByRole('heading', { name: 'Library Synchronization' })).toBeVisible()
})

test('Apprise shows where its server address comes from, with its documentation link', async ({ page }) => {
    await mockSuperuser(page)
    await page.route('**/api/v1/admin/status', route => route.fulfill({ json: { providers: [{ key: 'apprise', name: 'Apprise', configured: false }], sources: [], recentErrors: [] } }))
    await page.route('**/api/v1/admin/settings/apprise', route => route.fulfill({ json: { url: 'https://apprise.example.test', username: '', urlFromEnvironment: true, usernameFromEnvironment: false, keyFromEnvironment: false, passwordFromEnvironment: false, keyConfigured: false, passwordConfigured: false, keyUnreadable: false, passwordUnreadable: false, secretsEnabled: true, configured: false, richAvailable: false, richEnabled: false, disabledEvents: [] } }))
    await page.goto('/settings?tab=notifications')
    const card = page.getByRole('listitem').filter({ hasText: 'Apprise' })
    await expect(card.getByRole('link', { name: 'Apprise documentation' })).toHaveAttribute('href', 'https://github.com/caronc/apprise')
    await card.getByRole('button', { name: 'Set Up' }).click()
    const dialog = page.getByRole('dialog', { name: 'Configure Apprise' })
    await expect(dialog).toContainText('REQUESTARR_APPRISE_URL')
    await expect(dialog.getByLabel('Apprise API address')).toBeDisabled()
})

test('a stored secret shows that it is stored beside its name', async ({ page }) => {
    await mockSuperuser(page)
    await page.route('**/api/v1/admin/secrets', route => route.fulfill({ json: { enabled: true, secrets: [{ name: 'tmdb_read_token', label: 'TMDB read token', envVar: 'X', configured: true, source: 'stored', unreadable: false, pendingRestart: false }] } }))
    await page.goto('/settings?tab=metadata')
    await page.getByRole('listitem').filter({ hasText: 'TMDB' }).getByRole('button', { name: /^(Set Up|Configure)$/ }).first().click()
    await expect(page.locator('.secretStored').filter({ hasText: 'Stored credential' }).first()).toBeVisible()
    await expect(page.getByRole('button', { name: 'Clear Stored Credential' }).first()).toBeVisible()
})

test('a failed Activity refresh keeps the last status, says so, and locks the sync controls until a refresh works', async ({ page }) => {
    await mockSuperuser(page)
    const source = { slug: 'jellyfin', name: 'Jellyfin', configured: true, lastRun: null, lastSuccessAt: null, lastSnapshotAt: null, lastError: '' }
    let failing = false
    await page.route('**/api/v1/admin/status', route => {
        if (!failing) return route.fulfill({ json: { providers: [], sources: [source], recentErrors: [] } })
        return route.fulfill({ status: 500, json: { error: { code: 'internal', message: 'boom', requestId: 'r' } } })
    })
    await page.route('**/api/v1/admin/library-connections', route => route.fulfill({ json: { connections: [{ slug: 'jellyfin', name: 'Jellyfin', url: 'http://j.test', urlFromEnvironment: false, urlEnv: 'X', saved: true, takesUsername: false, username: '', active: true, missing: [], credentials: [] }] } }))
    await page.goto('/settings?tab=activity')
    await expect(page.getByRole('heading', { name: 'Library Synchronization' })).toBeVisible()
    failing = true
    await page.getByRole('button', { name: 'Refresh', exact: true }).click()
    await expect(page.getByRole('alert').filter({ hasText: 'Could not refresh operational status' })).toBeVisible()
    await expect(page.locator('.activitySources').getByRole('button', { name: 'Sync Now' })).toBeDisabled()
})
