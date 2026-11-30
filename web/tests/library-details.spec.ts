import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { capabilitiesFor } from './capabilities'

// Ticket 06: the details dialog shows what each library says for each media type,
// links only where the library gives a link, and says plainly when metadata is
// unknown or only partly given. Nothing is simulated.

const base = { addedAt: '2026-01-01T00:00:00Z', openIssues: 0, issueKinds: [] as { kind: string; label: string }[], sourceKind: 'plex', source: 'Plex' }

async function openDetails(page: Page, type: string, item: Record<string, unknown>, detail?: Record<string, unknown>) {
    await page.route('**/api/v1/**', route => {
        const request = route.request(), url = new URL(request.url()), path = url.pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'requester', displayName: 'Person' }, capabilities: capabilitiesFor('requester'), csrfToken: 'csrf' } })
        if (path === '/account/preferences') return route.fulfill({ json: { libraryShelves: [type] } })
        if (path === `/library/items/${item.id}`) return route.fulfill({ json: detail ?? item })
        if (path === '/library/items') return route.fulfill({ json: { items: [item], nextCursor: null } })
        if (path === '/notifications/summary') return route.fulfill({ json: { unread: 0 } })
        return route.fulfill({ json: { items: [], nextCursor: null, configured: false, enabled: false, open: 0, requested: 0, unread: 0 } })
    })
    await page.goto('/library')
    await page.getByRole('button', { name: `View all ${type === 'movie' ? 'Movies' : type === 'tv' ? 'TV' : type === 'album' ? 'Music' : type === 'game' ? 'Games' : 'Audiobooks'}` }).click()
    await page.getByRole('button', { name: new RegExp(String(item.title)) }).click()
    return page.getByRole('dialog', { name: new RegExp(String(item.title)) })
}

const fullDetails = { synopsis: 'A linguist is recruited.', rating: 7.6, contentRating: 'PG-13', genres: ['Drama'], runtimeMinutes: 116 }

test('a movie with complete details shows no gap notice and an Open in link to its library', async ({ page }) => {
    const movie = { ...base, id: 'm1', title: 'Arrival', mediaType: 'movie', year: 2016, link: 'https://plex.example/web#!/m1', details: fullDetails }
    const dialog = await openDetails(page, 'movie', movie)
    await expect(dialog.locator('[data-coverage]')).toHaveCount(0)
    await expect(dialog.getByRole('link', { name: /Open in Plex/ })).toHaveAttribute('href', 'https://plex.example/web#!/m1')
    await expect(dialog.getByText('doesn’t give a link')).toHaveCount(0)
})

test('a movie whose library gives no link says so and shows no Open in link', async ({ page }) => {
    const movie = { ...base, id: 'm2', title: 'Nolink', mediaType: 'movie', year: 2020, details: fullDetails }
    const dialog = await openDetails(page, 'movie', movie)
    await expect(dialog.getByText('Plex doesn’t give a link to this title.')).toBeVisible()
    await expect(dialog.getByRole('link', { name: /Open in/ })).toHaveCount(0)
})

test('a series with only some details says the library has some, not all', async ({ page }) => {
    const show = { ...base, id: 't1', title: 'Severance', mediaType: 'tv', year: 2022, link: 'https://plex.example/web#!/t1', details: { genres: ['Thriller'] } }
    const dialog = await openDetails(page, 'tv', show)
    const note = dialog.locator('[data-coverage]')
    await expect(note).toHaveAttribute('data-coverage', 'partial')
    await expect(note).toContainText('has some details for this title, not all of them')
})

test('a game with no details says the library has none yet, which differs from partial', async ({ page }) => {
    const game = { ...base, id: 'g1', title: 'Hades II', mediaType: 'game', year: 2025, link: 'https://romm.example/g1', source: 'RomM', sourceKind: 'romm' }
    const dialog = await openDetails(page, 'game', game)
    const note = dialog.locator('[data-coverage]')
    await expect(note).toHaveAttribute('data-coverage', 'unknown')
    await expect(note).toContainText('We don’t have details for this title from RomM yet.')
})

test('an audiobook with a runtime but no synopsis is partial and offers no report, because it has no issue kinds', async ({ page }) => {
    const book = { ...base, id: 'b1', title: 'Project Hail Mary', mediaType: 'audiobook', year: 2021, source: 'Audiobookshelf', sourceKind: 'audiobookshelf', link: 'https://abs.example/b1', details: { runtimeMinutes: 970 } }
    const dialog = await openDetails(page, 'audiobook', book)
    await expect(dialog.locator('[data-coverage]')).toHaveAttribute('data-coverage', 'partial')
    await expect(dialog.getByRole('button', { name: 'Report an issue' })).toHaveCount(0)
})

test('an album with genres and a rating is complete, and a report offers its kinds', async ({ page }) => {
    const album = { ...base, id: 'al1', title: 'Kid A', mediaType: 'album', year: 2000, source: 'Navidrome', sourceKind: 'navidrome', link: 'https://nav.example/al1', issueKinds: [{ kind: 'wrong_tracks', label: 'Wrong tracks' }], details: { genres: ['Electronic'], rating: 8.1 } }
    const dialog = await openDetails(page, 'album', album)
    await expect(dialog.locator('[data-coverage]')).toHaveCount(0)
    await expect(dialog.getByRole('button', { name: 'Report an issue' })).toBeVisible()
})

test('the details dialog has no accessibility violations', async ({ page }) => {
    const movie = { ...base, id: 'm3', title: 'Arrival', mediaType: 'movie', year: 2016, link: 'https://plex.example/web#!/m3', details: fullDetails }
    const dialog = await openDetails(page, 'movie', movie)
    await expect(dialog).toBeVisible()
    const results = await new AxeBuilder({ page }).include('[role="dialog"]').analyze()
    expect(results.violations).toEqual([])
})
