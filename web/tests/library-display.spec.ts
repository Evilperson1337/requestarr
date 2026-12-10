import { expect, test, type Page } from './contract'
import { fallback } from './api-defaults'
import AxeBuilder from '@axe-core/playwright'
import { capabilitiesFor } from './capabilities'

// The library's display choices: a list view of a media type, the artwork density, and a way back to the shelves.
// They are remembered in this browser, and a reload keeps them.

const itemsFor = (type: string) => Array.from({ length: 3 }, (_, i) => ({ id: `${type}-${i}`, title: `${type} title ${i + 1}`, year: 2020, mediaType: type, artworkUrl: '', source: 'Plex', sourceKind: 'plex', addedAt: '2026-01-01T00:00:00Z', detail: '', openIssues: i === 0 ? 2 : 0, issueKinds: [] }))

async function open(page: Page) {
    await page.route('**/api/v1/**', route => {
        const url = new URL(route.request().url()), path = url.pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'requester', displayName: 'Person', email: 'p@example.test' }, capabilities: capabilitiesFor('requester'), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path === '/account/preferences') return route.fulfill({ json: { libraryShelves: ['movie', 'tv'] } })
        if (path === '/library/items') return route.fulfill({ json: { items: itemsFor(url.searchParams.get('type') ?? 'movie'), nextCursor: null, total: 3 } })
        if (path === '/notifications/summary') return route.fulfill({ json: { unread: 0 } })
        return fallback(route)
    })
    await page.goto('/library')
    await page.getByRole('button', { name: 'View all Movies ›' }).click()
    await expect(page.getByRole('list', { name: 'Movies' })).toBeVisible()
}

test('the Display menu shows the Movies grid as a list, and the list opens an item', async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: 'Display' }).click()
    await page.getByRole('button', { name: 'List', exact: true }).click()
    await page.keyboard.press('Escape')
    const rows = page.getByRole('list', { name: 'Movies' }).getByRole('listitem')
    await expect(rows).toHaveCount(3)
    await expect(page.getByRole('button', { name: /movie title 1/ })).toContainText('2 open issues')
})

test('the density choice and list view persist, and Customize layout opens the shelf controls from a grid', async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: 'Display' }).click()
    await page.getByRole('button', { name: 'Compact', exact: true }).click()
    await page.getByRole('button', { name: 'List', exact: true }).click()
    await page.reload()
    await expect(page.locator('main.libraryPage')).toHaveAttribute('data-density', 'compact')
    await page.getByRole('button', { name: 'View all Movies ›' }).click()
    await expect(page.getByRole('list', { name: 'Movies' }).locator('.libraryRow').first()).toBeVisible()
    await page.getByRole('button', { name: 'Display' }).click()
    await page.getByRole('button', { name: 'Customize layout' }).click()
    await expect(page.getByRole('dialog', { name: 'Customize Library Layout' })).toBeVisible()
    await expect(page.getByRole('group', { name: 'Library sections' }).getByRole('button', { name: 'All Media' })).toHaveAttribute('aria-pressed', 'true')
})

test('the list view and the Display menu have no accessibility violations', async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: 'Display' }).click()
    await page.getByRole('button', { name: 'List', exact: true }).click()
    const results = await new AxeBuilder({ page }).analyze()
    expect(results.violations).toEqual([])
})

for (const width of [1440, 390]) {
    test(`the open Library filters are full-width and accessible at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 })
        await open(page)
        await page.getByRole('button', { name: 'Filters' }).click()
        const panel = page.locator('#library-filter-panel')
        await expect(panel).toBeVisible()
        const panelBox = await panel.boundingBox()
        const searchBox = await page.locator('#library-search').boundingBox()
        const filtersBox = await page.getByRole('button', { name: 'Filters' }).boundingBox()
        expect(panelBox).not.toBeNull()
        expect(searchBox).not.toBeNull()
        expect(filtersBox).not.toBeNull()
        expect(Math.abs(panelBox!.x - searchBox!.x)).toBeLessThanOrEqual(1)
        expect(panelBox!.width).toBeGreaterThan(filtersBox!.width * 2)
        await expect(panel).toHaveCSS('border-top-width', '1px')
        const results = await new AxeBuilder({ page }).analyze()
        expect(results.violations).toEqual([])
        if (width === 390) await expect(page.getByRole('button', { name: 'Display' })).toBeVisible()
    })
}

// A search typed on All Media covers every media type, and its results replace the shelves.
test('searching on All Media asks for every type and shows the results', async ({ page }) => {
    const asked: string[] = []
    await page.route('**/api/v1/**', route => {
        const url = new URL(route.request().url()), path = url.pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'requester', displayName: 'Person', email: 'p@example.test' }, capabilities: capabilitiesFor('requester'), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path === '/account/preferences') return route.fulfill({ json: { libraryShelves: ['movie', 'tv'] } })
        if (path === '/library/items') {
            const type = url.searchParams.get('type') ?? 'movie'
            if (type === 'all') asked.push(url.searchParams.get('q') ?? '')
            const items = type === 'all'
                ? [{ id: 'x1', title: 'Arrival', year: 2016, mediaType: 'movie', artworkUrl: '', source: 'Plex', sourceKind: 'plex', addedAt: '2026-01-01T00:00:00Z', detail: '', openIssues: 0, issueKinds: [] }, { id: 'x2', title: 'Arrival Series', year: 2018, mediaType: 'tv', artworkUrl: '', source: 'Plex', sourceKind: 'plex', addedAt: '2026-01-01T00:00:00Z', detail: '', openIssues: 0, issueKinds: [] }]
                : itemsFor(type)
            return route.fulfill({ json: { items, nextCursor: null, total: items.length } })
        }
        return fallback(route)
    })
    await page.goto('/library')
    await page.getByRole('heading', { name: 'Library', exact: true }).waitFor()
    await page.getByLabel('Search the Library').fill('arrival')
    await expect.poll(() => asked.includes('arrival')).toBe(true)
    const results = page.getByRole('list', { name: 'Search results' })
    await expect(results.getByRole('listitem')).toHaveCount(2)
    await expect(page.getByRole('heading', { name: 'Movies', exact: true })).toHaveCount(0)
})

test('the sort choice asks the library for that order, and the default is left out of the request', async ({ page }) => {
    const sorts: (string | null)[] = []
    await page.route('**/api/v1/**', route => {
        const url = new URL(route.request().url()), path = url.pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'requester', displayName: 'Person', email: 'p@example.test' }, capabilities: capabilitiesFor('requester'), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path === '/account/preferences') return route.fulfill({ json: { libraryShelves: ['movie', 'tv'] } })
        if (path === '/library/items') {
            if (url.searchParams.get('type') === 'movie') sorts.push(url.searchParams.get('sort'))
            return route.fulfill({ json: { items: itemsFor(url.searchParams.get('type') ?? 'movie'), nextCursor: null, total: 3 } })
        }
        if (path === '/notifications/summary') return route.fulfill({ json: { unread: 0 } })
        return fallback(route)
    })
    await page.goto('/library')
    // The shelves keep date order, so the Sort control is not offered there.
    await page.getByRole('button', { name: 'Filters' }).click()
    await expect(page.getByLabel('Sort')).toHaveCount(0)
    await page.getByRole('button', { name: 'View all Movies ›' }).click()
    await expect(page.getByRole('list', { name: 'Movies' })).toBeVisible()
    await page.locator('#library-sort').selectOption('title')
    await expect.poll(() => sorts.at(-1)).toBe('title')
    await page.locator('#library-sort').selectOption('added')
    await expect.poll(() => sorts.at(-1)).toBeNull()
})

test('Open issues and source filters apply to shelves and the paged grid, then clear cleanly', async ({ page }) => {
    const queries: { type: string; source: string | null; issuesOnly: string | null }[] = []
    let emptyIssues = false
    await page.route('**/api/v1/**', route => {
        const url = new URL(route.request().url()), path = url.pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'requester', displayName: 'Person', email: 'p@example.test' }, capabilities: capabilitiesFor('requester'), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path === '/account/preferences') return route.fulfill({ json: { libraryShelves: ['movie', 'tv'] } })
        if (path === '/library/items') {
            const type = url.searchParams.get('type') ?? 'movie'
            const source = url.searchParams.get('source'), issuesOnly = url.searchParams.get('issuesOnly')
            queries.push({ type, source, issuesOnly })
            const items = emptyIssues && issuesOnly === 'true' ? [] : itemsFor(type).filter(item => issuesOnly !== 'true' || item.openIssues > 0)
            return route.fulfill({ json: { items, nextCursor: null, total: items.length } })
        }
        if (path === '/notifications/summary') return route.fulfill({ json: { unread: 0 } })
        return fallback(route)
    })
    await page.goto('/library')
    await expect(page.getByRole('heading', { name: 'Movies', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Filters' }).click()
    await page.getByLabel('Library', { exact: true }).selectOption('plex')
    await page.getByLabel('Open Issues', { exact: true }).check()
    await expect.poll(() => queries.some(query => query.type === 'movie' && query.source === 'plex' && query.issuesOnly === 'true')).toBe(true)
    await page.getByRole('button', { name: 'View all Movies ›' }).click()
    await expect(page.getByRole('list', { name: 'Movies' }).getByRole('listitem')).toHaveCount(1)
    expect(queries.at(-1)).toEqual({ type: 'movie', source: 'plex', issuesOnly: 'true' })
    emptyIssues = true
    await page.getByLabel('Open Issues', { exact: true }).uncheck()
    await page.getByLabel('Open Issues', { exact: true }).check()
    await expect(page.getByRole('heading', { name: 'Nothing matches these filters.' })).toBeVisible()
    await page.locator('.libraryEmptyActions').getByRole('button', { name: 'Clear Filters' }).click()
    await expect(page.getByRole('list', { name: 'Movies' }).getByRole('listitem')).toHaveCount(3)
    expect(queries.at(-1)).toEqual({ type: 'movie', source: null, issuesOnly: null })
})
