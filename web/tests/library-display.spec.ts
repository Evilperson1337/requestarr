import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { capabilitiesFor } from './capabilities'

// The library's display choices: a list view of a media type, the artwork density, and a way back to the shelves.
// They are remembered in this browser, and a reload keeps them.

const itemsFor = (type: string) => Array.from({ length: 3 }, (_, i) => ({ id: `${type}-${i}`, title: `${type} title ${i + 1}`, year: 2020, mediaType: type, artworkUrl: '', source: 'Plex', detail: '', openIssues: i === 0 ? 2 : 0 }))

async function open(page: Page) {
    await page.route('**/api/v1/**', route => {
        const url = new URL(route.request().url()), path = url.pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'requester', displayName: 'Person', email: 'p@example.test' }, capabilities: capabilitiesFor('requester'), csrfToken: 'csrf' } })
        if (path === '/account/preferences') return route.fulfill({ json: { libraryShelves: ['movie', 'tv'] } })
        if (path === '/library/items') return route.fulfill({ json: { items: itemsFor(url.searchParams.get('type') ?? 'movie'), nextCursor: null, total: 3 } })
        if (path === '/notifications/summary') return route.fulfill({ json: { unread: 0 } })
        return route.fulfill({ json: { items: [], nextCursor: null, configured: false, enabled: false, open: 0, requested: 0, unread: 0 } })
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

test('the density choice and the list view are kept across a reload, and Reorder shelves returns to All media', async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: 'Display' }).click()
    await page.getByRole('button', { name: 'Compact', exact: true }).click()
    await page.getByRole('button', { name: 'List', exact: true }).click()
    await page.reload()
    await expect(page.locator('main.libraryPage')).toHaveAttribute('data-density', 'compact')
    await page.getByRole('button', { name: 'View all Movies ›' }).click()
    await expect(page.getByRole('list', { name: 'Movies' }).locator('.libraryRow').first()).toBeVisible()
    await page.getByRole('button', { name: 'Display' }).click()
    await page.getByRole('button', { name: 'Reorder shelves' }).click()
    await expect(page.getByRole('group', { name: 'Library sections' }).getByRole('button', { name: 'All media' })).toHaveAttribute('aria-pressed', 'true')
})

test('the list view and the Display menu have no accessibility violations', async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: 'Display' }).click()
    await page.getByRole('button', { name: 'List', exact: true }).click()
    const results = await new AxeBuilder({ page }).analyze()
    expect(results.violations).toEqual([])
})

// A search typed on All media covers every media type, and its results replace the shelves.
test('searching on All media asks for every type and shows the results', async ({ page }) => {
    const asked: string[] = []
    await page.route('**/api/v1/**', route => {
        const url = new URL(route.request().url()), path = url.pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'requester', displayName: 'Person', email: 'p@example.test' }, capabilities: capabilitiesFor('requester'), csrfToken: 'csrf' } })
        if (path === '/account/preferences') return route.fulfill({ json: { libraryShelves: ['movie', 'tv'] } })
        if (path === '/library/items') {
            const type = url.searchParams.get('type') ?? 'movie'
            if (type === 'all') asked.push(url.searchParams.get('q') ?? '')
            const items = type === 'all'
                ? [{ id: 'x1', title: 'Arrival', year: 2016, mediaType: 'movie', artworkUrl: '', source: 'Plex', detail: '', openIssues: 0 }, { id: 'x2', title: 'Arrival Series', year: 2018, mediaType: 'tv', artworkUrl: '', source: 'Plex', detail: '', openIssues: 0 }]
                : itemsFor(type)
            return route.fulfill({ json: { items, nextCursor: null, total: items.length } })
        }
        return route.fulfill({ json: { items: [], nextCursor: null, configured: false, enabled: false, open: 0, requested: 0, unread: 0 } })
    })
    await page.goto('/library')
    await page.getByRole('heading', { name: 'Library', exact: true }).waitFor()
    await page.getByLabel('Search the library').fill('arrival')
    await expect.poll(() => asked.includes('arrival')).toBe(true)
    const results = page.getByRole('list', { name: 'Search results' })
    await expect(results.getByRole('listitem')).toHaveCount(2)
    await expect(page.getByRole('heading', { name: 'Movies', exact: true })).toHaveCount(0)
})

test('the sort choice asks the library for that order, and the default is left out of the request', async ({ page }) => {
    const sorts: (string | null)[] = []
    await page.route('**/api/v1/**', route => {
        const url = new URL(route.request().url()), path = url.pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'requester', displayName: 'Person', email: 'p@example.test' }, capabilities: capabilitiesFor('requester'), csrfToken: 'csrf' } })
        if (path === '/account/preferences') return route.fulfill({ json: { libraryShelves: ['movie', 'tv'] } })
        if (path === '/library/items') {
            if (url.searchParams.get('type') === 'movie') sorts.push(url.searchParams.get('sort'))
            return route.fulfill({ json: { items: itemsFor(url.searchParams.get('type') ?? 'movie'), nextCursor: null, total: 3 } })
        }
        if (path === '/notifications/summary') return route.fulfill({ json: { unread: 0 } })
        return route.fulfill({ json: { items: [], nextCursor: null, configured: false, enabled: false, open: 0, requested: 0, unread: 0 } })
    })
    await page.goto('/library')
    // The shelves keep date order, so the Sort control is not offered there.
    await page.getByRole('button', { name: 'Filters' }).click()
    await expect(page.getByLabel('Sort')).toHaveCount(0)
    await page.getByRole('button', { name: 'View all Movies ›' }).click()
    await expect(page.getByRole('list', { name: 'Movies' })).toBeVisible()
    await page.getByLabel('Sort').selectOption('title')
    await expect.poll(() => sorts.at(-1)).toBe('title')
    await page.getByLabel('Sort').selectOption('added')
    await expect.poll(() => sorts.at(-1)).toBeNull()
})
