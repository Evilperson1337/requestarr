import { expect, test, type Locator, type Page } from '@playwright/test'
import { capabilitiesFor } from './capabilities'

// Open-item 20: every dialog, opened at phone width, has its title and close button reachable,
// and the close button is the element at its own centre (the app header does not cover it).

test.use({ viewport: { width: 390, height: 844 } })

async function expectCloseReachable(page: Page, dialog: Locator, closeName = 'Close') {
    const close = dialog.getByRole('button', { name: closeName, exact: true })
    await expect(close).toBeVisible()
    const box = await close.boundingBox()
    const dialogBox = await dialog.boundingBox()
    expect(box && dialogBox).toBeTruthy()
    expect(box!.y).toBeGreaterThanOrEqual(dialogBox!.y - 1)
    expect(box!.x + box!.width).toBeLessThanOrEqual(dialogBox!.x + dialogBox!.width + 1)
    const hit = await page.evaluate(({ x, y }) => {
        const el = document.elementFromPoint(x, y)
        return el?.closest('button')?.getAttribute('aria-label') ?? el?.textContent?.trim() ?? el?.tagName ?? ''
    }, { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 })
    expect(hit, 'the element at the close button centre').toBe(closeName)
}

function session(role: string) {
    return { user: { id: 'u1', role, displayName: 'Person', email: 'p@example.test' }, capabilities: capabilitiesFor(role), csrfToken: 'csrf' }
}

const movie = {
    Item: { ID: '11111111-1111-4111-8111-111111111111', MediaType: 'movie', Provider: 'tmdb', Title: 'Fixture movie', Year: 2026, ArtworkURL: '', ArtworkKind: 'poster', ExternalURL: 'https://www.themoviedb.org/movie/1762506' }, Platforms: [],
    Movie: { overview: 'An official synopsis.', runtime: 145, genres: ['Adventure'], releaseDate: '2026-01-01', releaseStatus: 'Released', score: 7.8, ratingCount: 120 },
    Preview: { availability: 'unknown', canRequest: true, canSubscribe: false },
}

test('the movie preview dialog keeps its close button reachable', async ({ page }) => {
    await page.route('**/api/v1/**', route => {
        const path = new URL(route.request().url()).pathname
        if (path.endsWith('/auth/me')) return route.fulfill({ json: session('requester') })
        if (path.endsWith('/resolve')) return route.fulfill({ json: movie })
        return route.fulfill({ json: { items: [], nextCursor: null } })
    })
    await page.goto('/')
    await page.getByPlaceholder('Search or paste a link…').fill('https://www.themoviedb.org/movie/1762506-fixture')
    await page.getByRole('button', { name: 'Preview', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: /Fixture movie/ })
    await expect(dialog).toBeVisible()
    // The movie preview's own close control is labelled for what it closes.
    await expectCloseReachable(page, dialog, 'Close Preview')
})

test('the library item dialog keeps its close button reachable', async ({ page }) => {
    const items = Array.from({ length: 2 }, (_, i) => ({ id: `movie-${i}`, title: `movie title ${i + 1}`, year: 2020, mediaType: 'movie', artworkUrl: '', source: 'Plex', sourceKind: 'plex', addedAt: '2026-01-01T00:00:00Z', detail: '', openIssues: 0, issueKinds: [] }))
    await page.route('**/api/v1/**', route => {
        const url = new URL(route.request().url()), path = url.pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: session('requester') })
        if (path === '/account/preferences') return route.fulfill({ json: { libraryShelves: ['movie'] } })
        if (path === '/library/items') return route.fulfill({ json: { items, nextCursor: null, total: items.length } })
        if (path.startsWith('/library/items/')) return route.fulfill({ json: { ...items[0], tracks: [] } })
        if (path === '/notifications/summary') return route.fulfill({ json: { unread: 0 } })
        return route.fulfill({ json: { items: [], nextCursor: null, configured: false, enabled: false, open: 0, requested: 0, unread: 0 } })
    })
    await page.goto('/library')
    await page.getByRole('button', { name: 'View all Movies ›' }).click()
    await page.getByRole('button', { name: /movie title 1/ }).click()
    const dialog = page.getByRole('dialog', { name: /movie title 1/ })
    await expect(dialog).toBeVisible()
    await expectCloseReachable(page, dialog, 'Close Preview')
})

test('the change-role dialog keeps its close button reachable', async ({ page }) => {
    const users = [{ id: 'u-ana', email: 'ana@example.test', displayName: 'Ana', role: 'requester', canRequest: true, builtin: false, createdAt: '2026-01-01T00:00:00Z', roleChoices: ['viewer', 'requester'] }]
    await page.route('**/api/v1/**', route => {
        const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: session('superuser') })
        if (path === '/admin/users') return route.fulfill({ json: { users } })
        if (path === '/notifications/summary') return route.fulfill({ json: { unread: 0 } })
        return route.fulfill({ json: { items: [], nextCursor: null, configured: false, enabled: false, revision: 0, grantableRoles: [], grants: [], autoApproveTypes: [] } })
    })
    await page.goto('/settings?tab=users')
    await page.getByRole('button', { name: 'Change role for Ana' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expectCloseReachable(page, dialog)
})

test('the game preview dialog keeps its close button reachable', async ({ page }) => {
    const game = {
        Item: { ID: 'c1', MediaType: 'game', Provider: 'igdb', Title: 'Outer Wilds', Year: 2019, ArtworkURL: '', ArtworkKind: 'poster', ExternalURL: '' },
        Platforms: [{ providerId: '6', key: 'pc', name: 'PC' }],
        Preview: { availability: 'unknown', canRequest: true, canSubscribe: false },
    }
    await page.route('**/api/v1/**', route => {
        const path = new URL(route.request().url()).pathname
        if (path.endsWith('/auth/me')) return route.fulfill({ json: session('requester') })
        if (path.endsWith('/resolve')) return route.fulfill({ json: game })
        return route.fulfill({ json: { items: [], nextCursor: null } })
    })
    await page.goto('/')
    await page.getByPlaceholder('Search or paste a link…').fill('https://www.igdb.com/games/outer-wilds')
    await page.getByRole('button', { name: 'Preview', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: /Outer Wilds/ })
    await expect(dialog).toBeVisible()
    await expectCloseReachable(page, dialog, 'Close Preview')
})
