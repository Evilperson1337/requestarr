import { expect, test, type Page } from './contract'
import { fallback } from './api-defaults'
import AxeBuilder from '@axe-core/playwright'
import { sessionFixture } from './capabilities'

const movie = {
    Item: { ID: '11111111-1111-4111-8111-111111111111', MediaType: 'movie', Provider: 'tmdb', Title: 'Fixture movie', Year: 2026, ArtworkURL: '', ArtworkKind: 'poster', ExternalURL: 'https://www.themoviedb.org/movie/1762506' }, Platforms: [],
    Movie: { overview: 'A synopsis.', runtime: 145, genres: ['Adventure'], releaseDate: '2026-01-01', releaseStatus: 'Released', score: 7.8, ratingCount: 120 },
    Preview: { availability: 'unknown', canRequest: true, canSubscribe: false, canExtend: false },
}
const alice = '33333333-3333-4333-8333-333333333333'
const people = [
    { id: 'user-1', email: 'me@example.test', displayName: 'Me', role: 'admin', canRequest: true, builtin: false, roleFromGroups: false, roleChoices: [], createdAt: '2026-01-01T00:00:00Z' },
    { id: alice, email: 'alice@example.test', displayName: 'Alice', role: 'requester', canRequest: true, builtin: false, roleFromGroups: false, roleChoices: [], createdAt: '2026-01-01T00:00:00Z' },
    { id: '44444444-4444-4444-8444-444444444444', email: 'vic@example.test', displayName: 'Vic Viewer', role: 'viewer', canRequest: false, builtin: false, roleFromGroups: false, roleChoices: [], createdAt: '2026-01-01T00:00:00Z' },
]

async function openMovie(page: Page, role: string) {
    await page.route('**/api/v1/**', route => {
        const path = new URL(route.request().url()).pathname
        if (path.endsWith('/auth/me')) return route.fulfill({ json: sessionFixture(role, { id: 'user-1', displayName: 'User' }) })
        if (path.endsWith('/resolve')) return route.fulfill({ json: movie })
        if (path.endsWith('/admin/users')) return route.fulfill({ json: { users: people, rolesFromGroups: false } })
        return fallback(route)
    })
    await page.goto('/')
    await page.getByPlaceholder('Search or paste a link…').fill('https://www.themoviedb.org/movie/1762506-band-of-brothers-legacy')
    await page.getByRole('button', { name: 'Preview', exact: true }).click()
    return page.getByRole('dialog', { name: /Fixture movie/ })
}

test('the person picker is shown to an administrator and offers only people who may request', async ({ page }) => {
    const dialog = await openMovie(page, 'admin')
    const picker = dialog.getByLabel('Request For')
    await expect(picker).toBeVisible()
    await expect(picker.locator('option')).toHaveText(['Myself', 'Alice'])
})

test('requesters never see the person picker and never fetch the people list', async ({ page }) => {
    let listed = false
    await page.route('**/api/v1/admin/users', route => { listed = true; return route.fulfill({ status: 403, json: { error: { code: 'forbidden', message: 'no', requestId: 'req-test' } } }) })
    const dialog = await openMovie(page, 'requester')
    await expect(dialog.getByRole('button', { name: 'Request Movie', exact: true })).toBeVisible()
    await expect(dialog.getByLabel('Request For')).toHaveCount(0)
    expect(listed).toBe(false)
})

test('viewers cannot request and see no person picker', async ({ page }) => {
    const dialog = await openMovie(page, 'viewer')
    await expect(dialog).toContainText('cannot create Requests')
    await expect(dialog.getByLabel('Request For')).toHaveCount(0)
})

for (const [name, size] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]] as const) {
    test(`the person picker is laid out inside the dialog at ${name} width`, async ({ page }) => {
        await page.setViewportSize(size)
        const dialog = await openMovie(page, 'admin')
        const select = dialog.getByLabel('Request For')
        await expect(select).toBeVisible()
        const box = await select.boundingBox()
        const frame = await dialog.boundingBox()
        const label = await dialog.locator('.requesterPicker > label').boundingBox()
        const footer = dialog.locator('.movieFooter')
        await expect(footer).toBeVisible()
        expect(box!.x).toBeGreaterThanOrEqual(frame!.x)
        expect(box!.x + box!.width).toBeLessThanOrEqual(frame!.x + frame!.width)
        expect(Math.abs(box!.y - label!.y)).toBeLessThan(4)
        if (name === 'desktop') expect(box!.width).toBeGreaterThanOrEqual(180)
        if (name === 'phone') expect(box!.width).toBeLessThanOrEqual(150)
        if (name === 'phone') expect(box!.height).toBeGreaterThanOrEqual(44)
        const help = dialog.locator('.requesterPicker .fieldHelp')
        await expect(help).toBeVisible()
        expect(await help.evaluate(el => getComputedStyle(el).fontSize)).toBe('14.4px')
        await page.screenshot({ path: test.info().outputPath(`picker-${name}.png`) })
    })
}

test('the chosen person is sent as the requester',async ({ page }) => {
    const dialog = await openMovie(page, 'admin')
    let body: Record<string, unknown> = {}
    await page.route('**/api/v1/requests', route => {
        body = route.request().postDataJSON()
        return route.fulfill({ status: 201, json: { Created: true, Request: { ID: '22222222-2222-4222-8222-222222222222', Status: 'requested' } } })
    })
    await dialog.getByLabel('Request For').selectOption({ label: 'Alice' })
    // The picker names who will receive it, and the button names the person it is for (on-behalf-v3).
    await expect(dialog.locator('.requesterFact')).toHaveText('Requester: Alice · Submitted by you.')
    await dialog.getByRole('button', { name: 'Request for Alice', exact: true }).click()
    await expect(dialog).toContainText('Movie requested')
    expect(body.onBehalfOf).toBe(alice)
})

test('the person is chosen from the keyboard and the requester line and button name follow', async ({ page }) => {
    const dialog = await openMovie(page, 'admin')
    const picker = dialog.getByLabel('Request For')
    await picker.focus()
    await page.keyboard.press('ArrowDown')
    await expect(picker).toHaveValue(alice)
    await expect(dialog.locator('.requesterFact')).toHaveText('Requester: Alice · Submitted by you.')
    await expect(dialog.getByRole('button', { name: 'Request for Alice', exact: true })).toBeVisible()
    const results = await new AxeBuilder({ page }).include('[role="dialog"]').analyze()
    expect(results.violations).toEqual([])
})

test('asking for myself sends no person', async ({ page }) => {
    const dialog = await openMovie(page, 'admin')
    let body: Record<string, unknown> = {}
    await page.route('**/api/v1/requests', route => {
        body = route.request().postDataJSON()
        return route.fulfill({ status: 201, json: { Created: true, Request: { ID: '22222222-2222-4222-8222-222222222222', Status: 'requested' } } })
    })
    await dialog.getByRole('button', { name: 'Request Movie', exact: true }).click()
    await expect(dialog).toContainText('Movie requested')
    expect('onBehalfOf' in body).toBe(false)
})

for (const [name, size] of [['desktop', { width: 1280, height: 900 }], ['phone', { width: 390, height: 780 }]] as const) {
    test(`the person picker has no accessibility violations at ${name} width`, async ({ page }) => {
        await page.setViewportSize(size)
        const dialog = await openMovie(page, 'admin')
        await expect(dialog.getByLabel('Request For')).toBeVisible()
        const results = await new AxeBuilder({ page }).include('[role="dialog"]').analyze()
        expect(results.violations).toEqual([])
    })
}

test('the request list says when a request was made on the requester behalf', async ({ page }) => {
    await page.route('**/api/v1/**', route => {
        const path = new URL(route.request().url()).pathname
        if (path.endsWith('/auth/me')) return route.fulfill({ json: sessionFixture('requester', { id: alice, displayName: 'Alice' }) })
        if (path.endsWith('/requests')) return route.fulfill({ json: { items: [{ ID: 'r1', CatalogItemID: 'c1', Title: 'Fixture movie', MediaType: 'movie', ArtworkURL: '', ArtworkKind: 'poster', Status: 'requested', Version: 1, RequestedBy: alice, madeOnBehalfBy: 'user-9', madeOnBehalfByName: 'Boss', Note: '', availability: 'unknown', Platforms: { any: true }, CreatedAt: '2026-01-01T00:00:00Z', subscribed: true, subscriptionSource: 'requester' }], nextCursor: null } })
        return fallback(route)
    })
    await page.goto('/requests')
    await expect(page.getByText('Made on behalf of the requester by Boss')).toBeVisible()
})

// Ticket 07: the person chosen for one request is not carried into a request for another media type.
const game = {
    Item: { ID: '22222222-2222-4222-8222-222222222222', MediaType: 'game', Provider: 'igdb', Title: 'Fixture game', Year: 2026, ArtworkURL: '', ArtworkKind: 'poster', ExternalURL: 'https://www.igdb.com/games/fixture-game' },
    Platforms: [{ providerId: '6', key: 'igdb:6', name: 'PC' }],
    Game: { overview: 'A game.', genres: ['Shooter'], releaseDate: '2026-10-23', developers: ['Studio'], score: 81.4, ratingCount: 40 },
    Preview: { availability: 'unknown', canRequest: true, canSubscribe: false, canExtend: false },
}

test('choosing a person for a movie does not carry over to a game, and the content selection resets too', async ({ page }) => {
    let current: unknown = movie
    await page.route('**/api/v1/**', route => {
        const path = new URL(route.request().url()).pathname
        if (path.endsWith('/auth/me')) return route.fulfill({ json: sessionFixture('admin', { id: 'user-1', displayName: 'User' }) })
        if (path.endsWith('/resolve')) return route.fulfill({ json: current })
        if (path.endsWith('/admin/users')) return route.fulfill({ json: { users: people, rolesFromGroups: false } })
        return fallback(route)
    })
    await page.goto('/')
    await page.getByPlaceholder('Search or paste a link…').fill('https://www.themoviedb.org/movie/1762506-band-of-brothers-legacy')
    await page.getByRole('button', { name: 'Preview', exact: true }).click()
    const movieDialog = page.getByRole('dialog', { name: /Fixture movie/ })
    await movieDialog.getByLabel('Request For').selectOption({ label: 'Alice' })
    await expect(movieDialog.getByLabel('Request For')).toHaveValue(alice)
    await page.keyboard.press('Escape')
    await expect(movieDialog).toHaveCount(0)

    current = game
    await page.getByPlaceholder('Search or paste a link…').fill('https://www.igdb.com/games/fixture-game')
    await page.getByRole('button', { name: 'Preview', exact: true }).click()
    const gameDialog = page.getByRole('dialog', { name: /Fixture game/ })
    await expect(gameDialog.getByLabel('Request For')).toHaveValue('')
    await expect(gameDialog.getByRole('radio', { name: 'Any Platform' })).toBeChecked()
})
