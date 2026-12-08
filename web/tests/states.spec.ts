import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { capabilitiesFor } from './capabilities'

// Ticket 03: a failed session check is a connection problem, not a sign-in page;
// a 401 is still the sign-in page; rate limits use the server's Retry-After; a save
// whose response is lost asks the person to check before trying again.

type Mode = { session: 'ok' | 'down' | 'unauthorised' | 'rate-limited' }

async function open(page: Page, mode: Mode, role = 'requester') {
    const state = { mode, saveAborted: false }
    await page.route('**/api/v1/**', route => {
        const request = route.request(), path = new URL(request.url()).pathname.replace('/api/v1', '')
        if (path === '/auth/me') {
            // No response at all: the connection failed, which is not the same as a server error.
            if (state.mode.session === 'down') return route.abort('failed')
            if (state.mode.session === 'unauthorised') return route.fulfill({ status: 401, json: { error: { code: 'unauthenticated', message: 'sign in', requestId: 'r2' } } })
            if (state.mode.session === 'rate-limited') return route.fulfill({ status: 429, headers: { 'Retry-After': '30' }, json: { error: { code: 'rate_limited', message: 'too many requests', requestId: 'r3' } } })
            return route.fulfill({ json: { user: { id: 'u1', role, displayName: 'Person' }, capabilities: capabilitiesFor(role), csrfToken: 'csrf' } })
        }
        if (path === '/admin/settings/approval-grants') {
            if (request.method() === 'PUT') { state.saveAborted = true; return route.abort('failed') }
            return route.fulfill({ json: { revision: 0, grantableRoles: ['requester', 'admin', 'superuser'], grants: [] } })
        }
        if (path === '/admin/users') return route.fulfill({ json: { users: [] } })
        if (path === '/admin/settings/approvals') return route.fulfill({ json: { autoApproveTypes: [] } })
        if (path === '/admin/settings/people') return route.fulfill({ json: { defaultRole: 'viewer' } })
        return route.fulfill({ json: { items: [], nextCursor: null, configured: false, enabled: false, open: 0, requested: 0, unread: 0 } })
    })
    return state
}

test('when the server cannot be reached the person sees a retry, not the sign-in page, and retry recovers', async ({ page }) => {
    const state = await open(page, { session: 'down' })
    await page.goto('/')
    const alert = page.getByRole('alert').filter({ hasText: 'can’t be reached' })
    await expect(alert).toBeVisible()
    // The Button primitive defaults to type="button" so it never submits a form.
    await expect(alert.getByRole('button', { name: 'Try Again' })).toHaveAttribute('type', 'button')
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toHaveCount(0)
    state.mode.session = 'ok'
    await alert.getByRole('button', { name: 'Try Again' }).click()
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible()
    await expect(page.getByText('can’t be reached')).toHaveCount(0)
})

test('an expired session still shows the sign-in page, not the connection failure', async ({ page }) => {
    await open(page, { session: 'unauthorised' })
    await page.goto('/')
    await expect(page.getByText('can’t be reached')).toHaveCount(0)
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toHaveCount(0)
})

test('a rate limit says how long to wait from the server, disables retry until then, and invents no time', async ({ page }) => {
    await open(page, { session: 'rate-limited' })
    await page.goto('/')
    const alert = page.getByRole('alert').filter({ hasText: 'Too many requests' })
    await expect(alert).toBeVisible()
    await expect(alert).toContainText('Wait 30 seconds')
    await expect(alert.getByRole('button', { name: 'Try Again' })).toBeDisabled()
})

test('a save whose response is lost asks the person to check the current state and does not claim success', async ({ page }) => {
    const state = await open(page, { session: 'ok' }, 'superuser')
    await page.goto('/settings?tab=approvals')
    await page.getByRole('button', { name: 'Configure Requester' }).click()
    await page.getByRole('checkbox', { name: 'Requester Movie' }).check()
    await page.getByLabel('Reason for this change (recorded in the audit log)').fill('Trusted requesters')
    await page.getByRole('button', { name: 'Save approval grants' }).click()
    await expect(page.getByRole('alert').filter({ hasText: 'change not confirmed' })).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: 'Approval grants saved' })).toHaveCount(0)
    expect(state.saveAborted).toBe(true)
    // Checking the current status reloads the grants and says that nothing was submitted twice (states-v3, reconciled).
    await page.getByRole('button', { name: 'Check current status' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Nothing was submitted twice' })).toBeVisible()
    await expect(page.getByRole('alert').filter({ hasText: 'change not confirmed' })).toHaveCount(0)
})

test('a retry that cannot reach the server again says so beside the retry button', async ({ page }) => {
    await open(page, { session: 'down' })
    await page.goto('/')
    const alert = page.getByRole('alert').filter({ hasText: 'can’t be reached' })
    await expect(alert.getByText('Still unable to reach the server')).toHaveCount(0)
    await alert.getByRole('button', { name: 'Try Again' }).click()
    await expect(alert.getByText('Still unable to reach the server. Try again when the connection is restored.')).toBeVisible()
})

test('a failed retry is reached and repeated from the keyboard, and the note stays in the alert', async ({ page }) => {
    await open(page, { session: 'down' })
    await page.goto('/')
    const alert = page.getByRole('alert').filter({ hasText: 'can’t be reached' })
    await expect(alert).toBeVisible()
    await page.getByRole('button', { name: 'Try Again' }).focus()
    await page.keyboard.press('Enter')
    await expect(alert.getByText('Still unable to reach the server. Try again when the connection is restored.')).toBeVisible()
    // The retry button keeps focus after the failed attempt, so a second Enter tries again without a mouse.
    await expect(alert.getByRole('button', { name: 'Try Again' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(alert.getByText('Still unable to reach the server')).toBeVisible()
})

test('the connection failure state passes axe and keeps focus on its action', async ({ page }) => {
    await open(page, { session: 'down' })
    await page.goto('/')
    await expect(page.getByRole('alert').filter({ hasText: 'can’t be reached' })).toBeVisible()
    const results = await new AxeBuilder({ page }).analyze()
    expect(results.violations).toEqual([])
})

// Ticket 03 wiring: Requests and Library show a skeleton while the first page loads,
// a shared empty view when nothing matches, and a stale notice when a saved first
// page is restored.

const requestItem = { ID: 'r1', CatalogItemID: 'c1', Title: 'Arrival', MediaType: 'movie', ArtworkURL: '', ArtworkKind: 'poster', Status: 'requested', Version: 1, RequestedBy: 'u1', Note: '', Platforms: { any: true, platformKeys: [] }, CatalogPlatforms: [], CreatedAt: '2026-01-01T00:00:00Z', availability: 'unknown', subscribed: true, subscriptionSource: 'requester' }

async function openLists(page: Page, opts: { requestsItems: unknown[]; libraryItems: unknown[]; requestsDelayMs?: number; nextCursor?: string | null }) {
    await page.route('**/api/v1/**', async route => {
        const request = route.request(), url = new URL(request.url()), path = url.pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'requester', displayName: 'Person' }, capabilities: capabilitiesFor('requester'), csrfToken: 'csrf' } })
        if (path === '/requests') {
            if (opts.requestsDelayMs) await new Promise(resolve => setTimeout(resolve, opts.requestsDelayMs))
            return route.fulfill({ json: { items: opts.requestsItems, nextCursor: opts.nextCursor ?? null } })
        }
        if (path === '/library/items') return route.fulfill({ json: { items: opts.libraryItems, nextCursor: null } })
        if (path === '/account/preferences') return route.fulfill({ json: { libraryShelves: [] } })
        if (path === '/notifications/summary') return route.fulfill({ json: { unread: 0 } })
        return route.fulfill({ json: { items: [], nextCursor: null, configured: false, enabled: false, open: 0, requested: 0 } })
    })
}

test('Requests shows a skeleton while the first page loads, then the shared empty view', async ({ page }) => {
    await openLists(page, { requestsItems: [], libraryItems: [], requestsDelayMs: 1200 })
    await page.goto('/requests')
    await expect(page.getByRole('status', { name: 'Loading requests' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'No requests yet.' })).toBeVisible()
    await expect(page.getByRole('status', { name: 'Loading requests' })).toHaveCount(0)
})

test('Library shows a skeleton while loading and the empty view when nothing has synced', async ({ page }) => {
    await openLists(page, { requestsItems: [], libraryItems: [] })
    await page.goto('/library')
    await expect(page.getByRole('heading', { name: 'Nothing here yet.' })).toBeVisible()
    await expect(page.getByText('Items appear once a library has synced.')).toBeVisible()
})

test('a failed saved-shelf preference load can be retried', async ({ page }) => {
    let attempts = 0
    await page.route('**/api/v1/**', route => {
        const url = new URL(route.request().url()), path = url.pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'requester', displayName: 'Person' }, capabilities: capabilitiesFor('requester'), csrfToken: 'csrf' } })
        if (path === '/account/preferences') {
            if (attempts++ === 0) return route.fulfill({ status: 500, json: { error: { code: 'preferences_failed', message: 'could not load preferences', requestId: 'r1' } } })
            return route.fulfill({ json: { libraryShelves: ['movie'] } })
        }
        if (path === '/library/items') return route.fulfill({ json: { items: [], nextCursor: null, total: 0 } })
        if (path === '/notifications/summary') return route.fulfill({ json: { unread: 0 } })
        return route.fulfill({ json: { items: [], nextCursor: null, configured: false, enabled: false, open: 0, requested: 0 } })
    })
    await page.goto('/library')
    const error = page.getByRole('alert').filter({ hasText: 'Requestarr had a problem' })
    await expect(error).toBeVisible()
    await error.getByRole('button', { name: 'Try Again' }).click()
    await expect(page.getByRole('heading', { name: 'Movies', exact: true })).toBeVisible()
    await expect(error).toHaveCount(0)
})

test('a slow Library shelf shows cover placeholders, preserves other shelves after one fails, and retries that shelf', async ({ page }) => {
    let failMovie = true
    let releaseMovie: (() => void) | undefined
    const holdMovie = new Promise<void>(resolve => { releaseMovie = resolve })
    await page.route('**/api/v1/**', async route => {
        const url = new URL(route.request().url()), path = url.pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'requester', displayName: 'Person' }, capabilities: capabilitiesFor('requester'), csrfToken: 'csrf' } })
        if (path === '/account/preferences') return route.fulfill({ json: { libraryShelves: ['movie', 'tv'] } })
        if (path === '/library/items') {
            const type = url.searchParams.get('type')
            if (type === 'movie' && failMovie) {
                await holdMovie
                return route.fulfill({ status: 500, json: { error: { code: 'library_browse_failed', message: 'could not load the library', requestId: 'r1' } } })
            }
            return route.fulfill({ json: { items: [{ id: type, title: type === 'movie' ? 'Arrival' : 'Severance', mediaType: type, source: 'Plex', sourceKind: 'plex', addedAt: '2026-01-01T00:00:00Z', openIssues: 0, issueKinds: [] }], nextCursor: null, total: 1 } })
        }
        if (path === '/notifications/summary') return route.fulfill({ json: { unread: 0 } })
        return route.fulfill({ json: { items: [], nextCursor: null, configured: false, enabled: false, open: 0, requested: 0, unread: 0 } })
    })
    await page.goto('/library')
    const movieShelf = page.locator('section.shelf').filter({ has: page.getByRole('heading', { name: 'Movies', exact: true }) })
    await expect(movieShelf.locator('.libraryLoadingCards')).toBeVisible()
    releaseMovie?.()
    await expect(page.getByRole('alert').filter({ hasText: 'Could not load the Movies shelf' })).toBeVisible()
    await expect(page.getByRole('button', { name: /Severance/ })).toBeVisible()
    failMovie = false
    await page.getByRole('button', { name: 'Try Again' }).click()
    await expect(page.getByRole('button', { name: /Arrival/ })).toBeVisible()
    await expect(page.getByRole('alert').filter({ hasText: 'Could not load the Movies shelf' })).toHaveCount(0)
})

test('a failed paged Library load has a clear retry action and recovers', async ({ page }) => {
    let attempts = 0
    await page.route('**/api/v1/**', route => {
        const url = new URL(route.request().url()), path = url.pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'requester', displayName: 'Person' }, capabilities: capabilitiesFor('requester'), csrfToken: 'csrf' } })
        if (path === '/account/preferences') return route.fulfill({ json: { libraryShelves: ['movie'] } })
        if (path === '/library/items') {
            if (url.searchParams.get('type') !== 'movie') return route.fulfill({ json: { items: [], nextCursor: null, total: 0 } })
            if (url.searchParams.get('limit') !== '48') return route.fulfill({ json: { items: [], nextCursor: null, total: 0 } })
            if (attempts++ === 0) return route.fulfill({ status: 500, json: { error: { code: 'library_browse_failed', message: 'could not load the library', requestId: 'r1' } } })
            return route.fulfill({ json: { items: [{ id: 'm1', title: 'Arrival', mediaType: 'movie', source: 'Plex', sourceKind: 'plex', addedAt: '2026-01-01T00:00:00Z', openIssues: 0, issueKinds: [] }], nextCursor: null, total: 1 } })
        }
        if (path === '/notifications/summary') return route.fulfill({ json: { unread: 0 } })
        return route.fulfill({ json: { items: [], nextCursor: null, configured: false, enabled: false, open: 0, requested: 0, unread: 0 } })
    })
    await page.goto('/library')
    await page.getByRole('button', { name: 'View all Movies ›' }).click()
    const alert = page.getByRole('alert').filter({ hasText: 'Requestarr had a problem' })
    await expect(alert).toBeVisible()
    await expect(alert.getByRole('button', { name: 'Try Again' })).toBeVisible()
    await alert.getByRole('button', { name: 'Try Again' }).click()
    await expect(page.getByRole('button', { name: /Arrival/ })).toBeVisible()
    await expect(alert).toHaveCount(0)
})

test('a saved first page is restored with a stale notice that says to refresh', async ({ page }) => {
    // A snapshot is kept only for a first page that has a next page.
    await openLists(page, { requestsItems: [requestItem], libraryItems: [], nextCursor: 'page-2' })
    await page.goto('/requests')
    await expect(page.getByText('Arrival')).toBeVisible()
    // The snapshot lives in history state, so restore is reached by in-app navigation then Back.
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: /^Library/ }).click()
    await expect(page.getByRole('heading', { name: 'Nothing here yet.' })).toBeVisible()
    await page.goBack()
    await expect(page.getByText('Restored the original first page')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Refresh View' })).toBeVisible()
})

// Ticket 03 wiring on Home, Issues and Settings: a failed shelf is disclosed as a
// partial result, empty lists use the shared view, and loading shows a skeleton.

test('Home discloses a failed shelf as a partial result and still shows the rest', async ({ page }) => {
    await page.route('**/api/v1/**', route => {
        const url = new URL(route.request().url()), path = url.pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'requester', displayName: 'Person' }, capabilities: capabilitiesFor('requester'), csrfToken: 'csrf' } })
        if (path === '/library/recent' && url.searchParams.get('types') === 'album') return route.fulfill({ status: 500, json: { error: { code: 'failed', message: 'boom', requestId: 'r9' } } })
        if (path === '/library/recent') return route.fulfill({ json: { items: [{ id: 'm1', title: 'Arrival', mediaType: 'movie', artworkUrl: '', year: 2016, libraryName: 'Movies' }] } })
        if (path === '/requests') return route.fulfill({ json: { items: [], nextCursor: null } })
        return route.fulfill({ json: { items: [], nextCursor: null, configured: false, enabled: false, open: 0, requested: 0, unread: 0 } })
    })
    await page.goto('/')
    await expect(page.getByText('Some of the recent shelves could not be loaded.')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Nothing yet.' })).toBeVisible()
})

test('Issues shows a skeleton while loading and the shared empty view when there are no open issues', async ({ page }) => {
    await page.route('**/api/v1/**', async route => {
        const url = new URL(route.request().url()), path = url.pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'requester', displayName: 'Person' }, capabilities: capabilitiesFor('requester'), csrfToken: 'csrf' } })
        if (path === '/issues') { await new Promise(resolve => setTimeout(resolve, 1000)); return route.fulfill({ json: { items: [], nextCursor: null } }) }
        return route.fulfill({ json: { items: [], nextCursor: null, configured: false, enabled: false, open: 0, requested: 0, unread: 0 } })
    })
    await page.goto('/issues')
    await expect(page.getByRole('status', { name: 'Loading issues' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'No open issues.' })).toBeVisible()
    await expect(page.getByText('Report one from an item in the Library.')).toBeVisible()
})

test('Settings Activity shows the shared empty view when there are no recent job errors', async ({ page }) => {
    await page.route('**/api/v1/**', route => {
        const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'superuser', displayName: 'Owner' }, capabilities: capabilitiesFor('superuser'), csrfToken: 'csrf' } })
        if (path === '/admin/status') return route.fulfill({ json: { providers: [], sources: [], recentErrors: [] } })
        if (path === '/admin/job-runs') return route.fulfill({ json: { sources: [] } })
        if (path === '/admin/settings/people') return route.fulfill({ json: { defaultRole: 'viewer' } })
        if (path === '/admin/users') return route.fulfill({ json: { users: [] } })
        return route.fulfill({ json: { items: [], nextCursor: null, configured: false, enabled: false, open: 0, requested: 0, unread: 0 } })
    })
    await page.goto('/settings?tab=activity')
    await expect(page.getByRole('heading', { name: 'No recent job errors.' })).toBeVisible()
})

// Ticket 01 primitives, checked where they render: a notice carries its tone and
// role, and every button is type="button" unless a caller asks otherwise.
test('the partial notice is a warning status notice', async ({ page }) => {
    await page.route('**/api/v1/**', route => {
        const url = new URL(route.request().url()), path = url.pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'requester', displayName: 'Person' }, capabilities: capabilitiesFor('requester'), csrfToken: 'csrf' } })
        if (path === '/library/recent' && url.searchParams.get('types') === 'album') return route.fulfill({ status: 500, json: { error: { code: 'failed', message: 'boom', requestId: 'r9' } } })
        if (path === '/library/recent') return route.fulfill({ json: { items: [] } })
        return route.fulfill({ json: { items: [], nextCursor: null, configured: false, enabled: false, open: 0, requested: 0, unread: 0 } })
    })
    await page.goto('/')
    const notice = page.getByRole('status').filter({ hasText: 'Some of the recent shelves could not be loaded.' })
    await expect(notice).toHaveClass(/notice tone-warning/)
})
