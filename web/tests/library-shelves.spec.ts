import { expect, test, type Page } from './contract'
import { fallback } from './api-defaults'
import AxeBuilder from '@axe-core/playwright'
import { capabilitiesFor } from './capabilities'

// Ticket 05: the Library opens on shelves in the person's order, shows only enabled
// types, saves a reorder to the account, and reverts a reorder that did not save.

const itemsFor = (type: string) => Array.from({ length: 3 }, (_, i) => ({
    id: `${type}-${i}`, title: `${type} title ${i + 1}`, year: 2020, mediaType: type, artworkUrl: '', source: 'Plex', sourceKind: 'plex', addedAt: '2026-01-01T00:00:00Z', detail: '', openIssues: 0, issueKinds: [],
}))

type Mode = { shelves: string[]; saveFails?: boolean }

async function open(page: Page, mode: Mode, role = 'requester') {
    const state = { shelves: [...mode.shelves], saves: [] as string[][], saveFails: !!mode.saveFails }
    await page.route('**/api/v1/**', route => {
        const request = route.request(), url = new URL(request.url()), path = url.pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role, displayName: 'Person' }, capabilities: capabilitiesFor(role), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path === '/account/preferences') {
            if (request.method() === 'PUT') {
                const body = request.postDataJSON() as { libraryShelves: string[] }
                state.saves.push(body.libraryShelves)
                if (state.saveFails) return route.fulfill({ status: 500, json: { error: { code: 'preferences_failed', message: 'could not save your library preferences', requestId: 'r1' } } })
                state.shelves = body.libraryShelves
                return route.fulfill({ json: { libraryShelves: state.shelves } })
            }
            return route.fulfill({ json: { libraryShelves: state.shelves } })
        }
        if (path === '/library/items') {
            const type = url.searchParams.get('type') ?? 'movie'
            return route.fulfill({ json: { items: itemsFor(type), nextCursor: null, total: 3 } })
        }
        if (path === '/notifications/summary') return route.fulfill({ json: { unread: 0 } })
        return fallback(route)
    })
    return state
}

const headings = (page: Page) => page.locator('section.shelf h2').allTextContents()
async function startReordering(page: Page) {
    await page.getByRole('button', { name: /^Display/ }).click()
    await page.getByRole('button', { name: 'Customize layout' }).click()
}

test('shelves appear in the saved order and only for enabled media types', async ({ page }) => {
    await open(page, { shelves: ['tv', 'movie', 'audiobook'] })
    await page.goto('/library')
    await expect(page.getByRole('heading', { name: 'TV', exact: true })).toBeVisible()
    expect(await headings(page)).toEqual(['TV', 'Movies', 'Audiobooks'])
    await expect(page.getByRole('heading', { name: 'Games', exact: true })).toHaveCount(0)
    // Each shelf shows the exact total the API reports for its type.
    await expect(page.locator('section.shelf').filter({ has: page.getByRole('heading', { name: 'Movies', exact: true }) }).getByText('3 items', { exact: true })).toBeVisible()
})

test('moving a shelf saves the new order to the account and it survives a reload', async ({ page }) => {
    const state = await open(page, { shelves: ['movie', 'tv', 'audiobook'] })
    await page.goto('/library')
    await expect(page.getByRole('heading', { name: 'Movies', exact: true })).toBeVisible()
    await startReordering(page)
    await page.getByRole('button', { name: 'Move TV earlier' }).click()
    await expect(page.getByRole('dialog').getByRole('status').filter({ hasText: 'TV moved.' })).toBeVisible()
    expect(state.saves).toEqual([['tv', 'movie', 'audiobook']])
    await page.reload()
    await expect(page.getByRole('heading', { name: 'TV', exact: true })).toBeVisible()
    expect(await headings(page)).toEqual(['TV', 'Movies', 'Audiobooks'])
})

test('a reorder that does not save returns to the previous order and says so', async ({ page }) => {
    const state = await open(page, { shelves: ['movie', 'tv'], saveFails: true })
    await page.goto('/library')
    await expect(page.getByRole('heading', { name: 'Movies', exact: true })).toBeVisible()
    await startReordering(page)
    await page.getByRole('button', { name: 'Move TV earlier' }).click()
    await expect(page.getByRole('dialog').getByRole('status').filter({ hasText: 'Could not save the order' })).toBeVisible()
    expect(await headings(page)).toEqual(['Movies', 'TV'])
    expect(state.saves).toHaveLength(1)
})

test('the first shelf cannot move earlier and the last cannot move later', async ({ page }) => {
    await open(page, { shelves: ['movie', 'tv'] })
    await page.goto('/library')
    await startReordering(page)
    await expect(page.getByRole('button', { name: 'Move Movies earlier' })).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Move TV later' })).toBeDisabled()
    await page.getByRole('button', { name: 'Done' }).click()
    await expect(page.getByRole('button', { name: 'Move TV later' })).toHaveCount(0)
})

test('resetting shelf order saves the default order', async ({ page }) => {
    const state = await open(page, { shelves: ['tv', 'movie', 'game'] })
    await page.goto('/library')
    await startReordering(page)
    await page.getByRole('button', { name: 'Reset to Default' }).click()
    await expect(page.getByRole('dialog').getByRole('status').filter({ hasText: 'Shelf order reset to default.' })).toBeVisible()
    expect(state.saves).toEqual([['movie', 'tv', 'game']])
})

test('View all opens the grid for that type, and the All Media tab returns to the shelves', async ({ page }) => {
    await open(page, { shelves: ['movie', 'tv'] })
    await page.goto('/library')
    await page.getByRole('button', { name: 'View all TV' }).click()
    await expect(page.getByRole('group', { name: 'Library sections' }).getByRole('button', { name: 'TV' })).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('group', { name: 'Library sections' }).getByRole('button', { name: 'All Media' }).click()
    expect(await headings(page)).toEqual(['Movies', 'TV'])
})

test('the shelves view has no accessibility violations', async ({ page }) => {
    await open(page, { shelves: ['movie', 'tv', 'game', 'album', 'audiobook'] })
    await page.goto('/library')
    await expect(page.getByRole('heading', { name: 'Audiobooks', exact: true })).toBeVisible()
    const results = await new AxeBuilder({ page }).analyze()
    expect(results.violations).toEqual([])
})

// Ticket 05: a phone-width reorder still saves, the controls stay touch-sized, and the page does not overflow.
test('a reorder at phone width saves, its controls are at least 44px tall, and the page does not overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const state = await open(page, { shelves: ['movie', 'tv', 'audiobook'] })
    await page.goto('/library')
    await expect(page.getByRole('heading', { name: 'Movies', exact: true })).toBeVisible()
    await startReordering(page)
    for (const name of ['Move TV earlier', 'Move TV later', 'View all TV']) {
        const box = await page.getByRole('button', { name }).boundingBox()
        expect(box && box.height).toBeGreaterThanOrEqual(44)
    }
    await page.getByRole('button', { name: 'Move TV earlier' }).click()
    await expect(page.getByRole('dialog').getByRole('status').filter({ hasText: 'TV moved.' })).toBeVisible()
    expect(state.saves).toEqual([['tv', 'movie', 'audiobook']])
    expect(await headings(page)).toEqual(['TV', 'Movies', 'Audiobooks'])
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

// Ticket 05: signing out removes the previous account's shelves and titles from the page.
test('signing out removes the previous account’s shelves and titles from the page', async ({ page }) => {
    await open(page, { shelves: ['movie', 'tv'] })
    await page.goto('/library')
    await expect(page.getByRole('heading', { name: 'Movies', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: /movie title 1/ })).toBeVisible()
    await page.route('**/api/v1/auth/logout', route => route.fulfill({ status: 204, body: '' }))
    await page.getByRole('button', { name: 'Person' }).click()
    await page.getByRole('button', { name: 'Sign Out' }).click()
    await expect(page.getByRole('heading', { name: 'Movies', exact: true })).toHaveCount(0)
    await expect(page.getByText('movie title 1')).toHaveCount(0)
})


test('a library answer without a count shows no count, never "undefined items" or "NaN items"', async ({ page }) => {
    await page.route('**/api/v1/**', route => {
        const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'requester', displayName: 'Person' }, capabilities: capabilitiesFor('requester'), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path === '/account/preferences') return route.fulfill({ json: { libraryShelves: ['movie', 'tv'] } })
        if (path === '/notifications/summary') return route.fulfill({ json: { unread: 0 } })
        return fallback(route)
    })
    await page.goto('/library')
    await expect(page.getByRole('heading', { name: 'Library', level: 1 })).toBeVisible()
    await expect(page.getByText('Nothing in Movies yet.')).toBeVisible()
    await expect(page.locator('main')).not.toContainText(/undefined|NaN/)
})
