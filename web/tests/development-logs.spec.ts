import { expect, test, type Page, type Route } from './contract'
import { fallback } from './api-defaults'
import type { DevelopmentLogEntry } from '../src/api'
import { capabilitiesFor } from './capabilities'

const record: DevelopmentLogEntry = {
    seq: 1, time: '2026-10-27T12:00:00Z', target: 'igdb', stage: 'oauth',
    outcome: 'failure', code: 'http_status', httpStatus: 401, durationMs: 24,
}

async function mock(page: Page, options: { enabled?: boolean; role?: string; statusCode?: number } = {}) {
    const state = {
        calls: [] as string[], entries: [] as DevelopmentLogEntry[], logStatus: 200,
        logs: null as ((route: Route) => Promise<void>) | null,
        status: null as ((route: Route) => Promise<void>) | null,
    }
    await page.route('**/api/v1/**', async route => {
        const request = route.request()
        const path = new URL(request.url()).pathname.replace('/api/v1', '')
        state.calls.push(`${request.method()} ${path}`)
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'admin-1', role: options.role ?? 'superuser', displayName: 'Test admin', email: 'admin@example.test' }, capabilities: capabilitiesFor(options.role ?? 'superuser'), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path === '/auth/logout') return route.fulfill({ status: 204 })
        if (path === '/admin/status') {
            if (state.status) return state.status(route)
            return route.fulfill(options.statusCode ? { status: options.statusCode, json: { error: { code: 'status_unavailable', message: 'status unavailable', requestId: 'req-test' } } } : { json: { providers: [{ key: 'tmdb', name: 'TMDB', configured: true }], sources: [{ slug: 'jellyfin', name: 'Jellyfin', configured: true, lastRun: null, lastSuccessAt: null, lastSnapshotAt: null, lastError: '' }], recentErrors: [], ...(options.enabled ? { developmentLogsEnabled: true } : {}) } })
        }
        if (path === '/admin/development-logs') {
            if (state.logs) return state.logs(route)
            return route.fulfill({ status: state.logStatus, json: state.logStatus === 200 ? { entries: state.entries, capacity: 200 } : { error: { code: 'private_error', message: 'RAW_ERROR_SECRET_MUST_NOT_RENDER', requestId: 'req-test' } } })
        }
        if (path === '/admin/job-runs') return route.fulfill({ json: { sources: [] } })
        if (path === '/admin/users') return route.fulfill({ json: { users: [], rolesFromGroups: false } })
        if (path === '/admin/match-suggestions') return route.fulfill({ json: { items: [] } })
        if (path === '/admin/secrets') return route.fulfill({ json: { enabled: false, secrets: [] } })
        if (path === '/admin/library-connections') return route.fulfill({ json: { connections: [{ slug: 'jellyfin', name: 'Jellyfin', url: 'https://jf.example.test', urlFromEnvironment: false, urlEnv: 'REQUESTARR_JELLYFIN_URL', saved: true, takesUsername: false, username: '', active: true, missing: [], credentials: [] }] } })
        if (path === '/notifications') return route.fulfill({ json: { items: [], asOf: '2026-01-01T00:00:00Z' } })
        return fallback(route)
    })
    return state
}

// Diagnostics live under Settings > Activity.
async function activity(page: Page) { await page.getByRole('button', { name: 'Activity', exact: true }).click() }
async function tab(page: Page, name: string) { await page.getByRole('button', { name, exact: true }).click() }

const summary = (page: Page) => page.locator('summary').filter({ hasText: 'Development Connection Logs' })
const logCalls = (calls: string[]) => calls.filter(call => call === 'GET /admin/development-logs')

for (const status of [401, 403]) {
    for (const action of ['sync', 'role', 'suggestions', 'review', 'secret', 'clear secret', 'secret status']) {
        test(`Settings ${action} authorization loss ${status} clears loaded diagnostics`, async ({ page }) => {
            const state = await mock(page, { enabled: true })
            state.entries = [record]
            let fail = false
            let releaseStatus!: () => void
            const statusGate = new Promise<void>(resolve => { releaseStatus = resolve })
            await page.route('**/api/v1/admin/**', async route => {
                const path = new URL(route.request().url()).pathname.replace('/api/v1/admin/', '')
                const denied = () => route.fulfill({ status, json: { error: { code: 'unauthorized', message: 'Authorization lost', requestId: 'req-test' } } })
                if (path === 'sources/jellyfin/sync' || path === 'users/other/role') return denied()
                if (path === 'users') return route.fulfill({ json: { users: [{ id: 'other', email: 'other@example.test', displayName: 'Other user', role: 'viewer', builtin: false, canRequest: false, roleFromGroups: false, roleChoices: ['viewer', 'requester'], createdAt: '2026-01-01T00:00:00Z' }], rolesFromGroups: false } })
                if (path === 'match-suggestions' && fail) return denied()
                if (path === 'match-suggestions') return route.fulfill({ json: { items: [{ id: 'candidate', catalogItemId: 'catalog-1', catalogTitle: 'Test movie', catalogYear: 2026, inventoryTitle: 'Test movie', inventoryYear: 2026, mediaType: 'movie', platformKey: '', sourceName: 'Test library', sourceItemId: 'item-1', confidence: 'title_year', reason: 'Title and year match', observedAt: '2026-01-01T00:00:00Z' }] } })
                if (path === 'match-suggestions/candidate' && route.request().method() === 'GET') return route.fulfill({ json: { suggestion: { id: 'candidate', status: 'pending', confidence: 'title_year', reason: 'Title and year match', observedAt: '2026-11-01T00:00:00Z' }, catalog: { id: 'c', mediaType: 'movie', title: 'Test movie', year: 2001, provider: 'tmdb', providerId: '1', externalUrl: null, artwork: null }, library: { id: 'l', title: 'Test movie', year: 2001, platformKey: '', sourceName: 'Test library', sourceKind: 'plex', sourceItemId: 'x', externalUrl: null, externalIds: {}, artwork: null, provenance: { firstSeenAt: '2026-11-01T00:00:00Z', lastSeenAt: '2026-11-01T00:00:00Z' } }, comparisons: [], strongIdConflict: false, conflictFingerprint: null, affectedRequests: [] } })
                if (path === 'match-suggestions/candidate/accept') return denied()
                if (path === 'secrets/tmdb_read_token') return denied()
                if (path === 'secrets') {
                    if (action === 'secret status') { await statusGate; return denied() }
                    return route.fulfill({ json: { enabled: true, secrets: [{ name: 'tmdb_read_token', label: 'TMDB read token', envVar: 'REQUESTARR_TMDB_READ_TOKEN', source: 'stored', configured: true, unreadable: false, pendingRestart: false }] } })
                }
                return route.fallback()
            })
            await page.goto('/settings')
            await activity(page)
            await summary(page).click()
            await expect(page.getByRole('cell', { name: 'igdb', exact: true })).toBeVisible()
            fail = true
            if (action === 'sync') { await tab(page, 'Media Libraries'); await page.getByRole('button', { name: 'Sync Jellyfin now', exact: true }).click() }
            if (action === 'role') {
                await tab(page, 'Users')
                await page.getByRole('button', { name: 'Change role for Other user' }).click()
                const dialog = page.getByRole('dialog', { name: 'Change User Role' })
                await dialog.getByLabel('New Role').selectOption('requester')
                await dialog.getByRole('button', { name: 'Change Role', exact: true }).click()
            }
            if (action === 'suggestions') { await tab(page, 'Matches'); await page.getByRole('button', { name: 'Refresh Suggestions' }).click() }
            if (action === 'review') { await tab(page, 'Matches'); await page.getByRole('button', { name: 'Review Match for Test movie from Test library' }).click(); await page.getByRole('button', { name: 'Confirm match' }).click() }
            if (action === 'clear secret' || action === 'secret' || action === 'secret status') { await tab(page, 'Metadata Providers'); await page.getByRole('listitem').filter({ hasText: 'TMDB' }).getByRole('button', { name: /Configure|Set Up/ }).click() }
            if (action === 'clear secret') { page.once('dialog', dialog => void dialog.accept()); await page.getByRole('button', { name: 'Clear Stored Credential', exact: true }).click() }
            if (action === 'secret') {
                await page.getByLabel('TMDB read token', { exact: true }).fill('test-value')
                await page.getByRole('button', { name: 'Save TMDB Read Token', exact: true }).click()
            }
            releaseStatus()
            await expect(summary(page)).toHaveCount(0)
            await expect(page.getByRole('region', { name: 'Development connection records' })).toHaveCount(0)
            expect(logCalls(state.calls)).toHaveLength(1) // No diagnostic refresh observes the auth failure.
        })
    }

    test(`Settings child authorization loss ${status} cancels a pending log refresh`, async ({ page }) => {
        const state = await mock(page, { enabled: true })
        state.entries = [record]
        await page.goto('/settings')
        await activity(page)
        await summary(page).click()
        await expect(page.getByRole('cell', { name: 'igdb', exact: true })).toBeVisible()
        let release!: () => void
        const gate = new Promise<void>(resolve => { release = resolve })
        let aborted = false
        page.on('requestfailed', request => { if (request.url().endsWith('/admin/development-logs')) aborted = true })
        state.logs = async route => { await gate; await route.fulfill({ json: { entries: [record], capacity: 200 } }).catch(() => undefined) }
        await page.getByRole('button', { name: 'Refresh Logs' }).click()
        await expect.poll(() => logCalls(state.calls).length).toBe(2)
        await page.route('**/api/v1/admin/match-suggestions', route => route.fulfill({ status, json: { error: { code: 'unavailable', message: 'Authorization lost', requestId: 'req-test' } } }))
        await tab(page, 'Matches')
        await page.getByRole('button', { name: 'Refresh Suggestions' }).click()
        await expect(summary(page)).toHaveCount(0)
        await expect.poll(() => aborted).toBe(true)
        release()
        await expect(page.getByRole('region', { name: 'Development connection records' })).toHaveCount(0)
        expect(logCalls(state.calls)).toHaveLength(2)
    })

    test(`Settings authorization loss ${status} cancels a late capability response`, async ({ page }) => {
        const state = await mock(page, { enabled: true })
        let release!: () => void
        const gate = new Promise<void>(resolve => { release = resolve })
        state.status = async route => { await gate; await route.fulfill({ json: { developmentLogsEnabled: true, providers: [], sources: [], recentErrors: [] } }).catch(() => undefined) }
        let aborted = false
        page.on('requestfailed', request => { if (request.url().endsWith('/admin/status')) aborted = true })
        await page.goto('/settings')
        await activity(page)
        await expect.poll(() => state.calls.includes('GET /admin/status')).toBe(true)
        await tab(page, 'Matches')
        await expect(page.getByRole('button', { name: 'Refresh Suggestions' })).toBeEnabled()
        aborted = false // Ignore StrictMode's initial effect cleanup.
        await page.route('**/api/v1/admin/match-suggestions', route => route.fulfill({ status, json: { error: { code: 'unavailable', message: 'Authorization lost', requestId: 'req-test' } } }))
        await page.getByRole('button', { name: 'Refresh Suggestions' }).click()
        await expect.poll(() => aborted).toBe(true)
        release()
        await expect(summary(page)).toHaveCount(0)
        expect(logCalls(state.calls)).toHaveLength(0)
    })

    for (const path of ['job-runs', 'users']) {
        test(`Settings ${path} authorization loss ${status} clears diagnostics`, async ({ page }) => {
            const state = await mock(page, { enabled: true })
            state.entries = [record]
            let release!: () => void
            const gate = new Promise<void>(resolve => { release = resolve })
            await page.route(`**/api/v1/admin/${path}`, async route => {
                await gate
                await route.fulfill({ status, json: { error: { code: 'unavailable', message: 'Authorization lost', requestId: 'req-test' } } }).catch(() => undefined)
            })
            await page.goto('/settings')
            await activity(page)
            await summary(page).click()
            await expect(page.getByRole('cell', { name: 'igdb', exact: true })).toBeVisible()
            release()
            await expect(summary(page)).toHaveCount(0)
            await expect(page.getByRole('region', { name: 'Development connection records' })).toHaveCount(0)
            expect(logCalls(state.calls)).toHaveLength(1)
        })
    }
}

test('Settings non-authentication action failure keeps displayed diagnostics', async ({ page }) => {
    const state = await mock(page, { enabled: true })
    state.entries = [record]
    await page.goto('/settings')
    await activity(page)
    await summary(page).click()
    await expect(page.getByRole('cell', { name: 'igdb', exact: true })).toBeVisible()
    await page.route('**/api/v1/admin/match-suggestions', route => route.fulfill({ status: 503, json: { error: { code: 'unavailable', message: 'Service unavailable', requestId: 'req-test' } } }))
    await tab(page, 'Matches')
    await page.getByRole('button', { name: 'Refresh Suggestions' }).click()
    await expect(page.getByRole('alert')).toHaveText('Service unavailable (request req-test)')
    await activity(page)
    await expect(page.getByRole('cell', { name: 'igdb', exact: true })).toBeVisible()
    expect(logCalls(state.calls)).toHaveLength(1)
})

for (const path of ['/settings']) {
    for (const enabled of [undefined, false]) {
        test(`${path}: hidden when capability is ${enabled}`, async ({ page }) => {
            const state = await mock(page, { enabled })
            await page.goto(path)
            if (path === '/settings') await activity(page)
            await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
            await expect.poll(() => state.calls.includes('GET /admin/status')).toBe(true)
            await expect(summary(page)).toHaveCount(0)
            expect(logCalls(state.calls)).toHaveLength(0)
        })
    }
    test(`${path}: collapsed, manual empty/entries refresh, safe failure and retry`, async ({ page }) => {
        const state = await mock(page, { enabled: true })
        await page.goto(path)
        if (path === '/settings') await activity(page)
        await expect(summary(page)).toBeVisible()
        expect(logCalls(state.calls)).toHaveLength(0)
        expect(state.calls.filter(call => call === 'GET /admin/status').length).toBeLessThanOrEqual(2) // StrictMode may cancel its first read.
        await summary(page).focus()
        await page.keyboard.press('Enter')
        await expect(page.getByText('No connection diagnostics recorded yet.', { exact: false })).toBeVisible()
        state.entries = [record, { ...record, seq: 2, target: 'tmdb', stage: 'check', outcome: 'success', code: 'connected', httpStatus: undefined, durationMs: 0 }]
        await page.getByRole('button', { name: 'Refresh Logs' }).click()
        const rows = page.getByRole('region', { name: 'Development connection records' }).getByRole('row')
        await expect(rows).toHaveCount(3)
        await expect(rows.nth(1).getByRole('cell')).toHaveText(['1', /.+/, 'igdb', 'oauth', 'failure', 'http_status', '401', '24 ms'])
        await expect(rows.nth(1).locator('time')).toHaveAttribute('datetime', record.time)
        await expect(rows.nth(2)).toContainText('—')
        await expect(page.getByText('Restarting Requestarr clears this history.', { exact: false })).toBeVisible()
        state.logStatus = 500
        await page.getByRole('button', { name: 'Refresh Logs' }).click()
        await expect(page.getByText('Could not load development connection logs. Try Refresh Logs again.')).toBeVisible()
        await expect(page.getByText('RAW_ERROR_SECRET_MUST_NOT_RENDER')).toHaveCount(0)
        await expect(page.getByRole('region', { name: 'Development connection records' })).toHaveCount(0)
        state.logStatus = 200
        await page.getByRole('button', { name: 'Refresh Logs' }).click()
        await expect(rows).toHaveCount(3)
        const count = logCalls(state.calls).length
        await page.waitForTimeout(150)
        expect(logCalls(state.calls)).toHaveLength(count)
        expect(await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length }))).toEqual({ local: 0, session: 0 })
        await summary(page).click()
        await expect(page.getByRole('region', { name: 'Development connection records' })).toHaveCount(0)
    })
}

for (const role of ['viewer', 'requester']) {
    test(`nonadmin ${role} cannot discover/read logs on either route`, async ({ page }) => {
        const state = await mock(page, { enabled: true, role })
        for (const path of ['/get-started', '/settings']) {
            await page.goto(path)
            // Sign Out lives in the account menu (ticket 02): open it first.
            await page.getByRole('button', { name: 'Test admin' }).click()
            await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible()
            await expect(summary(page)).toHaveCount(0)
        }
        expect(state.calls.some(call => call.includes('/admin/status') || call.includes('/admin/development-logs'))).toBe(false)
    })
}

for (const status of [401, 403]) {
    test(`authorization loss ${status} clears records and stops refresh`, async ({ page }) => {
        const state = await mock(page, { enabled: true })
        state.entries = [record]
        await page.goto('/settings')
        await activity(page)
        await summary(page).click()
        await expect(page.getByRole('cell', { name: 'igdb', exact: true })).toBeVisible()
        state.logStatus = status
        await page.getByRole('button', { name: 'Refresh Logs' }).click()
        await expect(summary(page)).toHaveCount(0)
        await expect(page.getByRole('cell', { name: 'igdb', exact: true })).toHaveCount(0)
        expect(logCalls(state.calls)).toHaveLength(2)
    })
}

test('bounded history is text only, even for unexpected markup', { annotation: { type: 'breaks-contract', description: 'serves more entries than the contract allows and an unknown code' } }, async ({ page }) => {
    const state = await mock(page, { enabled: true })
    state.entries = Array.from({ length: 205 }, (_, index) => ({ ...record, seq: index + 1 }))
    state.entries[204].code = '<img src=x onerror=alert(1)>' as DevelopmentLogEntry['code']
    await page.goto('/settings')
    await activity(page)
    await summary(page).click()
    const region = page.getByRole('region', { name: 'Development connection records' })
    await expect(region.getByRole('row')).toHaveCount(201)
    await expect(region.getByRole('row').nth(1).getByRole('cell').first()).toHaveText('6')
    await expect(region.getByText('<img src=x onerror=alert(1)>')).toBeVisible()
    await expect(region.locator('img')).toHaveCount(0)
})

test('closing cancels an in-flight read and a late result cannot replace a newer read', async ({ page }) => {
    const state = await mock(page, { enabled: true })
    let release!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    state.logs = async route => { await gate; await route.fulfill({ json: { entries: [record], capacity: 200 } }).catch(() => undefined) }
    await page.goto('/settings')
    await activity(page)
    await summary(page).click()
    await expect(page.getByRole('button', { name: 'Refresh Logs' })).toBeDisabled()
    await expect.poll(() => logCalls(state.calls).length).toBe(1)
    await summary(page).click()
    state.logs = null
    await summary(page).click()
    await expect(page.getByText('No connection diagnostics recorded yet.', { exact: false })).toBeVisible()
    release()
    await expect(page.getByRole('cell', { name: 'igdb', exact: true })).toHaveCount(0)
})

test('unmount cancels pending capability and logs reads; remount starts empty', async ({ page }) => {
    const state = await mock(page, { enabled: true })
    let releaseStatus!: () => void
    const statusGate = new Promise<void>(resolve => { releaseStatus = resolve })
    state.status = async route => { await statusGate; await route.fulfill({ json: { developmentLogsEnabled: true, providers: [], sources: [], recentErrors: [] } }).catch(() => undefined) }
    await page.goto('/settings')
    await activity(page)
    await expect.poll(() => state.calls.includes('GET /admin/status')).toBe(true)
    await page.getByRole('link', { name: 'Notifications', exact: true }).click()
    releaseStatus()
    await expect(summary(page)).toHaveCount(0)
    state.status = null
    let releaseLogs!: () => void
    const logsGate = new Promise<void>(resolve => { releaseLogs = resolve })
    state.logs = async route => { await logsGate; await route.fulfill({ json: { entries: [record], capacity: 200 } }).catch(() => undefined) }
    await page.getByRole('link', { name: 'Settings', exact: true }).click()
    await activity(page)
    await summary(page).click()
    await expect.poll(() => logCalls(state.calls).length).toBe(1)
    await page.getByRole('link', { name: 'Notifications', exact: true }).click()
    releaseLogs()
    state.logs = null
    await page.getByRole('link', { name: 'Settings', exact: true }).click()
    await activity(page)
    await expect(summary(page)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Refresh Logs' })).toHaveCount(0)
    await summary(page).click()
    await expect(page.getByText('No connection diagnostics recorded yet.', { exact: false })).toBeVisible()
})

test('capability lookup failure leaves the optional diagnostics panel hidden', async ({ page }) => {
    const state = await mock(page, { statusCode: 503 })
    await page.goto('/settings')
    await activity(page)
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible()
    await expect(summary(page)).toHaveCount(0)
    expect(logCalls(state.calls)).toHaveLength(0)
})
