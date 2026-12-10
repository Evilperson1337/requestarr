import { expect, test, type Page } from './contract'
import { fallback } from './api-defaults'
import AxeBuilder from '@axe-core/playwright'
import { capabilitiesFor } from './capabilities'

// D046 in the browser: superusers edit grants with a reason against the revision
// they read; administrators read them; a stale save reloads the current set.
// Every response is a deterministic mock.

const users = [
    { id: 'u-ana', email: 'ana@example.test', displayName: 'Ana', role: 'requester', canRequest: true, builtin: false, roleFromGroups: false, createdAt: '2026-01-01T00:00:00Z', roleChoices: ['viewer', 'requester'] },
    { id: 'u-bo', email: 'bo@example.test', displayName: 'Bo', role: 'viewer', canRequest: false, builtin: false, roleFromGroups: false, createdAt: '2026-01-01T00:00:00Z', roleChoices: ['viewer', 'requester'] },
    { id: 'u-cy', email: 'cy@example.test', displayName: 'Cy', role: 'admin', canRequest: true, builtin: false, roleFromGroups: false, createdAt: '2026-01-01T00:00:00Z', roleChoices: ['requester', 'admin'] },
]

type Grants = { revision: number; grantableRoles: string[]; grants: { subjectKind: string; subject: string; mediaTypes: string[] }[] }

async function openSettings(page: Page, role: string, initial: Grants) {
    const state = { grants: initial, puts: [] as { csrf?: string; body: { expectedRevision: number; reason: string; grants: unknown[] } }[], conflictNext: false }
    await page.route('**/api/v1/**', route => {
        const request = route.request(), path = new URL(request.url()).pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role, displayName: 'Owner' }, capabilities: capabilitiesFor(role), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path === '/admin/settings/approval-grants') {
            if (request.method() === 'PUT') {
                const body = request.postDataJSON()
                state.puts.push({ csrf: request.headers()['x-csrf-token'], body })
                if (state.conflictNext || body.expectedRevision !== state.grants.revision) {
                    state.conflictNext = false
                    // Someone else saved first: the server's current set is one revision ahead.
                    state.grants = { ...state.grants, revision: state.grants.revision + 1, grants: [{ subjectKind: 'role', subject: 'admin', mediaTypes: ['tv'] }] }
                    return route.fulfill({ status: 409, json: { error: { code: 'revision_conflict', message: 'the approval grants changed since you read them; reload and try again', requestId: 'r1' } } })
                }
                state.grants = { revision: body.expectedRevision + 1, grantableRoles: initial.grantableRoles, grants: body.grants }
                return route.fulfill({ json: state.grants })
            }
            return route.fulfill({ json: state.grants })
        }
        if (path === '/admin/settings/approvals') return route.fulfill({ json: { autoApproveTypes: [] } })
        if (path === '/admin/settings/people') return route.fulfill({ json: { defaultRole: 'viewer' } })
        if (path === '/admin/users') return route.fulfill({ json: { users, rolesFromGroups: false } })
        if (path === '/admin/status') return route.fulfill({ json: { providers: [], sources: [], recentErrors: [] } })
        if (path === '/admin/job-runs') return route.fulfill({ json: { sources: [] } })
        if (path === '/admin/match-suggestions') return route.fulfill({ json: { items: [] } })
        if (path === '/notifications') return route.fulfill({ json: { items: [], asOf: '2026-01-01T00:00:00Z' } })
        if (path === '/issues/summary') return route.fulfill({ json: { open: 0 } })
        if (path === '/requests/summary') return route.fulfill({ json: { requested: 0 } })
        return fallback(route)
    })
    return state
}

const empty: Grants = { revision: 0, grantableRoles: ['requester', 'admin', 'superuser'], grants: [] }

test('a superuser grants requesters movies with a reason, and the save names the revision it read', async ({ page }) => {
    const state = await openSettings(page, 'superuser', empty)
    await page.goto('/settings?tab=approvals')
    const save = page.getByRole('button', { name: 'Save approval grants' })
    await expect(save).toBeDisabled()
    await page.getByRole('button', { name: 'Configure Requester' }).click()
    await page.getByRole('checkbox', { name: 'Requester Movie' }).check()
    await expect(page.getByRole('note')).toContainText('Every requester’s new requests')
    await expect(save).toBeDisabled()
    await page.getByLabel('Reason for this change (recorded in the audit log)').fill('Trusted requesters for movies')
    await expect(save).toBeEnabled()
    await save.click()
    await expect(page.getByRole('status').filter({ hasText: 'Approval grants saved' })).toBeVisible()
    expect(state.puts).toHaveLength(1)
    expect(state.puts[0].csrf).toBe('csrf')
    expect(state.puts[0].body).toEqual({ expectedRevision: 0, reason: 'Trusted requesters for movies', grants: [{ subjectKind: 'role', subject: 'requester', mediaTypes: ['movie'] }] })
    await expect(page.getByLabel('Reason for this change (recorded in the audit log)')).toHaveValue('')
})

test('a person can be added and removed, and a viewer is never offered', async ({ page }) => {
    const state = await openSettings(page, 'superuser', empty)
    await page.goto('/settings?tab=approvals')
    await page.getByRole('button', { name: 'Add User' }).click()
    const dialog = page.getByRole('dialog', { name: 'Grant Individual Approval' })
    const picker = dialog.getByLabel('Existing Requestarr User')
    await expect(picker.locator('option')).toHaveText(['Choose a Person', 'Ana', 'Cy'])
    await picker.selectOption('u-ana')
    await dialog.getByLabel('Specific Categories').check()
    await dialog.getByRole('checkbox', { name: 'Audiobook' }).check()
    await dialog.getByRole('button', { name: 'Save Approval' }).click()
    await page.getByRole('button', { name: 'Edit Ana' }).click()
    await page.getByRole('checkbox', { name: 'Ana Audiobook' }).check()
    await page.getByLabel('Reason for this change (recorded in the audit log)').fill('Ana runs the audiobook queue')
    await page.getByRole('button', { name: 'Save approval grants' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Approval grants saved' })).toBeVisible()
    expect(state.puts[0].body.grants).toEqual([{ subjectKind: 'user', subject: 'u-ana', mediaTypes: ['audiobook'] }])
    await page.getByRole('button', { name: 'Remove Ana' }).click()
    await expect(page.getByRole('button', { name: 'Remove Ana' })).toHaveCount(0)
})

test('a stale save is refused, the current grants are shown, and nothing from the stale copy is kept', async ({ page }) => {
    const state = await openSettings(page, 'superuser', empty)
    state.conflictNext = true
    await page.goto('/settings?tab=approvals')
    await page.getByRole('button', { name: 'Configure Requester' }).click()
    await page.getByRole('checkbox', { name: 'Requester Movie' }).check()
    await page.getByLabel('Reason for this change (recorded in the audit log)').fill('Try')
    await page.getByRole('button', { name: 'Save approval grants' }).click()
    await expect(page.getByRole('alert')).toContainText('Someone else changed the approval grants')
    await page.getByRole('button', { name: 'Configure Admin' }).click()
    await expect(page.getByRole('checkbox', { name: 'Admin TV' })).toBeChecked()
    await expect(page.getByRole('checkbox', { name: 'Requester Movie' })).not.toBeChecked()
})

test('an administrator reads the grants and gets no controls to change them', async ({ page }) => {
    const state = await openSettings(page, 'admin', { revision: 4, grantableRoles: empty.grantableRoles, grants: [{ subjectKind: 'role', subject: 'requester', mediaTypes: ['movie', 'tv'] }] })
    await page.goto('/settings?tab=approvals')
    await expect(page.getByText('Only a superuser can change approval grants.')).toBeVisible()
    await expect(page.getByText('Requester: Movie, TV')).toBeVisible()
    await expect(page.getByRole('checkbox', { name: 'Requester Movie' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Save approval grants' })).toHaveCount(0)
    expect(state.puts).toHaveLength(0)
})

test('the approval grants editor passes axe for a superuser', async ({ page }) => {
    await openSettings(page, 'superuser', empty)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/settings?tab=approvals')
    await expect(page.getByRole('heading', { name: 'Role-based approval' })).toBeVisible()
    const results = await new AxeBuilder({ page }).analyze()
    expect(results.violations).toEqual([])
})
