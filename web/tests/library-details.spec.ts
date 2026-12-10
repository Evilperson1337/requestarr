import { expect, test, type Page } from './contract'
import { fallback } from './api-defaults'
import AxeBuilder from '@axe-core/playwright'
import { capabilitiesFor } from './capabilities'

// Ticket 06: the details dialog shows what each library says for each media type,
// links only where the library gives a link, and says plainly when metadata is
// unknown or only partly given. Nothing is simulated.

const base = { addedAt: '2026-01-01T00:00:00Z', openIssues: 0, issueKinds: [] as { kind: string; label: string }[], sourceKind: 'plex', source: 'Plex' }

async function openDetails(page: Page, type: string, item: Record<string, unknown>, detail?: Record<string, unknown>, detailDelayMs = 0) {
    await page.route('**/api/v1/**', async route => {
        const request = route.request(), url = new URL(request.url()), path = url.pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'requester', displayName: 'Person' }, capabilities: capabilitiesFor('requester'), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path === '/account/preferences') return route.fulfill({ json: { libraryShelves: [type] } })
        if (path === `/library/items/${item.id}`) {
            if (detailDelayMs) await new Promise(resolve => setTimeout(resolve, detailDelayMs))
            return route.fulfill({ json: detail ?? item })
        }
        if (path === '/library/items') return route.fulfill({ json: { items: [item], nextCursor: null, total: 1 } })
        if (path === '/notifications/summary') return route.fulfill({ json: { unread: 0 } })
        return fallback(route)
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
    await expect(dialog.locator('.libOpen .providerLogo')).toHaveCSS('filter', 'none')
    await expect(dialog.getByText('doesn’t give a link')).toHaveCount(0)
    await expect(dialog.locator('.movieKind')).toHaveText('Movie · 2016')
    await dialog.getByText('Source Details').click()
    await expect(dialog.getByText('Item ID')).toBeVisible()
    await expect(dialog.locator('.libPresence')).toContainText('In Your Library')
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
    await expect(note).toContainText('Some details are missing from Plex')
    await expect(dialog.getByRole('heading', { name: 'Series Coverage' })).toBeVisible()
    await expect(dialog.getByText(/Presence does not establish complete coverage/)).toBeVisible()
})

test('a game with no details says the library has none yet, which differs from partial', async ({ page }) => {
    const game = { ...base, id: 'g1', title: 'Hades II', mediaType: 'game', year: 2025, link: 'https://romm.example/g1', source: 'RomM', sourceKind: 'romm' }
    const dialog = await openDetails(page, 'game', game)
    const note = dialog.locator('[data-coverage]')
    await expect(note).toHaveAttribute('data-coverage', 'unknown')
    await expect(note).toContainText('Not supplied by RomM')
    const cover = await dialog.locator('.moviePoster').boundingBox()
    expect(cover?.width && cover.height ? cover.width / cover.height : 0).toBeCloseTo(2 / 3, 4)
})

test('a detail fetch says it is loading instead of saying details are missing, then shows the result', async ({ page }) => {
    const movie = { ...base, id: 'm-loading', title: 'Arrival', mediaType: 'movie', year: 2016 }
    const dialog = await openDetails(page, 'movie', movie, { ...movie, details: fullDetails }, 1000)
    await expect(dialog.getByRole('status')).toHaveText('Loading details from Plex…')
    await expect(dialog.locator('[data-coverage]')).toHaveCount(0)
    await expect(dialog.getByText('Not supplied by this library source.')).toHaveCount(0)
    await expect(dialog.getByText(fullDetails.synopsis)).toBeVisible()
})

test('an audiobook with a runtime but no synopsis is partial and offers no report, because it has no issue kinds', async ({ page }) => {
    const book = { ...base, id: 'b1', title: 'Project Hail Mary', mediaType: 'audiobook', year: 2021, source: 'Audiobookshelf', sourceKind: 'audiobookshelf', link: 'https://abs.example/b1', details: { runtimeMinutes: 970 } }
    const dialog = await openDetails(page, 'audiobook', book)
    await expect(dialog.locator('[data-coverage]')).toHaveAttribute('data-coverage', 'partial')
    await expect(dialog.getByRole('button', { name: 'Report an Issue' })).toHaveCount(0)
    await expect(dialog.getByText('Issue reporting is not supported for this media type.')).toBeVisible()
    await expect(dialog.getByRole('region', { name: 'Synopsis' })).toContainText('Not supplied by this library source.')
})

// Audiobookshelf supplies the author, narrators, format, language, year and chapters (2026-12-08).
// The title carries no year: the eyebrow has it (reference library-details-v3, audiobook-v3).
test('an audiobook shows its author under the title and the Audiobookshelf facts, with the year only in the eyebrow', async ({ page }) => {
    const book = { ...base, id: 'b2', title: 'Project Hail Mary', mediaType: 'audiobook', year: 2021, source: 'Audiobookshelf', sourceKind: 'audiobookshelf',
        details: { synopsis: 'A lone astronaut.', runtimeMinutes: 970, authors: ['Andy Weir'], narrators: ['Ray Porter'], language: 'english', abridged: false, releaseYear: 2021, chapters: 37 } }
    const dialog = await openDetails(page, 'audiobook', book)
    await expect(dialog.getByRole('heading', { level: 2 })).toHaveText('Project Hail Mary')
    await expect(dialog.locator('.movieKind')).toHaveText('Audiobook · 2021')
    await expect(dialog.getByText('Author: Andy Weir')).toBeVisible()
    await expect(dialog.getByText('Narrated by Ray Porter')).toBeVisible()
    await expect(dialog.locator('.movieFacts')).toHaveText(/16h 10m.*Unabridged.*English.*Released 2021.*37 chapters/)
    await expect(dialog.locator('[data-coverage]')).toHaveCount(0)
})

test('an album with genres and a rating shows its tracks, and a report offers its kinds', async ({ page }) => {
    const album = { ...base, id: 'al1', title: 'Kid A', mediaType: 'album', year: 2000, source: 'Navidrome', sourceKind: 'navidrome', link: 'https://nav.example/al1', issueKinds: [{ kind: 'missing_tracks', label: 'Missing tracks' }], details: { genres: ['Electronic'], rating: 8.1 } }
    const tracks = [
        { id: 't1', title: 'Everything in Its Right Place', disc: 1, position: 1 },
        { id: 't2', title: 'Kid A', disc: 1, position: 2 },
        { id: 't3', title: 'The National Anthem', disc: 1, position: 3 },
        { id: 't4', title: 'How to Disappear Completely', disc: 1, position: 4 },
        { id: 't5', title: 'Treefingers', disc: 1, position: 5 },
        { id: 't6', title: 'Optimistic', disc: 1, position: 6 },
        { id: 't7', title: 'In Limbo', disc: 1, position: 7 },
    ]
    const dialog = await openDetails(page, 'album', album, { ...album, tracks })
    await expect(dialog.locator('[data-coverage]')).toHaveCount(0)
    await expect(dialog.getByRole('button', { name: 'Report an Issue' })).toBeVisible()
    const trackList = dialog.getByRole('region', { name: 'Tracks · Disc 1' })
    await expect(trackList.getByRole('heading', { name: 'Tracks · Disc 1' })).toBeVisible()
    await expect(trackList.getByRole('listitem')).toHaveCount(5)
    await expect(trackList.getByRole('button', { name: 'Show all 7 tracks' })).toBeVisible()
    await trackList.getByRole('button', { name: 'Show all 7 tracks' }).click()
    await expect(trackList.getByRole('listitem')).toHaveCount(7)
})

test('the details dialog has no accessibility violations', async ({ page }) => {
    const movie = { ...base, id: 'm3', title: 'Arrival', mediaType: 'movie', year: 2016, link: 'https://plex.example/web#!/m3', details: fullDetails }
    const dialog = await openDetails(page, 'movie', movie)
    await expect(dialog).toBeVisible()
    const results = await new AxeBuilder({ page }).include('[role="dialog"]').analyze()
    expect(results.violations).toEqual([])
})
