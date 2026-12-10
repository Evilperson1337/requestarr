import { expect, test, type Page } from './contract'
import { fallback } from './api-defaults'
import { capabilitiesFor } from './capabilities'

// The live Get started checklist (D038), after local administrator sign-in (D040).

type Item = { key: string; title: string; required: boolean; done: boolean; detail?: string }
const fresh: Item[] = [
    { key: 'libraries', title: 'Connect a media library', required: true, done: false, detail: 'Connect Jellyfin, Plex, Navidrome, RomM or Audiobookshelf so Requestarr can tell what you already have.' },
    { key: 'metadata', title: 'Add a metadata provider', required: true, done: false, detail: 'A TMDB read token turns on Movies and TV search; IGDB turns on Games. Music works without setup.' },
    { key: 'notifications', title: 'Set Up Notifications', required: false, done: false, detail: 'Optional. Without Apprise, people only see availability inside Requestarr.' },
    { key: 'oidc', title: 'OIDC configured', required: false, done: false, detail: 'Optional. Without it, everyone signs in with the local administrator account. Add your identity provider under Settings, Authentication.' },
    { key: 'people', title: 'Review who can do what', required: false, done: false, detail: 'Optional. New people start as viewers and every request waits for approval until you change the default role or the approval policy.' },
]

async function mockChecklist(page: Page, options: { role?: string; items?: Item[]; visible?: boolean; dismissed?: boolean } = {}) {
    const state = {
        calls: [] as { method: string; path: string; csrf?: string }[],
        items: options.items ?? fresh, visible: options.visible ?? true, dismissed: options.dismissed ?? false,
    }
    await page.route('**/api/v1/**', async route => {
        const request = route.request()
        const path = new URL(request.url()).pathname.replace('/api/v1', '')
        const method = request.method()
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'user-1', role: options.role ?? 'superuser', email: 'admin@example.test', displayName: 'Admin' }, capabilities: capabilitiesFor(options.role ?? 'superuser'), csrfToken: 'csrf-token', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        state.calls.push({ method, path, csrf: request.headers()['x-csrf-token'] })
        if (path === '/admin/checklist') return route.fulfill({ json: { items: state.items, dismissed: state.dismissed, visible: state.visible } })
        if (path === '/admin/checklist/dismiss') { state.dismissed = true; state.visible = false; return route.fulfill({ status: 204 }) }
        // Settings loads these when a checklist link is followed; answer with their real shapes.
        if (path === '/admin/status') return route.fulfill({ json: { providers: [], sources: [], recentErrors: [] } })
        if (path === '/admin/job-runs') return route.fulfill({ json: { sources: [] } })
        if (path === '/admin/users') return route.fulfill({ json: { users: [], rolesFromGroups: false } })
        if (path === '/admin/settings/people') return route.fulfill({ json: { defaultRole: 'viewer' } })
        return fallback(route)
    })
    return state
}

test('the checklist separates required from optional items, shows live state, and asks for nothing itself', async ({ page }) => {
    await mockChecklist(page, { items: fresh.map(item => item.key === 'metadata' ? { ...item, done: true, detail: undefined } : item) })
    await page.goto('/get-started')
    const required = page.getByRole('region', { name: 'Required' })
    const optional = page.getByRole('region', { name: 'Optional' })
    await expect(page.getByRole('progressbar', { name: 'Required setup progress' })).toHaveAttribute('value', '1')
    await expect(page.getByRole('link', { name: 'Continue Setup' })).toHaveAttribute('href', '/settings?tab=libraries#group-libraries')
    await expect(required.getByRole('listitem')).toHaveCount(2)
    await expect(optional.getByRole('listitem')).toHaveCount(3)
    await expect(required.getByRole('listitem').filter({ hasText: 'Connect a media library' })).toContainText('To Do')
    await expect(required.getByRole('listitem').filter({ hasText: 'Add a metadata provider' })).toContainText('Done')
    await expect(optional.getByRole('listitem').filter({ hasText: 'Set Up Notifications' })).toContainText('Optional. Without Apprise')
    // No value is entered twice: this page has no fields, only links and a dismissal.
    await expect(page.locator('main input, main select, main textarea')).toHaveCount(0)
})

// K2: the Settings page must not throw while it loads, whatever the sync-run list answers.
const pageErrors = (page: Page) => { const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); return errors }

test('Settings does not throw when the sync-run list answers without sources', async ({ page }) => {
    const errors = pageErrors(page)
    await mockChecklist(page)
    await page.route('**/api/v1/admin/job-runs', route => route.fulfill({ json: { sources: [] } }))
    await page.goto('/settings?tab=users')
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible()
    await page.waitForLoadState('networkidle')
    expect(errors).toEqual([])
})

test('following a checklist link into Settings throws nothing', async ({ page }) => {
    const errors = pageErrors(page)
    await mockChecklist(page)
    await page.goto('/get-started')
    await page.getByRole('listitem').filter({ hasText: 'Review who can do what' }).getByRole('link').click()
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible()
    await page.waitForLoadState('networkidle')
    expect(errors).toEqual([])
})

test('each item links to the Settings section that applies it', async ({ page }) => {
    await mockChecklist(page)
    await page.goto('/get-started')
    const hrefs = async (title: string) => page.getByRole('listitem').filter({ hasText: title }).getByRole('link').getAttribute('href')
    expect(await hrefs('Connect a media library')).toBe('/settings?tab=libraries#group-libraries')
    expect(await hrefs('Add a metadata provider')).toBe('/settings?tab=metadata#group-metadata')
    expect(await hrefs('Set Up Notifications')).toBe('/settings?tab=notifications#group-notifications')
    expect(await hrefs('OIDC configured')).toBe('/settings?tab=authentication')
    expect(await hrefs('Review who can do what')).toBe('/settings?tab=users')
    await page.getByRole('listitem').filter({ hasText: 'Review who can do what' }).getByRole('link').click()
    await expect(page).toHaveURL('/settings?tab=users')
})

test('dismissing is remembered: it posts once with the CSRF token, leaves the page and removes the nav item', async ({ page }) => {
    const state = await mockChecklist(page)
    await page.goto('/get-started')
    await expect(page.getByRole('navigation', { name: 'Main Navigation' }).getByRole('link', { name: 'Get Started' })).toBeVisible()
    await page.getByRole('button', { name: 'Dismiss checklist' }).click()
    await expect(page).toHaveURL('/')
    await expect(page.getByRole('navigation', { name: 'Main Navigation' }).getByRole('link', { name: 'Get Started' })).toHaveCount(0)
    expect(state.calls.filter(call => call.path === '/admin/checklist/dismiss')).toEqual([{ method: 'POST', path: '/admin/checklist/dismiss', csrf: 'csrf-token' }])
    await page.reload()
    await expect(page.getByRole('navigation', { name: 'Main Navigation' }).getByRole('link', { name: 'Get Started' })).toHaveCount(0)
})

test('the nav item disappears once every required item is done', async ({ page }) => {
    await mockChecklist(page, { visible: false, items: fresh.map(item => item.required ? { ...item, done: true, detail: undefined } : item) })
    await page.goto('/')
    await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Get Started' })).toHaveCount(0)
})

for (const role of ['viewer', 'requester']) {
    test(`a ${role} never sees the checklist, its nav item or asks for it`, async ({ page }) => {
        const state = await mockChecklist(page, { role })
        await page.goto('/')
        await expect(page.getByRole('navigation', { name: 'Main Navigation' })).toBeVisible()
        await expect(page.getByRole('link', { name: 'Get Started' })).toHaveCount(0)
        await page.goto('/get-started')
        await expect(page.getByRole('heading', { name: 'Superuser access required' })).toBeVisible()
        expect(state.calls.some(call => call.path.startsWith('/admin/checklist'))).toBe(false)
    })
}

test('an old /setup bookmark no longer opens a draft wizard', async ({ page }) => {
    const state = await mockChecklist(page)
    await page.goto('/setup')
    await expect(page.getByRole('heading', { name: /Inactive draft/ })).toHaveCount(0)
    expect(state.calls.some(call => call.path.startsWith('/admin/setup'))).toBe(false)
})

test('a checklist that cannot load says so and offers a retry', async ({ page }) => {
    let fail = true
    await page.route('**/api/v1/**', route => {
        const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'user-1', role: 'superuser', email: 'a@example.test', displayName: 'Admin' }, capabilities: capabilitiesFor('superuser'), csrfToken: 'csrf-token', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path === '/admin/checklist') return fail ? route.fulfill({ status: 500, json: { error: { code: 'checklist_failed', message: 'could not load the Get started checklist', requestId: 'req-test' } } }) : route.fulfill({ json: { items: fresh, dismissed: false, visible: true } })
        return fallback(route)
    })
    await page.goto('/get-started')
    await expect(page.getByRole('alert')).toContainText('could not load')
    fail = false
    await page.getByRole('button', { name: 'Try Again' }).click()
    await expect(page.getByRole('region', { name: 'Required' })).toBeVisible()
})

test('a connected library that has not finished its first sync shows Sync Pending', async ({ page }) => {
    await mockChecklist(page, { items: fresh.map(item => item.key === 'libraries' ? { ...item, pending: true, detail: 'Jellyfin is connected and waiting for its first completed sync.' } : item) })
    await page.goto('/get-started')
    await expect(page.getByRole('region', { name: 'Required' }).getByRole('listitem').filter({ hasText: 'Connect a media library' })).toContainText('Sync Pending')
})
