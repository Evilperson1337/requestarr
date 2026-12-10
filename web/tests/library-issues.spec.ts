import { expect, test, type Page } from './contract'
import { fallback } from './api-defaults'
import AxeBuilder from '@axe-core/playwright'
import { capabilitiesFor } from './capabilities'

const kinds = {
    movie: [['video', 'Video'], ['audio', 'Audio'], ['subtitles', 'Subtitles'], ['wrong_item', 'Wrong item'], ['other', 'Other']],
    tv: [['video', 'Video'], ['audio', 'Audio'], ['subtitles', 'Subtitles'], ['wrong_item', 'Wrong item'], ['other', 'Other']],
    album: [['audio', 'Audio'], ['missing_tracks', 'Missing or wrong tracks'], ['wrong_tags', 'Wrong tags or artwork'], ['other', 'Other']],
    game: [['no_boot', "Doesn't boot or launch"], ['wrong_region', 'Wrong region'], ['wrong_version', 'Wrong version or platform'], ['missing_files', 'Missing files'], ['other', 'Other']],
} as const
const item = (id: string, title: string, mediaType: keyof typeof kinds, extra: object = {}) => ({
    id, title, year: 2016, mediaType, source: 'Plex', sourceKind: 'plex', addedAt: '2026-11-01T12:00:00Z', openIssues: 0,
    issueKinds: kinds[mediaType].map(([kind, label]) => ({ kind, label })), ...extra,
})
const issue = (id: string, title: string, extra: object = {}) => ({
    id, libraryItemId: 'a', title, mediaType: 'movie', source: 'Plex', kind: 'subtitles', kindLabel: 'Subtitles', part: {}, status: 'open', reporters: 1,
    goneFromLibrary: false, createdAt: '2026-11-01T12:00:00Z', updatedAt: '2026-11-01T12:00:00Z', ...extra,
})

type Calls = { method: string; path: string; search: string; body?: any }[]

async function mock(page: Page, role: string, handlers: (path: string, url: URL, method: string, body: any) => unknown | undefined = () => undefined) {
    const calls: Calls = []
    await page.route('**/api/v1/**', route => {
        const request = route.request(), url = new URL(request.url()), path = url.pathname.replace('/api/v1', '')
        const body = request.method() === 'GET' ? undefined : request.postDataJSON?.() ?? undefined
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role, displayName: 'User' }, capabilities: capabilitiesFor(role), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        calls.push({ method: request.method(), path, search: url.search, body })
        const custom = handlers(path, url, request.method(), body)
        if (custom !== undefined) return route.fulfill(custom as any)
        if (path === '/account/preferences') return route.fulfill({ json: { libraryShelves: ['movie', 'tv', 'game', 'album', 'audiobook'] } })
        if (path === '/library/items') return route.fulfill({ json: { items: [], nextCursor: null, total: 0 } })
        if (path === '/issues/summary') return route.fulfill({ json: { open: 0 } })
        if (path === '/issues') return route.fulfill({ json: { items: [], nextCursor: null } })
        return fallback(route)
    })
    return calls
}

test('the Library lists one media type at a time and loads more on request', async ({ page }) => {
    const calls = await mock(page, 'viewer', (path, url) => {
        if (path !== '/library/items') return undefined
        const type = url.searchParams.get('type') as keyof typeof kinds
        if (type === 'movie' && !url.searchParams.get('cursor')) return { json: { items: [item('a', 'Arrival', 'movie', { artworkUrl: '/api/v1/library/items/a/artwork' })], nextCursor: 'c2', total: 1 } }
        if (type === 'movie') return { json: { items: [item('b', 'Blade Runner', 'movie')], nextCursor: null, total: 1 } }
        return { json: { items: [item('g', 'Hades II', 'game', { year: undefined, detail: 'Windows', source: 'RomM', sourceKind: 'romm' })], nextCursor: null, total: 1 } }
    })
    await page.goto('/library')
    // Paging and the type filter live in the grid, which opens from a shelf (ticket 05).
    await page.getByRole('button', { name: 'View all Movies' }).click()
    const grid = page.getByRole('list', { name: 'Movies' })
    await expect(grid.getByRole('button', { name: 'Arrival 2016 · Plex' })).toBeVisible()
    await page.getByRole('button', { name: 'Show More' }).click()
    await expect(grid.getByRole('listitem')).toHaveCount(2)
    expect(calls.map(c => c.search).filter(s => s.includes('cursor'))).toEqual(['?type=movie&limit=48&cursor=c2'])
    await page.getByRole('button', { name: 'Games', exact: true }).click()
    await expect(page.getByRole('list', { name: 'Games' }).getByRole('button', { name: /Hades II/ })).toBeVisible()
    await expect(page.locator('.railCover.game')).toHaveCount(1)
    await expect(page.getByRole('list', { name: 'Games' })).toContainText('Windows · RomM')
})

test('search and the library filter are sent to the server', async ({ page }) => {
    const calls = await mock(page, 'viewer')
    await page.goto('/library')
    await page.getByRole('button', { name: 'View all Movies' }).click()
    await page.getByLabel('Search the Library').fill('arrival')
    await page.getByRole('button', { name: /^Filters/ }).click()
    await page.getByLabel('Library', { exact: true }).selectOption('plex')
    await expect.poll(() => calls.some(c => c.search.includes('q=arrival') && c.search.includes('source=plex'))).toBe(true)
    await expect(page.getByRole('heading', { name: 'No titles match “arrival”.' })).toBeVisible()
})

test('anyone can report an issue with an item; Other needs words; the kinds fit the media type', async ({ page }) => {
    const calls = await mock(page, 'viewer', (path, _url, method) => {
        if (path === '/library/items') return { json: { items: [item('a', 'Arrival', 'movie', { link: 'https://plex.example/web#!/x', openIssues: 2 })], nextCursor: null, total: 1 } }
        if (path === '/issues' && method === 'POST') return { status: 201, json: { issue: issue('i1', 'Arrival'), joined: false } }
        return undefined
    })
    await page.goto('/library')
    await page.getByRole('button', { name: 'View all Movies' }).click()
    await page.getByRole('button', { name: /Arrival/ }).click()
    const dialog = page.getByRole('dialog', { name: /Arrival/ })
    await expect(dialog.getByRole('link', { name: 'Open in Plex' })).toHaveAttribute('href', 'https://plex.example/web#!/x')
    await expect(dialog.getByRole('status').filter({ hasText: 'open issues' })).toHaveText('2 open issues across the available copies.')
    await dialog.getByRole('button', { name: 'Report an Issue' }).click()
    await expect(dialog.getByRole('radio')).toHaveCount(5)
    await dialog.getByRole('radio', { name: 'Other' }).check()
    await dialog.getByRole('radio', { name: 'Other' }).press('Enter')
    expect(calls.filter(c => c.method === 'POST' && c.path === '/issues')).toHaveLength(0)
    await dialog.getByRole('button', { name: 'Continue' }).click()
    await expect(dialog.getByRole('heading', { name: 'Step 2 of 3: Affected Content' })).toBeFocused()
    await dialog.getByRole('button', { name: 'Continue' }).click()
    await expect(dialog.getByRole('button', { name: 'Send Report' })).toBeDisabled()
    await dialog.getByRole('button', { name: 'Back' }).click()
    await dialog.getByRole('button', { name: 'Back' }).click()
    await dialog.getByRole('radio', { name: 'Subtitles' }).check()
    await dialog.getByRole('button', { name: 'Continue' }).click()
    await dialog.getByRole('button', { name: 'Continue' }).click()
    expect(calls.filter(c => c.method === 'POST' && c.path === '/issues')).toHaveLength(0)
    await dialog.getByLabel('Details (Optional)').fill('out of sync')
    await dialog.getByRole('button', { name: 'Send Report' }).click()
    await expect(dialog.getByText('Thanks, your report was sent.')).toBeVisible()
    expect(calls.find(c => c.method === 'POST')!.body).toEqual({ libraryItemId: 'a', kind: 'subtitles', description: 'out of sync' })
})

test('a series report can name a season and episode, a game offers game kinds, and joining says so', async ({ page }) => {
    const calls = await mock(page, 'requester', (path, url, method) => {
        if (path === '/library/items') return { json: { items: [url.searchParams.get('type') === 'game' ? item('g', 'Hades II', 'game') : item('s', 'Severance', 'tv')], nextCursor: null, total: 1 } }
        if (path === '/issues' && method === 'POST') return { status: 200, json: { issue: issue('i1', 'Severance'), joined: true } }
        return undefined
    })
    await page.goto('/library')
    await page.getByRole('button', { name: 'View all TV' }).click()
    await page.getByRole('button', { name: /Severance/ }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Report an Issue' }).click()
    await dialog.getByRole('radio', { name: 'Audio' }).check()
    await dialog.getByRole('button', { name: 'Continue' }).click()
    await dialog.getByRole('radio', { name: 'One Season or Episode' }).check()
    await expect(dialog.getByLabel('Episode Number (Optional)')).toBeDisabled()
    await dialog.getByLabel('Season Number').fill('2')
    await dialog.getByLabel('Episode Number (Optional)').fill('4')
    await dialog.getByRole('button', { name: 'Continue' }).click()
    await dialog.getByRole('button', { name: 'Send Report' }).click()
    await expect(dialog.getByText('Added to the existing report.')).toBeVisible()
    expect(calls.find(c => c.method === 'POST')!.body).toEqual({ libraryItemId: 's', kind: 'audio', part: { episodes: [{ season: 2, episode: 4 }] } })
    await dialog.getByRole('button', { name: 'Done' }).click()
    await page.getByRole('button', { name: 'Games', exact: true }).click()
    await page.getByRole('button', { name: /Hades II/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Report an Issue' }).click()
    await expect(page.getByRole('dialog').getByRole('radio', { name: 'Wrong region' })).toBeVisible()
    await expect(page.getByRole('dialog').getByRole('radio', { name: 'Subtitles' })).toHaveCount(0)
})

test('an album report can name the tracks, which load with the single item', async ({ page }) => {
    const calls = await mock(page, 'viewer', (path, _u, method) => {
        if (path === '/library/items') return { json: { items: [item('al', 'Kid A', 'album', { year: 2000 })], nextCursor: null, total: 1 } }
        if (path === '/library/items/al') return { json: item('al', 'Kid A', 'album', { tracks: [{ id: 't1', title: 'Everything in Its Right Place', position: 1 }, { id: 't2', title: 'Kid A', position: 2 }] }) }
        if (path === '/issues' && method === 'POST') return { status: 201, json: { issue: issue('i1', 'Kid A'), joined: false } }
        return undefined
    })
    await page.goto('/library')
    await page.getByRole('button', { name: 'View all Music' }).click()
    await page.getByRole('button', { name: /Kid A/ }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Report an Issue' }).click()
    await dialog.getByRole('radio', { name: 'Audio' }).check()
    await dialog.getByRole('button', { name: 'Continue' }).click()
    await dialog.getByRole('checkbox', { name: /^2 Kid A$/ }).check()
    await dialog.getByRole('button', { name: 'Continue' }).click()
    await dialog.getByRole('button', { name: 'Send Report' }).click()
    await expect(dialog.getByText('Thanks, your report was sent.')).toBeVisible()
    expect(calls.find(c => c.method === 'POST')!.body).toEqual({ libraryItemId: 'al', kind: 'audio', part: { tracks: [{ id: 't2', position: 2, title: 'Kid A' }] } })
})

test('hitting the report limit is explained', async ({ page }) => {
    await mock(page, 'viewer', (path, _u, method) => {
        if (path === '/library/items') return { json: { items: [item('a', 'Arrival', 'movie')], nextCursor: null, total: 1 } }
        if (path === '/issues' && method === 'POST') return { status: 429, json: { error: { code: 'rate_limited', message: 'slow down', requestId: 'req-test' } } }
        return undefined
    })
    await page.goto('/library')
    await page.getByRole('button', { name: 'View all Movies' }).click()
    await page.getByRole('button', { name: /Arrival/ }).click()
    await page.getByRole('button', { name: 'Report an Issue' }).click()
    await page.getByRole('radio', { name: 'Video' }).check()
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.getByRole('button', { name: 'Send Report' }).click()
    await expect(page.getByRole('alert')).toContainText('You have reported a lot of issues recently')
})

test('only administrators get an open-issue count in the sidebar', async ({ page }) => {
    await mock(page, 'admin', path => (path === '/issues/summary' ? { json: { open: 3 } } : undefined))
    await page.goto('/')
    await expect(page.getByRole('link', { name: /^Issues/ })).toContainText('3')
    const viewer = await page.context().newPage()
    await mock(viewer, 'viewer', path => (path === '/issues/summary' ? { json: { open: 3 } } : undefined))
    await viewer.goto('/')
    await expect(viewer.getByRole('link', { name: 'Issues', exact: true })).toBeVisible()
})

test('opens an accessible issue from a library item without leaving the Library', async ({ page }) => {
    const calls = await mock(page, 'viewer', (path, _url, method) => {
        if (path === '/library/items') return { json: { items: [item('a', 'Arrival', 'movie', { openIssues: 1 })], nextCursor: null, total: 1 } }
        if (path === '/issues' && method === 'GET') return { json: { items: [issue('i1', 'Arrival')], nextCursor: null } }
        if (path === '/issues/i1') return { json: { issue: issue('i1', 'Arrival', { description: 'Subtitles are late.' }), youReported: true, reporters: [], events: [] } }
        return undefined
    })
    await page.goto('/library')
    await page.getByRole('button', { name: 'View all Movies' }).click()
    await page.getByRole('button', { name: /Arrival/ }).click()
    await page.getByRole('button', { name: 'View Issues' }).click()
    await page.getByRole('button', { name: /Subtitles · open/ }).click()
    await expect(page.getByRole('dialog').getByText('Subtitles are late.')).toBeVisible()
    expect(new URL(page.url()).pathname).toBe('/library')
    expect(calls.some(c => c.path === '/issues' && c.search.includes('libraryItemId=a'))).toBe(true)
    await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click()
    await expect(page.getByRole('dialog').getByRole('heading', { name: /Arrival/ })).toBeVisible()
})

test('the Issues list shows status and part, filters by status, and links to the detail', async ({ page }) => {
    const calls = await mock(page, 'viewer', path => path === '/issues' ? { json: { items: [issue('i1', 'Severance', { kind: 'audio', kindLabel: 'Audio', part: { seasons: [2] }, reporters: 2, goneFromLibrary: true })], nextCursor: null } } : undefined)
    await page.goto('/issues')
    const row = page.getByRole('row').filter({ hasText: 'Severance' })
    await expect(row).toContainText('Audio')
    await expect(row).toContainText('Season 2')
    await expect(row).toContainText('2 reporters')
    await expect(row).toContainText('No longer in the library')
    await expect(row.getByRole('link', { name: 'Severance', exact: true })).toHaveAttribute('href', '/issues?issueId=i1')
    await page.getByRole('button', { name: 'Resolved' }).click()
    await expect.poll(() => calls.some(c => c.path === '/issues' && c.search.includes('status=resolved'))).toBe(true)
    await page.getByRole('button', { name: 'In Progress' }).click()
    await expect.poll(() => calls.some(c => c.path === '/issues' && c.search.includes('status=in_progress'))).toBe(true)
})

test('an administrator sees the cover and a link to the item, and sets its status from a dropdown', async ({ page }) => {
    let status = 'open'
    const calls = await mock(page, 'admin', (path, _u, method) => {
        if (path === '/issues/i1' && method === 'GET') return { json: { issue: issue('i1', 'Arrival', { status, year: 2016, artworkUrl: '/api/v1/library/items/a/artwork', link: 'https://plex.example/web#!/a' }), youReported: false, reporters: [{ userId: 'r1', name: 'Sam', note: 'late', at: '2026-11-01T12:00:00Z', left: false }], events: [{ id: 'e1', type: 'reported', actorName: 'Sam', comment: 'late', at: '2026-11-01T12:00:00Z' }] } }
        if (path === '/issues/i1/status') { status = _u.searchParams.get('x') ?? status; return { json: { issue: issue('i1', 'Arrival', { status }) } } }
        return undefined
    })
    await page.route('**/api/v1/issues/i1/status', async route => { const body = route.request().postDataJSON(); status = body.status; calls.push({ method: 'POST', path: '/issues/i1/status', search: '', body }); await route.fulfill({ json: { issue: issue('i1', 'Arrival', { status }) } }) })
    await page.goto('/issues?issueId=i1')
    await expect(page.getByRole('heading', { name: 'Arrival (2016)', level: 2 })).toBeVisible()
    await expect(page.getByRole('img', { name: 'Cover for Arrival' })).toHaveAttribute('src', '/api/v1/library/items/a/artwork')
    await expect(page.getByRole('link', { name: 'Open in Plex' })).toHaveAttribute('href', 'https://plex.example/web#!/a')
    await expect(page.getByRole('list').filter({ hasText: 'Sam reported this' })).toBeVisible()
    await expect(page.getByText('Sam: late')).toBeVisible()
    const select = page.getByRole('combobox', { name: 'Status' })
    await expect(select).toHaveValue('open')
    await expect(page.getByRole('button', { name: 'Update Status' })).toBeDisabled()
    await select.selectOption('in_progress')
    await page.getByLabel('Note (Optional)').fill('re-encoding it')
    await page.getByRole('button', { name: 'Update Status' }).click()
    await expect(page.getByRole('combobox', { name: 'Status' })).toHaveValue('in_progress')
    await expect(page.locator('.issueDialogStatus')).toHaveText('In Progress')
    await page.getByRole('combobox', { name: 'Status' }).selectOption('resolved')
    await page.getByRole('button', { name: 'Update Status' }).click()
    await expect(page.locator('.issueDialogStatus')).toHaveText('Resolved')
    expect(calls.filter(c => c.path === '/issues/i1/status').map(c => c.body)).toEqual([{ status: 'in_progress', comment: 're-encoding it' }, { status: 'resolved' }])
})

test('a reporter can comment and stop following but cannot decide; a stranger gets a plain not-found', async ({ page }) => {
    const calls = await mock(page, 'requester', (path, _u, method) => {
        if (path === '/issues/i1' && method === 'GET') return { json: { issue: issue('i1', 'Arrival'), youReported: true, reporters: [], events: [] } }
        if (path === '/issues/nope') return { status: 404, json: { error: { code: 'issue_not_found', message: 'no', requestId: 'req-test' } } }
        return { status: 404, json: { error: { code: 'not_found', message: 'unmocked', requestId: 'req-test' } } }
    })
    await page.goto('/issues?issueId=i1')
    await expect(page.getByRole('combobox', { name: 'Status' })).toHaveCount(0)
    await page.getByLabel('Add a comment').fill('still late')
    await page.getByRole('button', { name: 'Comment' }).click()
    await expect.poll(() => calls.some(c => c.path === '/issues/i1/comments' && c.body.text === 'still late')).toBe(true)
    await page.getByRole('button', { name: 'Stop Following' }).click()
    await expect.poll(() => calls.some(c => c.method === 'DELETE' && c.path === '/issues/i1/reporter')).toBe(true)
    await page.goto('/issues?issueId=nope')
    await expect(page.getByRole('heading', { name: 'Issue not found' })).toBeVisible()
})

for (const [name, open] of [
    ['Library', async (page: Page) => { await page.goto('/library'); await page.getByRole('button', { name: 'View all Movies' }).click(); await expect(page.getByRole('button', { name: /Arrival/ })).toBeVisible() }],
    ['Library report dialog', async (page: Page) => { await page.goto('/library'); await page.getByRole('button', { name: 'View all Movies' }).click(); await page.getByRole('button', { name: /Arrival/ }).click(); await page.getByRole('button', { name: 'Report an Issue' }).click(); await expect(page.getByRole('radio').first()).toBeVisible() }],
    ['Issues', async (page: Page) => { await page.goto('/issues'); await expect(page.getByRole('link', { name: /Severance/ })).toBeVisible() }],
    ['Issue detail', async (page: Page) => { await page.goto('/issues?issueId=i1'); await expect(page.getByRole('heading', { name: 'Arrival', level: 2 })).toBeVisible() }],
] as const) {
    for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
        test(`${name} has no axe violations or horizontal scroll at ${size.width}px`, async ({ page }) => {
            await page.setViewportSize(size)
            await mock(page, 'admin', (path, _u, method) => {
                if (path === '/library/items') return { json: { items: [item('a', 'Arrival', 'movie')], nextCursor: null, total: 1 } }
                if (path === '/issues' && method === 'GET') return { json: { items: [issue('i1', 'Severance')], nextCursor: null } }
                if (path === '/issues/i1') return { json: { issue: issue('i1', 'Arrival'), youReported: false, reporters: [], events: [{ id: 'e', type: 'reported', actorName: 'Sam', at: '2026-11-01T12:00:00Z' }] } }
                return undefined
            })
            await open(page)
            const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
            expect(results.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`)).toEqual([])
            expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
        })
    }
}

test('an item shows what its library says about it and opens in its source with a button', async ({ page }) => {
    await mock(page, 'viewer', (path) => {
        const arrival = item('a', 'Arrival', 'movie', { link: 'https://plex.example/web#!/x' })
        if (path === '/library/items') return { json: { items: [arrival], nextCursor: null, total: 1 } }
        if (path === '/library/items/a') return { json: { ...arrival, details: { synopsis: 'A linguist is recruited to talk to visitors.', rating: 7.6, contentRating: 'PG-13', genres: ['Drama', 'Sci-Fi'], runtimeMinutes: 116 } } }
        return undefined
    })
    await page.goto('/library')
    await page.getByRole('button', { name: 'View all Movies' }).click()
    await page.getByRole('button', { name: /Arrival/ }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('region', { name: 'Synopsis' })).toContainText('A linguist is recruited')
    await expect(dialog).toContainText('1h 56m')
    await expect(dialog).toContainText('PG-13')
    await expect(dialog).toContainText('7.6/10')
    await expect(dialog.getByRole('list', { name: 'Genres' })).toContainText('Sci-Fi')
    const open = dialog.getByRole('link', { name: 'Open in Plex (opens in a new tab)' })
    await expect(open).toHaveClass(/button/)
    await expect(open.locator('img.providerLogo')).toHaveCount(1)
    await expect(open).toHaveAttribute('href', 'https://plex.example/web#!/x')
    await expect(open).toHaveAttribute('target', '_blank')
})

test('every library source shows its own logo on Open in, and the image loads', async ({ page }) => {
    const sources = [['Plex', 'plex'], ['Jellyfin', 'jellyfin'], ['Navidrome', 'navidrome'], ['RomM', 'romm'], ['Audiobookshelf', 'audiobookshelf']] as const
    for (const [name, slug] of sources) {
        await mock(page, 'viewer', (path) => {
            const entry = item('a', 'Arrival', 'movie', { source: name, sourceKind: slug, link: `https://${slug}.example/x` })
            if (path === '/library/items') return { json: { items: [entry], nextCursor: null, total: 1 } }
            if (path === '/library/items/a') return { json: { ...entry, details: { synopsis: 'x', genres: [] } } }
            return undefined
        })
        await page.goto('/library')
        await page.getByRole('button', { name: 'View all Movies' }).click()
        await page.getByRole('button', { name: /Arrival/ }).click()
        const logo = page.getByRole('dialog').getByRole('link', { name: new RegExp(`Open in ${name}`) }).locator('img.providerLogo')
        await expect(logo, name).toHaveCount(1)
        expect(await logo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth), name).toBeGreaterThan(0)
    }
})
