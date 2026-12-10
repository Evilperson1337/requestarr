import { expect, test, type Page } from './contract'
import { fallback } from './api-defaults'
import { capabilitiesFor } from './capabilities'

const box = 'Search or paste a link…'
const ID = '77777777-7777-4777-8777-777777777777'
const mbid = 'b1a9c0e9-d987-4042-ae91-78d6a3267d69'

// One search row and the preview it resolves to, per search type.
const cases = [
    { type: 'game', label: 'Games', title: 'The Witcher 3',
        row: { mediaType: 'game', provider: 'igdb', providerId: '1942', ref: 'https://www.igdb.com/games/the-witcher-3', title: 'The Witcher 3', year: 2015, subtitle: 'PC', artworkUrl: '', artworkKind: 'poster' },
        resolved: { Item: { ID, MediaType: 'game', Provider: 'igdb', ProviderID: '1942', Title: 'The Witcher 3', Year: 2015, ArtworkURL: '', ArtworkKind: 'poster', ExternalURL: 'https://www.igdb.com/games/the-witcher-3' }, Platforms: [{ providerId: '6', key: 'igdb:6', name: 'PC' }], Game: { overview: '', genres: [], releaseDate: '2015-05-19', developers: [] }, Preview: { availability: 'unknown', canRequest: true, canSubscribe: false, canExtend: false } } },
    { type: 'album', label: 'Albums', title: 'The Dark Side of the Moon',
        row: { mediaType: 'album', provider: 'musicbrainz', providerId: mbid, ref: `https://musicbrainz.org/release-group/${mbid}`, title: 'The Dark Side of the Moon', year: 1973, subtitle: 'Pink Floyd', artworkUrl: '', artworkKind: 'square' },
        resolved: { Item: { ID, MediaType: 'album', Provider: 'musicbrainz', ProviderID: mbid, Title: 'Pink Floyd — The Dark Side of the Moon', Year: 1973, ArtworkURL: '', ArtworkKind: 'square', ExternalURL: `https://musicbrainz.org/release-group/${mbid}` }, Platforms: [], Music: { artists: ['Pink Floyd'], primaryType: 'Album', genres: [], tracks: [] } } },
    { type: 'song', label: 'Songs', title: 'Money',
        row: { mediaType: 'song', provider: 'musicbrainz', providerId: mbid, ref: `https://musicbrainz.org/recording/${mbid}`, title: 'Money', year: 1973, subtitle: 'Pink Floyd · 6:22', artworkUrl: '', artworkKind: 'square' },
        resolved: { Item: { ID, MediaType: 'song', Provider: 'musicbrainz', ProviderID: mbid, Title: 'Pink Floyd — Money', Year: 1973, ArtworkURL: '', ArtworkKind: 'square', ExternalURL: `https://musicbrainz.org/recording/${mbid}` }, Platforms: [], Music: { artists: ['Pink Floyd'], genres: [], tracks: [] } } },
    { type: 'audiobook', label: 'Audiobooks', title: 'Project Hail Mary',
        row: { mediaType: 'audiobook', provider: 'audible', providerId: 'B08G9PRS1K', ref: 'https://www.audible.com/pd/B08G9PRS1K', title: 'Project Hail Mary', year: 2021, subtitle: 'Andy Weir', artworkUrl: '', artworkKind: 'square' },
        resolved: { Item: { ID, MediaType: 'audiobook', Provider: 'audible', ProviderID: 'B08G9PRS1K', Title: 'Project Hail Mary', Year: 2021, ArtworkURL: '', ArtworkKind: 'square', ExternalURL: 'https://www.audible.com/pd/B08G9PRS1K', Metadata: { asin: 'B08G9PRS1K', region: 'us', authors: ['Andy Weir'], narrators: [], abridged: false, runtimeMinutes: 970 } }, Platforms: [], Preview: { availability: 'unknown', canRequest: true, canSubscribe: false, canExtend: false } } },
]

async function open(page: Page, c: (typeof cases)[number], searches: URL[] = []) {
    await page.route('**/api/v1/**', async route => {
        const url = new URL(route.request().url())
        const path = url.pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'user-1', role: 'requester', displayName: 'User' }, capabilities: capabilitiesFor('requester'), csrfToken: 'csrf-token', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path === '/search/types') return route.fulfill({ json: { types: ['movie_tv', 'game', 'album', 'song', 'audiobook'] } })
        if (path === '/search') { searches.push(url); return route.fulfill({ json: { results: [c.row], hasMore: false } }) }
        if (path === '/resolve') return route.fulfill({ json: c.resolved })
        return fallback(route)
    })
    await page.goto('/')
    await page.getByRole('radio', { name: c.label }).check()
}

for (const c of cases) {
    for (const close of ['Escape', 'Close Preview']) {
        test(`closing a ${c.type} preview with ${close} returns focus to the result row`, async ({ page }) => {
            await open(page, c)
            await page.getByPlaceholder(box).fill(c.title)
            await page.getByPlaceholder(box).press('Enter')
            const target = page.getByRole('list', { name: 'Search results' }).getByRole('button', { name: new RegExp(`^${c.title}`) })
            await target.click()
            const dialog = page.getByRole('dialog')
            await expect(dialog).toBeVisible()
            if (close === 'Escape') await page.keyboard.press('Escape')
            else await dialog.getByRole('button', { name: close, exact: true }).click()
            await expect(dialog).toHaveCount(0)
            await expect(target).toBeFocused()
        })
    }
}

test('the search panel stays focused on search and provides a labeled paste path', async ({ page }) => {
    await open(page, cases[0])
    await expect(page.getByRole('heading', { name: 'Find Something to Request' })).toBeVisible()
    await expect(page.getByLabel('Search by name, or paste a supported link or audiobook ASIN')).toBeVisible()
    await expect(page.locator('.providers')).toHaveCount(0)
})

test('search choices only include types the server has configured', async ({ page }) => {
    await page.route('**/api/v1/**', async route => {
        const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'user-1', role: 'requester', displayName: 'User' }, capabilities: capabilitiesFor('requester'), csrfToken: 'csrf-token', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path === '/search/types') return route.fulfill({ json: { types: ['game'] } })
        return fallback(route)
    })
    await page.goto('/')
    const choices = page.getByRole('radiogroup', { name: 'Search For' })
    await expect(choices).toContainText('Games')
    await expect(choices).not.toContainText('Movies & TV')
    await expect(choices).not.toContainText('Album')
})

test('Include singles & EPs lives in the URL: set, reloaded, and restored by Back and Forward', async ({ page }) => {
    const searches: URL[] = []
    await open(page, cases[1], searches)
    const input = page.getByPlaceholder(box)
    const singles = page.getByRole('checkbox', { name: 'Include singles & EPs' })
    await input.fill('moon')
    await input.press('Enter')
    await expect(page).toHaveURL(/\?q=moon&type=album$/)
    await singles.check()
    await expect(page).toHaveURL(/\?q=moon&type=album&singles=true$/)
    expect(searches.at(-1)?.searchParams.get('singles')).toBe('true')

    await page.reload()
    await expect(singles).toBeChecked()
    await expect(input).toHaveValue('moon')
    await expect.poll(() => searches.at(-1)?.searchParams.get('singles')).toBe('true')

    await singles.uncheck()
    await expect(page).toHaveURL(/\?q=moon&type=album$/)
    await page.goBack()
    await expect(page).toHaveURL(/\/$/)
    await page.goForward()
    await expect(page).toHaveURL(/\?q=moon&type=album$/)
    await expect(singles).not.toBeChecked()
    await singles.check()
    await page.goBack()
    await page.goForward()
    await expect(page).toHaveURL(/singles=true/)
    await expect(singles).toBeChecked()
})
