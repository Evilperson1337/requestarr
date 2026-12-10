import { expect, test, type Page } from './contract'
import { fallback } from './api-defaults'
import AxeBuilder from '@axe-core/playwright'
import { capabilitiesFor } from './capabilities'

// Ticket 09: the inbox filters to unread, marks everything read at once, and the page
// keeps its counts and links truthful against a stateful inbox.

type Entry = { id: string; title: string; body: string; link: string | null; category: string; artwork: { url: string; kind: string } | null; createdAt: string; readAt: string | null }
const entry = (id: string, title: string, read: boolean, link: string | null = null): Entry => ({ id, title, body: `${title} body`, link, category: 'other', artwork: null, createdAt: '2026-11-01T10:00:00Z', readAt: read ? '2026-11-01T11:00:00Z' : null })

async function open(page: Page, entries: Entry[]) {
    const state = { entries, readAll: 0 }
    await page.route('**/api/v1/**', route => {
        const request = route.request(), url = new URL(request.url()), path = url.pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'requester', displayName: 'Person' }, capabilities: capabilitiesFor('requester'), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path === '/notifications/summary') return route.fulfill({ json: { unread: state.entries.filter(e => !e.readAt).length } })
        if (path === '/notifications/read-all' && request.method() === 'POST') {
            const marked = state.entries.filter(e => !e.readAt).length
            state.entries = state.entries.map(e => ({ ...e, readAt: e.readAt ?? '2026-11-01T12:00:00Z' }))
            state.readAll++
            return route.fulfill({ json: { marked } })
        }
        const read = path.match(/^\/notifications\/([^/]+)\/read$/)
        if (read && request.method() === 'POST') {
            state.entries = state.entries.map(e => e.id === read[1] ? { ...e, readAt: '2026-11-01T12:00:00Z' } : e)
            return route.fulfill({ status: 204, body: '' })
        }
        if (path === '/notifications') {
            const filter = url.searchParams.get('filter')
            return route.fulfill({ json: { items: filter === 'unread' ? state.entries.filter(e => !e.readAt) : state.entries, asOf: '2026-11-02T00:00:00Z' } })
        }
        return fallback(route)
    })
    return state
}

const titles = (page: Page) => page.locator('.feedList strong').allTextContents()

// Entries are grouped Today, Yesterday and Earlier by the reader's day, and the Unread count is the whole inbox's.
test('entries are grouped by day and the Unread count is exact', async ({ page }) => {
    const now = new Date()
    const yesterday = new Date(now)
    yesterday.setDate(yesterday.getDate() - 1)
    yesterday.setHours(12, 0, 0, 0)
    await open(page, [
        { ...entry('t', 'Today entry', false), createdAt: now.toISOString() },
        { ...entry('y', 'Yesterday entry', true), createdAt: yesterday.toISOString() },
        entry('o', 'Old entry', false),
    ])
    await page.goto('/notifications')
    await expect(page.getByRole('button', { name: 'Unread (2)' })).toBeVisible()
    expect(await page.locator('.feedGroupTitle').allTextContents()).toEqual(['Today', 'Yesterday', 'Earlier'])
    await expect(page.getByRole('region', { name: 'Today' }).getByText('Today entry', { exact: true })).toBeVisible()
})

test('All shows everything and Unread shows only what is still unread', async ({ page }) => {
    await open(page, [entry('a', 'Arrival is available', false), entry('b', 'Dune was approved', true)])
    await page.goto('/notifications')
    await expect(page.getByRole('button', { name: 'All Notifications', exact: true })).toHaveAttribute('aria-pressed', 'true')
    expect(await titles(page)).toEqual(['Arrival is available', 'Dune was approved'])
    await page.getByRole('button', { name: /^Unread/ }).click()
    await expect(page.getByRole('button', { name: /^Unread/ })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.feedList li')).toHaveCount(1)
    expect(await titles(page)).toEqual(['Arrival is available'])
})

test('Mark All Read clears every unread entry, says how many, and disables itself', async ({ page }) => {
    const state = await open(page, [entry('a', 'Arrival', false), entry('b', 'Dune', false), entry('c', 'Old', true)])
    await page.goto('/notifications')
    const all = page.getByRole('button', { name: 'Mark All Read' })
    await all.click()
    await expect(page.getByRole('status').filter({ hasText: '2 marked read.' })).toBeVisible()
    await expect(all).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Mark Read' })).toHaveCount(0)
    expect(state.readAll).toBe(1)
})

test('in the Unread view, marking one entry read removes it from the list', async ({ page }) => {
    await open(page, [entry('a', 'Arrival', false), entry('b', 'Dune', false)])
    await page.goto('/notifications')
    await page.getByRole('button', { name: /^Unread/ }).click()
    await expect(page.locator('.feedList li')).toHaveCount(2)
    await page.getByRole('button', { name: 'Mark Read' }).first().click()
    await expect(page.locator('.feedList li')).toHaveCount(1)
    expect(await titles(page)).toEqual(['Dune'])
})

test('an empty Unread view says there is nothing unread, not that there are no notifications', async ({ page }) => {
    await open(page, [entry('a', 'Old', true)])
    await page.goto('/notifications')
    await page.getByRole('button', { name: /^Unread/ }).click()
    await expect(page.getByRole('heading', { name: 'No unread notifications.' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Mark All Read' })).toBeDisabled()
})

test('only links inside the app are shown as links', async ({ page }) => {
    await open(page, [entry('a', 'Inside', true, '/settings?tab=users'), entry('b', 'Outside', true, 'https://evil.example/x'), entry('c', 'Protocol relative', true, '//evil.example/x')])
    await page.goto('/notifications')
    await expect(page.getByRole('link', { name: 'View settings: Inside' })).toHaveAttribute('href', '/settings?tab=users')
    await expect(page.getByRole('link', { name: 'Open: Outside' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Open: Protocol relative' })).toHaveCount(0)
})

test('the notifications page has no accessibility violations', async ({ page }) => {
    await open(page, [entry('a', 'Arrival', false)])
    await page.goto('/notifications')
    await expect(page.getByRole('button', { name: 'Mark All Read' })).toBeEnabled()
    const results = await new AxeBuilder({ page }).analyze()
    expect(results.violations).toEqual([])
})

// Categories and covers come from the API: the chips filter the loaded inbox, the empty view names the
// category, and a stored cover is drawn beside its notice.
test('category chips filter the inbox, say when a category is empty, and show stored covers', async ({ page }) => {
    const withCategory = (e: Entry, category: string, artwork: { url: string; kind: string } | null = null) => ({ ...e, category, artwork })
    const cover = { url: 'https://image.example.test/arrival.jpg', kind: 'poster' }
    await open(page, [
        withCategory(entry('a', 'Arrival is available', false), 'availability', cover) as Entry,
        withCategory(entry('b', 'Dune was approved', true), 'requests') as Entry,
    ])
    await page.goto('/notifications')
    await expect(page.locator('.feedArt img').first()).toHaveAttribute('src', cover.url)
    await page.getByRole('button', { name: 'Issues', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Issues', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('heading', { name: 'No issues notifications.' })).toBeVisible()
    await page.getByRole('button', { name: 'Availability', exact: true }).click()
    expect(await titles(page)).toEqual(['Arrival is available'])
    await expect(page.locator('.feedCategory').first()).toHaveText('Availability')
})

// Recent notices read as a relative time; older ones as a date. The exact time is kept in the tooltip.
test('timestamps read as relative times for recent notices and dates for older ones', async ({ page }) => {
    const ago = (ms: number) => new Date(Date.now() - ms).toISOString()
    await open(page, [
        { ...entry('m', 'Five minutes', true), createdAt: ago(5 * 60 * 1000) },
        { ...entry('o', 'Long ago', true), createdAt: '2026-01-02T10:00:00Z' },
    ])
    await page.goto('/notifications')
    await expect(page.locator('.feedList time').first()).toHaveText('5 minutes ago')
    await expect(page.locator('.feedList time').first()).toHaveAttribute('title', /\d/)
    await expect(page.locator('.feedList time').nth(1)).toHaveText(/Jan/)
})

// On phones the action sits under the text, and the text keeps its width.
test('on a phone the Mark Read action sits under the notice text, not beside it', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await open(page, [entry('a', 'Arrival is available', false)])
    await page.goto('/notifications')
    const body = await page.locator('.feedBody').boundingBox()
    const action = await page.getByRole('button', { name: 'Mark Read' }).boundingBox()
    expect(body && action).toBeTruthy()
    expect(body!.width).toBeGreaterThan(200)
    expect(action!.y).toBeGreaterThanOrEqual(body!.y + body!.height - 2)
})

// On a desktop the notice reads left to right: its text, Mark Read, then the link and the time in a column on the right.
test('on a desktop the link and time sit in a column to the right of Mark Read', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await open(page, [entry('b', 'Right column', false)])
    await page.goto('/notifications')
    const action = await page.getByRole('button', { name: 'Mark Read' }).boundingBox()
    const aside = await page.locator('.feedAside').boundingBox()
    expect(action && aside).toBeTruthy()
    expect(aside!.x).toBeGreaterThanOrEqual(action!.x + action!.width)
    await expect(page.locator('.feedAside time')).toHaveCount(1)
})
