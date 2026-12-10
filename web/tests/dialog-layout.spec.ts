import { expect, test, type Locator, type Page } from './contract'
import { fallback } from './api-defaults'
import { capabilitiesFor } from './capabilities'

// Nothing in a media dialog may touch its edges: every preview type and the issue report
// keep their headings and body text inside the dialog's padding.

const item = (type: string, title: string) => ({ ID: '66666666-6666-4666-8666-666666666666', MediaType: type, Provider: 'x', ProviderID: 'p', Title: title, Year: 2000, ArtworkURL: '', ArtworkKind: 'square', ExternalURL: 'https://example.test/x', Metadata: { synopsis: 'A synopsis.', authors: ['Andy Weir'] } })
const preview = { availability: 'unknown', canRequest: true, canSubscribe: false, canExtend: false }
const cases = {
    game: { Item: item('game', 'Outer Wilds'), Game: { overview: 'A synopsis.' }, Platforms: [{ key: 'pc', name: 'PC' }], Preview: preview },
    album: { Item: item('album', 'Radiohead — Kid A'), Music: { artists: ['Radiohead'], appearsOn: [] }, Platforms: [], Preview: preview },
    song: { Item: item('song', 'Radiohead — Idioteque'), Music: { artists: ['Radiohead'], appearsOn: ['Kid A'] }, Platforms: [], Preview: preview },
    audiobook: { Item: item('audiobook', 'Project Hail Mary'), Platforms: [], Preview: preview },
}

async function inset(dialog: Locator, part: Locator) {
    const outer = await dialog.boundingBox(), inner = await part.boundingBox()
    return Math.min(inner!.x - outer!.x, outer!.x + outer!.width - inner!.x - inner!.width, inner!.y - outer!.y)
}

async function open(page: Page, routes: (path: string) => unknown) {
    await page.route('**/api/v1/**', route => {
        const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u', role: 'requester', displayName: 'U' }, capabilities: capabilitiesFor('requester'), csrfToken: 'c', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        const body = routes(path)
        return body === undefined ? fallback(route) : route.fulfill({ json: body })
    })
}

for (const [type, resolved] of Object.entries(cases)) for (const width of [1440, 390]) {
    test(`the ${type} preview keeps its text off the dialog edges at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 })
        await open(page, path => path.endsWith('/resolve') ? resolved : undefined)
        await page.goto('/')
        await page.getByPlaceholder('Search or paste a link…').fill('https://example.test/x')
        await page.getByRole('button', { name: 'Preview', exact: true }).click()
        const dialog = page.getByRole('dialog')
        for (const part of await dialog.locator('.movieContent h3, .movieContent legend, .movieContent p, .movieHeading h2').all()) {
            if (await part.isVisible()) expect(await inset(dialog, part)).toBeGreaterThanOrEqual(12)
        }
        await expect(dialog.getByRole('region', { name: 'Request and Availability' })).toBeVisible()
        await expect(dialog.getByRole('heading', { level: 2 })).not.toContainText(/—|\(2000\)/)
    })
}

for (const width of [1440, 390]) {
    test(`the issue report header is compact and inside the dialog at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 })
        const movie = { id: 'm1', title: 'Arrival', year: 2016, mediaType: 'movie', artworkUrl: '', source: 'Plex', sourceKind: 'plex', addedAt: '2026-01-01T00:00:00Z', detail: '', openIssues: 0, issueKinds: [{ kind: 'video', label: 'Video' }] }
        await open(page, path => path === '/account/preferences' ? { libraryShelves: ['movie'] } : path === '/library/items' ? { items: [movie], nextCursor: null, total: 1 } : path === '/library/items/m1' ? movie : undefined)
        await page.goto('/library')
        await page.getByRole('button', { name: /Arrival/ }).click()
        const dialog = page.getByRole('dialog')
        await dialog.getByRole('button', { name: 'Report an Issue' }).click()
        const eyebrow = dialog.locator('.movieKind')
        await expect(eyebrow).toHaveText('Library / Movie')
        expect(await inset(dialog, eyebrow)).toBeGreaterThanOrEqual(12)
        expect((await dialog.locator('.movieHero').boundingBox())!.height).toBeLessThan(200)
    })
}
