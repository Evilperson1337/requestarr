import { expect, test, type Page } from './contract'
import { fallback } from './api-defaults'
import AxeBuilder from '@axe-core/playwright'
import { capabilitiesFor } from './capabilities'

// Ticket 13: the investigation shows both records and their comparison, keeps links truthful,
// refuses an unacknowledged strong-ID conflict, and Review later changes nothing.

const suggestion = { id: '11111111-1111-4111-8111-111111111111', catalogItemId: '22222222-2222-4222-8222-222222222222', catalogTitle: 'Arrival', catalogYear: 2016, inventoryTitle: 'Arrival', inventoryYear: 2016, mediaType: 'movie', platformKey: 'pc', sourceName: 'Plex', sourceItemId: 'rating-1', confidence: 'title_year', reason: 'Normalized title and year match.', observedAt: '2026-11-01T10:00:00Z' }

function evidence(tmdbLibrary: string, conflict: boolean, synopses: { catalog: string | null; library: string | null } = { catalog: null, library: null }) {
    return {
        suggestion: { id: suggestion.id, status: 'pending', confidence: 'title_year', reason: suggestion.reason, observedAt: suggestion.observedAt },
        catalog: { id: suggestion.catalogItemId, mediaType: 'movie', title: 'Arrival', year: 2016, provider: 'tmdb', providerId: '329865', externalUrl: null, artwork: null, synopsis: synopses.catalog },
        library: { id: '33333333-3333-4333-8333-333333333333', title: 'Arrival', year: 2016, platformKey: 'pc', sourceName: 'Plex', sourceKind: 'plex', sourceItemId: 'rating-1', externalUrl: 'https://plex.example/web#!/1', externalIds: { tmdb: tmdbLibrary }, artwork: null, synopsis: synopses.library, provenance: { firstSeenAt: '2026-10-01T00:00:00Z', lastSeenAt: '2026-11-01T00:00:00Z' } },
        comparisons: [
            { field: 'title', catalogValue: 'Arrival', libraryValue: 'Arrival', status: 'match' },
            { field: 'year', catalogValue: '2016', libraryValue: '2016', status: 'match' },
            { field: 'platform', catalogValue: '', libraryValue: 'pc', status: 'missing_catalog' },
            { field: 'externalId:tmdb', catalogValue: '329865', libraryValue: tmdbLibrary, status: conflict ? 'conflict' : 'match' },
        ],
        strongIdConflict: conflict,
        conflictFingerprint: conflict ? 'fp-999' : null,
        affectedRequests: [{ id: '44444444-4444-4444-8444-444444444444', status: 'requested', requestedAt: '2026-10-20T00:00:00Z' }],
    }
}

async function open(page: Page, opts: { tmdbLibrary: string; conflict: boolean; evidenceStatus?: number; synopses?: { catalog: string | null; library: string | null } }) {
    const state = { posts: [] as { path: string; body: unknown }[] }
    await page.route('**/api/v1/**', route => {
        const request = route.request(), path = new URL(request.url()).pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'superuser', displayName: 'Owner' }, capabilities: capabilitiesFor('superuser'), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path === `/admin/match-suggestions/${suggestion.id}` && request.method() === 'GET') {
            if (opts.evidenceStatus) return route.fulfill({ status: opts.evidenceStatus, json: { error: { code: 'match_not_found', message: 'gone', requestId: 'req-test' } } })
            return route.fulfill({ json: evidence(opts.tmdbLibrary, opts.conflict, opts.synopses) })
        }
        if (path.startsWith('/admin/match-suggestions/') && request.method() === 'POST') {
            state.posts.push({ path, body: request.postDataJSON() ?? null })
            return route.fulfill({ status: 204, body: '' })
        }
        if (path === '/admin/match-suggestions') return route.fulfill({ json: { items: [suggestion] } })
        if (path === '/admin/status') return route.fulfill({ json: { providers: [], sources: [], recentErrors: [] } })
        if (path === '/admin/job-runs') return route.fulfill({ json: { sources: [] } })
        if (path === '/admin/users') return route.fulfill({ json: { users: [], rolesFromGroups: false } })
        if (path === '/notifications') return route.fulfill({ json: { items: [], asOf: '2026-01-01T00:00:00Z' } })
        return fallback(route)
    })
    await page.goto('/settings?tab=matches')
    return state
}

test('the investigation shows both records, their statuses and only safe links', async ({ page }) => {
    await open(page, { tmdbLibrary: '329865', conflict: false })
    await page.getByRole('button', { name: 'Review Match for Arrival from Plex' }).click()
    const dialog = page.getByRole('region', { name: 'Review Match: Arrival' })
    await expect(dialog.getByRole('region', { name: 'Field comparison' })).toBeVisible()
    await expect(dialog.getByRole('cell', { name: 'Missing from catalog' })).toBeVisible()
    await expect(dialog.getByRole('link', { name: 'Open in Plex (opens in a new tab)' })).toHaveAttribute('href', 'https://plex.example/web#!/1')
    await expect(dialog.getByRole('link', { name: /Open Arrival at tmdb/ })).toHaveCount(0)
    await expect(dialog.getByText('No safe provider link is stored.')).toBeVisible()
    await expect(dialog.getByText(/Requested, made/)).toBeVisible()
})

test('Show Differences Only hides the fields that match', async ({ page }) => {
    await open(page, { tmdbLibrary: '329865', conflict: false })
    await page.getByRole('button', { name: 'Review Match for Arrival from Plex' }).click()
    const table = page.getByRole('region', { name: 'Field comparison' })
    await expect(table.getByRole('row')).toHaveCount(5)
    await page.getByLabel('Show Differences Only').check()
    await expect(table.getByRole('row')).toHaveCount(2)
    await expect(table.getByRole('cell', { name: 'Matches' })).toHaveCount(0)
})

test('a strong identifier conflict keeps Accept disabled until acknowledged, then sends the acknowledgement', async ({ page }) => {
    const state = await open(page, { tmdbLibrary: '999', conflict: true })
    await page.getByRole('button', { name: 'Review Match for Arrival from Plex' }).click()
    const dialog = page.getByRole('region', { name: 'Review Match: Arrival' })
    await expect(dialog.getByRole('alert')).toContainText('The Stable Identifiers Disagree')
    const accept = dialog.getByRole('button', { name: 'Confirm match' })
    await expect(accept).toBeDisabled()
    await dialog.getByLabel('I have checked the identifiers and this is the same title').check()
    await expect(accept).toBeEnabled()
    await accept.click()
    await expect.poll(() => state.posts.length).toBe(1)
    expect(state.posts[0]).toEqual({ path: `/admin/match-suggestions/${suggestion.id}/accept`, body: { acknowledgeConflict: true, conflictFingerprint: 'fp-999' } })
    await expect(page.getByRole('status').filter({ hasText: 'Accepted the library match for Arrival' })).toBeVisible()
})

test('Review later changes nothing and keeps the suggestion in the queue', async ({ page }) => {
    const state = await open(page, { tmdbLibrary: '329865', conflict: false })
    await page.getByRole('button', { name: 'Review Match for Arrival from Plex' }).click()
    await page.getByRole('button', { name: 'Review later' }).click()
    await expect(page.getByRole('button', { name: 'Review Match for Arrival from Plex' })).toBeVisible()
    expect(state.posts).toEqual([])
})

test('a match that is no longer current says so and offers no review', async ({ page }) => {
    await open(page, { tmdbLibrary: '329865', conflict: false, evidenceStatus: 404 })
    await page.getByRole('button', { name: 'Review Match for Arrival from Plex' }).click()
    await expect(page.getByRole('heading', { name: 'This match is no longer current' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'This match is no longer current' })).toHaveCount(1)
    await expect(page.getByRole('button', { name: 'Confirm match' })).toHaveCount(0)
})

test('the investigation has no accessibility violations', async ({ page }) => {
    await open(page, { tmdbLibrary: '329865', conflict: false })
    await page.getByRole('button', { name: 'Review Match for Arrival from Plex' }).click()
    await expect(page.getByRole('region', { name: 'Review Match: Arrival' })).toBeVisible()
    const results = await new AxeBuilder({ page }).include('.matchPane').analyze()
    expect(results.violations).toEqual([])
})

// A review that finds the suggestion stale reloads the queue, so the list stops offering it.
test('a suggestion that went stale on review reloads the queue', async ({ page }) => {
    await open(page, { tmdbLibrary: '329865', conflict: false })
    let gone = false
    let listed = 0
    await page.route('**/api/v1/admin/match-suggestions', route => {
        listed++
        return route.fulfill({ json: { items: gone ? [] : [suggestion] } })
    })
    await page.route(`**/api/v1/admin/match-suggestions/${suggestion.id}/accept`, route => {
        gone = true
        return route.fulfill({ status: 409, json: { error: { code: 'suggestion_stale', message: 'this suggestion is no longer current; refresh the list after a successful source sync', requestId: 'req-test' } } })
    })
    await page.getByRole('button', { name: 'Review Match for Arrival from Plex' }).click()
    await page.getByRole('button', { name: 'Confirm match' }).click()
    await expect(page.getByRole('button', { name: 'Review Match for Arrival from Plex' })).toHaveCount(0)
    expect(listed).toBeGreaterThan(0)
})

// The records carry their own actions: the provider button is disabled when no safe link is stored, the
// disclosures show only the stored fields, and the item ID copies.
test('the records have open, details and copy controls that match what is stored', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await open(page, { tmdbLibrary: '329865', conflict: false })
    await page.getByRole('button', { name: 'Review Match for Arrival from Plex' }).click()
    const review = page.getByRole('region', { name: 'Review Match: Arrival' })
    await expect(review.getByRole('button', { name: 'Open on TMDB' })).toBeDisabled()
    await expect(review.getByRole('link', { name: 'Open in Plex (opens in a new tab)' })).toBeVisible()
    const details = review.getByRole('button', { name: 'Full Details' })
    await expect(details).toHaveAttribute('aria-expanded', 'false')
    await details.click()
    await expect(details).toHaveAttribute('aria-expanded', 'true')
    await expect(review.locator('dl.recordDetails').first()).toContainText('329865')
    await review.getByRole('button', { name: 'Copy ID' }).click()
    await expect(review.getByRole('status').filter({ hasText: 'Copied.' })).toBeVisible()
})

test('the synopsis comparison shows each stored description, or Not stored', async ({ page }) => {
    await open(page, { tmdbLibrary: '329865', conflict: false, synopses: { catalog: 'A linguist is recruited by the military.', library: null } })
    await page.getByRole('button', { name: 'Review Match for Arrival from Plex' }).click()
    const section = page.getByRole('region', { name: 'Synopsis Comparison' })
    await expect(section.getByText('A linguist is recruited by the military.')).toBeVisible()
    await expect(section.getByText('Not stored')).toBeVisible()
})

// What the review reported as clipping at phone width: a status that cannot be brought into view, or
// whose words are cut. The check runs on the real page and on injected defects (below).
async function statusesInFull(page: Page) {
    const table = page.getByRole('region', { name: 'Field comparison' })
    await expect(table).toBeVisible()
    return table.evaluate(wrap => {
        const problems: string[] = []
        const overflowX = getComputedStyle(wrap).overflowX
        if (wrap.scrollWidth > wrap.clientWidth + 1 && overflowX !== 'auto' && overflowX !== 'scroll') problems.push(`the table is wider than its frame and cannot scroll (overflow-x: ${overflowX})`)
        const statuses = [...wrap.querySelectorAll<HTMLElement>('.matchStatus')]
        if (statuses.length === 0) problems.push('no statuses')
        for (const status of statuses) {
            // Bring it into the frame's view the way a person would, by scrolling the frame sideways.
            wrap.scrollLeft = 0
            const frame = wrap.getBoundingClientRect()
            const box = status.getBoundingClientRect()
            wrap.scrollLeft = box.right - frame.right + 1
            const seen = status.getBoundingClientRect(), view = wrap.getBoundingClientRect()
            if (seen.left < view.left - 1 || seen.right > view.right + 1) problems.push(`"${status.textContent}" cannot be brought fully into view`)
            if (status.scrollWidth > status.clientWidth + 1 && getComputedStyle(status).overflow !== 'visible') problems.push(`"${status.textContent}" is cut`)
        }
        wrap.scrollLeft = 0
        return problems
    })
}

test.describe('at phone width', () => {
    test.use({ viewport: { width: 390, height: 844 } })
    test('every status in the comparison table can be read in full, scrolling the table sideways if it must', async ({ page }) => {
        await open(page, { tmdbLibrary: '329865', conflict: false })
        await page.getByRole('button', { name: 'Review Match for Arrival from Plex' }).click()
        expect(await statusesInFull(page)).toEqual([])
        // Nothing in the review, cards and action bar included, reaches past the screen.
        const right = await page.locator('.matchPane').evaluate(pane => Math.max(...[...pane.children].map(child => child.getBoundingClientRect().right)))
        expect(right).toBeLessThanOrEqual(390)
        const confirm = (await page.getByRole('button', { name: 'Confirm Match' }).boundingBox())!
        const tabs = (await page.locator('.tabBar').boundingBox())!
        expect(confirm.y + confirm.height).toBeLessThanOrEqual(tabs.y)
    })
    // The check above has to be able to fail: each injected defect is one the review could have meant.
    for (const [name, css] of [
        ['a frame that hides the overflow', '.matchPane .table-wrap { overflow: hidden !important } .matchPane .table-wrap table { min-width: 900px }'],
        ['a status cut to a fixed width', '.matchStatus { display: inline-block; width: 12px; overflow: hidden; white-space: nowrap }'],
    ] as const) {
        test(`the check reports ${name}`, async ({ page }) => {
            await open(page, { tmdbLibrary: '329865', conflict: false })
            await page.getByRole('button', { name: 'Review Match for Arrival from Plex' }).click()
            await page.addStyleTag({ content: css })
            expect(await statusesInFull(page)).not.toEqual([])
        })
    }
})

// On a phone a match under review takes the screen, with a way back to the queue and its position (matches-v4 mobile).
test('on a phone the match under review replaces the queue, and Queue brings it back', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await open(page, { tmdbLibrary: '329865', conflict: false })
    await page.getByRole('button', { name: 'Review Match for Arrival from Plex' }).click()
    await expect(page.locator('.matchQueue')).toBeHidden()
    await expect(page.locator('.matchDetailBar')).toContainText('1 of 1')
    await page.locator('.matchDetailBar').getByRole('button', { name: '← Queue' }).click()
    await expect(page.locator('.matchQueue')).toBeVisible()
})

test('the records sit side by side and the identity comparison comes before the synopsis', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 })
    await open(page, { tmdbLibrary: '329865', conflict: false })
    const box = async (name: string) => (await page.getByRole('region', { name, exact: true }).boundingBox())!
    const catalog = await box('Catalog Record'), library = await box('Library Record')
    expect(library.x).toBeGreaterThan(catalog.x + catalog.width)
    expect(library.y).toBe(catalog.y)
    expect((await box('Identity Comparison')).y).toBeLessThan((await box('Synopsis Comparison')).y)
})
