import { expect, test, type Page } from './contract'
import { fallback } from './api-defaults'
import { capabilitiesFor } from './capabilities'

// Home and the Library page their cover rails the same way (2026-12-08): on desktop one row of covers
// per page, moved by side arrows; on phones one sideways-scrolling row with every item and no arrows
// (reference v5 and library-v6 mobile).

const titles = Array.from({ length: 14 }, (_, i) => `Film ${i + 1}`)
const items = (type: string) => titles.map((title, i) => ({
    id: `${type}-${i}`, title, year: 2010 + i, mediaType: type, artworkUrl: '', source: 'Plex', sourceKind: 'plex',
    addedAt: '2026-12-01T10:00:00Z', detail: '', openIssues: 0, issueKinds: [],
}))

async function open(page: Page, path: string) {
    await page.route('**/api/v1/**', route => {
        const url = new URL(route.request().url()), p = url.pathname.replace('/api/v1', '')
        if (p === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'requester', displayName: 'Person' }, capabilities: capabilitiesFor('requester'), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (p === '/account/preferences') return route.fulfill({ json: { libraryShelves: ['movie'] } })
        if (p === '/library/items') return route.fulfill({ json: { items: items('movie'), nextCursor: null, total: 14 } })
        if (p === '/library/recent') return route.fulfill({ json: { items: (url.searchParams.get('types') ?? '').startsWith('movie') ? items('movie').map(({ sourceKind: _k, openIssues: _o, issueKinds: _i, ...recent }) => recent) : [] } })
        if (p === '/notifications/summary') return route.fulfill({ json: { unread: 0 } })
        return fallback(route)
    })
    await page.goto(path)
}

const cases = [
    { name: 'Library', path: '/library', rail: (page: Page) => page.getByRole('list', { name: 'Movies shelf' }), older: 'Older Movies' },
    { name: 'Home', path: '/', rail: (page: Page) => page.locator('.railWrap .coverRail').first(), older: 'Older movies and shows' },
]

for (const c of cases) {
    test(`${c.name} keeps a long title to one line so the row stays level`, async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 })
        titles[0] = 'The Extraordinarily Long and Winding Title of a Film That Never Seems to End'
        await open(page, c.path)
        const cards = c.rail(page).getByRole('listitem')
        await expect(cards.first()).toContainText('Extraordinarily')
        titles[0] = 'Film 1'
        const heights = await cards.evaluateAll(els => els.slice(0, 2).map(el => el.querySelector('.railTitle')!.getBoundingClientRect().height))
        expect(heights[0]).toBe(heights[1])
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    })

    test(`${c.name} pages its cover rail with side arrows on desktop`, async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 1000 })
        await open(page, c.path)
        const rail = c.rail(page)
        await expect(rail.getByRole('listitem').first()).toContainText('Film 1')
        const shown = await rail.getByRole('listitem').count()
        expect(shown).toBeLessThan(14)
        await page.getByRole('button', { name: c.older, exact: true }).click()
        await expect(rail.getByRole('listitem').first()).toContainText(`Film ${shown + 1}`)
    })

    test(`${c.name} shows its cover rail as one scrolling row on phones`, async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 })
        await open(page, c.path)
        const rail = c.rail(page)
        await expect(rail.getByRole('listitem')).toHaveCount(14)
        await expect(page.getByRole('button', { name: c.older, exact: true })).toHaveCount(0)
        expect(await rail.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true)
        // The next cover peeks in: the second card starts inside the viewport and the third is cut by its edge.
        const third = await rail.getByRole('listitem').nth(2).boundingBox()
        expect(third && third.x < 390 && third.x + third.width > 390).toBe(true)
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    })
}
