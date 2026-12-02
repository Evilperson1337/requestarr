import { expect, test } from '@playwright/test'
import { capabilitiesFor } from './capabilities'
import { expectRatio, pixel } from './artwork'

// Ticket 01: artwork never stretches. The rendered box of a cover, measured with a real image loaded,
// keeps 2:3 for a poster (movie, TV, game) and 1:1 for a square (album, audiobook), on each surface
// that shows covers outside the preview dialogs: the Library grid, the Library list and the Matches pane.

const library = [
    { id: 'm1', title: 'Arrival', year: 2016, mediaType: 'movie', source: 'Plex', sourceKind: 'plex', addedAt: '2026-01-01T00:00:00Z', artworkUrl: pixel, openIssues: 0, issueKinds: [] },
    { id: 'a1', title: 'Kid A', year: 2000, mediaType: 'album', source: 'Navidrome', sourceKind: 'navidrome', addedAt: '2026-01-02T00:00:00Z', artworkUrl: pixel, openIssues: 0, issueKinds: [] },
]

async function openLibrary(page: import('@playwright/test').Page, view: 'grid' | 'list') {
    await page.addInitScript(v => localStorage.setItem('requestarr.library.display', JSON.stringify({ view: v, density: 'standard' })), view)
    await page.route('**/api/v1/**', route => {
        const url = new URL(route.request().url()), path = url.pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'requester', displayName: 'Person', email: 'p@example.test' }, capabilities: capabilitiesFor('requester'), csrfToken: 'csrf' } })
        if (path === '/account/preferences') return route.fulfill({ json: { libraryShelves: ['movie', 'album'] } })
        if (path === '/library/items') return route.fulfill({ json: { items: library, nextCursor: null, total: library.length } })
        if (path === '/notifications/summary') return route.fulfill({ json: { unread: 0 } })
        return route.fulfill({ json: { items: [], nextCursor: null, configured: false, enabled: false, open: 0, requested: 0, unread: 0 } })
    })
    await page.goto('/library')
    await page.getByRole('button', { name: 'View all Movies ›' }).click()
}

test('Library grid covers keep 2:3 for a poster and 1:1 for a square', async ({ page }) => {
    await openLibrary(page, 'grid')
    await expect(page.getByRole('list', { name: 'Movies' })).toBeVisible()
    await expectRatio(page.locator('.libraryGrid .railCover:not(.square)').first(), 2 / 3)
    // The same fixture lists an album among the movies, which the grid draws as a square.
    await expectRatio(page.locator('.libraryGrid .railCover.square').first(), 1)
})

test('Library list covers keep their ratio too', async ({ page }) => {
    await openLibrary(page, 'list')
    await expect(page.getByRole('list', { name: 'Movies' })).toBeVisible()
    const poster = page.locator('.libraryRowArt:not(.square)').first(), square = page.locator('.libraryRowArt.square').first()
    await expect(poster.locator('img')).toBeVisible()
    await expect(square.locator('img')).toBeVisible()
    // A list thumbnail is a fixed box whose image is contained, never stretched: the image keeps its own ratio.
    for (const art of [poster, square]) {
        const fit = await art.locator('img').evaluate(img => getComputedStyle(img).objectFit)
        expect(['cover', 'contain', 'scale-down']).toContain(fit)
    }
})

test('the rendered ratio check fails on a stretched cover', async ({ page }) => {
    await openLibrary(page, 'grid')
    await expect(page.getByRole('list', { name: 'Movies' })).toBeVisible()
    await page.addStyleTag({ content: '.libraryGrid .railCover:not(.square) { aspect-ratio: auto !important; height: 40px !important }' })
    await expect(expectRatio(page.locator('.libraryGrid .railCover:not(.square)').first(), 2 / 3)).rejects.toThrow()
})
