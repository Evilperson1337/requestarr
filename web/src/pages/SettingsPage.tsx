import { useCallback, useEffect, useState } from 'react'
import { api, ApiError, type AdminUser, type PeopleSettings, type OperationalStatus, type Session, type SourceRuns } from '../api'
import { EmptyState, Skeleton } from '../components/states/StateViews'
import { SettingsSection } from '../components/SettingsSection'
import { MatchSuggestions } from '../components/MatchSuggestions'
import { ApprovalPolicy } from '../components/ApprovalPolicy'
import { ApprovalGrants } from '../components/ApprovalGrants'
import { UserManagement } from '../components/UserManagement'
import { SecretsReview } from '../components/SecretsReview'
import { DevelopmentLogsPanel } from '../components/DevelopmentLogs'
import { LibraryConnections } from '../components/LibraryConnections'
import { AuthenticationSettings } from '../components/AuthenticationSettings'
import { ProviderIntegrations } from '../components/ProviderIntegrations'

const allTabs = [['libraries', 'Media libraries'], ['metadata', 'Metadata providers'], ['notifications', 'Notification delivery'], ['authentication', 'Authentication'], ['activity', 'Activity'], ['matches', 'Matches'], ['users', 'Users'], ['approvals', 'Approval policies']] as const
// The section list is grouped as in settings-v4: integrations, who may sign in and manage access, and operations.
const railGroups = [['Integrations', ['libraries', 'metadata', 'notifications']], ['Access', ['authentication', 'users', 'approvals']], ['Operations', ['activity', 'matches']]] as const
type TabKey = (typeof allTabs)[number][0]
// Integrations and Authentication hold connections, credentials and sign-in: the owner's, and absent for everyone else. Logs is its own page (D044).
const accessTabs: TabKey[] = ['libraries', 'metadata', 'notifications', 'authentication']

// Roles the Users table marks with a label; the others read as plain text.

export function SettingsPage({ session }: { session: Session }) {
    return <SettingsForSession key={`${session.user.id}:${session.csrfToken}`} session={session} />
}

// A list the server leaves out is an empty list, never a reason to throw while rendering.
const withLists = (status: OperationalStatus): OperationalStatus => ({ ...status, providers: status.providers ?? [], sources: status.sources ?? [], recentErrors: status.recentErrors ?? [] })

function SettingsForSession({ session }: { session: Session }) {
    const [users, setUsers] = useState<AdminUser[]>([])
    const [rolesFromGroups, setRolesFromGroups] = useState(false)
    const [error, setError] = useState('')
    const [defaultRole, setDefaultRole] = useState<PeopleSettings['defaultRole'] | null>(null)
    const [peopleMessage, setPeopleMessage] = useState('')
    const [peopleError, setPeopleError] = useState('')
    const [notice, setNotice] = useState('')
    const [sources, setSources] = useState<SourceRuns[]>([])
    const [starting, setStarting] = useState('')
    const [ops, setOps] = useState<OperationalStatus | null>(null)
    const [opsError, setOpsError] = useState('')
    const [authorizationLost, setAuthorizationLost] = useState(false)
    const checkAuthorization = useCallback((error: unknown) => {
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
            setAuthorizationLost(true)
            setOps(null)
        }
    }, [])
    useEffect(() => {
        if (authorizationLost) return
        const controller = new AbortController()
        api<OperationalStatus>('/admin/status', { cache: 'no-store', signal: controller.signal }).then(result => {
            if (!controller.signal.aborted) setOps(withLists(result))
        }).catch(e => { if (!controller.signal.aborted) { checkAuthorization(e); setOps(null); setOpsError(e instanceof Error ? e.message : 'Could not load operational status') } })
        return () => controller.abort()
    }, [session.user.id, session.csrfToken, checkAuthorization, authorizationLost])
    const loadStatus = useCallback(() => api<OperationalStatus>('/admin/status', { cache: 'no-store' }).then(result => setOps(withLists(result))).catch(e => { checkAuthorization(e); setError(e instanceof Error ? e.message : 'Could not load source status') }), [checkAuthorization])
    const loadRuns = useCallback(() => api<{ sources: SourceRuns[] }>('/admin/job-runs').then(result => setSources(result.sources ?? [])).catch(e => { checkAuthorization(e); setError(e instanceof Error ? e.message : 'Could not load sync runs'); setSources(current => [...current]) /* new reference keeps an active poll retrying */ }), [checkAuthorization])
    const syncActive = sources.some(group => group.runs.some(run => run.status === 'running'))
    useEffect(() => { loadRuns() }, [loadRuns])
    // Follow an active run until it finishes.
    useEffect(() => {
        if (!syncActive || authorizationLost) return
        const timer = setTimeout(() => { void loadRuns(); void loadStatus() }, 3000)
        return () => clearTimeout(timer)
    }, [syncActive, sources, loadRuns, loadStatus, authorizationLost])
    useEffect(() => { api<PeopleSettings>('/admin/settings/people', { cache: 'no-store' }).then(result => setDefaultRole(result.defaultRole)).catch(e => { checkAuthorization(e); setPeopleError('Could not load the default role for new people') }) }, [checkAuthorization])
    async function changeDefaultRole(next: PeopleSettings['defaultRole']) {
        setPeopleMessage(''); setPeopleError('')
        try {
            const saved = await api<PeopleSettings>('/admin/settings/people', { method: 'PUT', body: JSON.stringify({ defaultRole: next }) }, session.csrfToken)
            setDefaultRole(saved.defaultRole); setPeopleMessage(`New people will start as ${saved.defaultRole}.`)
        } catch (e) { checkAuthorization(e); setPeopleError(e instanceof Error ? e.message : 'Could not save the default role') }
    }
    async function syncNow(slug: string) {
        setError(''); setNotice(''); setStarting(slug)
        try { await api(`/admin/sources/${slug}/sync`, { method: 'POST' }, session.csrfToken) }
        catch (e) {
            checkAuthorization(e)
            if (e instanceof ApiError && e.code === 'sync_in_progress') setNotice('A sync is already running. Its progress is shown below.')
            else setError(e instanceof Error ? e.message : 'Could not start sync')
        } finally { setStarting(''); void loadRuns(); void loadStatus() }
    }
    useEffect(() => { api<{ users: AdminUser[]; rolesFromGroups?: boolean }>('/admin/users').then(result => { setUsers(result.users); setRolesFromGroups(!!result.rolesFromGroups) }).catch(e => { checkAuthorization(e); setError(e instanceof Error ? e.message : 'Could not load users') }) }, [checkAuthorization])
    const when = (value: string | null | undefined) => value ? new Date(value).toLocaleString() : 'Never'
    const tabs = allTabs.filter(([key]) => session.capabilities.manageAccess || !accessTabs.includes(key))
    // Which page opens: ?tab=, where the old ?tab=integrations means Media libraries, else the page an anchor names, else the first.
    const [tab, setTab] = useState<TabKey>(() => {
        const requested = new URLSearchParams(window.location.search).get('tab')
        const byTab = tabs.find(([key]) => key === (requested === 'integrations' ? 'libraries' : requested))?.[0]
        const byAnchor = tabs.find(([key]) => `#group-${key === 'libraries' ? 'libraries' : key}` === window.location.hash)?.[0]
        return byTab ?? byAnchor ?? tabs[0][0]
    })
    // A deep link such as /settings?tab=integrations#group-metadata (from Get started) scrolls to its section once it exists.
    useEffect(() => { if (ops && window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView() }, [ops])
    const failing = ops?.sources.filter(source => source.configured && source.lastRun?.status === 'failed').length ?? 0
    return <main className="shell settingsPage"><p className="settingsCrumb">Settings / {allTabs.find(([key]) => key === tab)?.[1] ?? ""}</p><h1 id="opsHeading">Settings</h1>
        <div className="settingsTabs" role="group" aria-label="Settings sections">{railGroups.map(([title, keys]) => {
            const shown = tabs.filter(([key]) => (keys as readonly string[]).includes(key))
            if (shown.length === 0) return null
            return <div key={title} className="settingsGroup" role="group" aria-label={title}><span className="settingsGroupTitle" aria-hidden="true">{title}</span>{shown.map(([key, label]) => <button key={key} type="button" className="settingsTab" aria-pressed={tab === key} onClick={() => setTab(key)}>{label}{key === 'activity' && failing > 0 && <span className="tabCount" aria-label={`${failing} failing`}>{failing}</span>}</button>)}</div>
        })}</div>
        {session.capabilities.manageAccess && tab === 'authentication' && !authorizationLost && <AuthenticationSettings session={session} onRequestError={checkAuthorization} />}
        {opsError && <p role="alert" className="error">{opsError}</p>}{!ops && !opsError && <Skeleton label="Loading operational status" />}
        {ops && session.capabilities.manageAccess && <div hidden={tab !== 'libraries'}>
            <SecretsReview csrfToken={session.csrfToken} onRequestError={checkAuthorization} />
            <section className="integrationGroup" aria-labelledby="group-libraries"><div className="groupHead"><h2 id="group-libraries">Media libraries</h2><p>Where Requestarr looks to see what you already have. Saving an address or its credential applies at once; an address set by an environment variable is shown but cannot be changed here.</p></div>
                <p className="integrationSummary">{ops.sources.filter(source => source.configured).length} of {ops.sources.length} configured{failing > 0 && <> · <span className="integrationIssue">{failing} sync {failing === 1 ? 'issue' : 'issues'}</span></>}</p>
                <LibraryConnections csrfToken={session.csrfToken} onRequestError={checkAuthorization} sources={ops.sources} syncing={starting || (syncActive ? 'running' : '')} onSync={slug => void syncNow(slug)} /></section>
        </div>}
        {ops && session.capabilities.manageAccess && <div hidden={tab !== 'metadata'}>
            <section className="integrationGroup" aria-labelledby="group-metadata"><div className="groupHead"><h2 id="group-metadata">Metadata providers</h2><p>Where a pasted link is looked up and a name is searched. Credentials are stored encrypted, never shown again, and apply as soon as you save them, including whether Movies &amp; TV and Games appear as search types; an environment value always wins.</p></div>
                <p className="integrationSummary">{ops.providers.filter(provider => ['tmdb', 'musicbrainz', 'igdb'].includes(provider.key) && provider.configured).length} of 3 configured</p>
                <ProviderIntegrations providers={ops.providers} keys={['tmdb', 'musicbrainz', 'igdb']} csrfToken={session.csrfToken} onRequestError={checkAuthorization} onChanged={() => void loadStatus()} /></section>
        </div>}
        {ops && session.capabilities.manageAccess && <div hidden={tab !== 'notifications'}>
            <section className="integrationGroup" aria-labelledby="group-notifications"><div className="groupHead"><h2 id="group-notifications">Notification delivery</h2><p>How people hear that a request is available.</p></div>
                <p className="integrationSummary">{ops.providers.filter(provider => provider.key === 'apprise' && provider.configured).length} of 1 configured</p>
                <ProviderIntegrations providers={ops.providers} keys={['apprise']} csrfToken={session.csrfToken} onRequestError={checkAuthorization} onChanged={() => void loadStatus()} /></section>
        </div>}
        <div hidden={tab !== 'activity'}>
            {ops && <SettingsSection title="Recent errors">{ops.recentErrors.length === 0 ? <EmptyState title="No recent job errors." compact /> : <ul>{ops.recentErrors.map(entry => <li key={entry.run.id}>{entry.source} · <time dateTime={entry.run.startedAt}>{when(entry.run.startedAt)}</time> · {entry.run.error || 'Failed'}</li>)}</ul>}</SettingsSection>}
            <SettingsSection title="Recent sync runs" description="Availability is confirmed by positive library evidence. Sync errors do not change previously observed availability.">{error && <p role="alert" className="error">{error}</p>}{notice && <p role="status">{notice}</p>}<div aria-live="polite" aria-busy={syncActive}>{sources.length === 0 ? <p>No sync runs yet.</p> : sources.map(group => <div key={group.sourceId} className="table-wrap" role="region" aria-label={`${group.name || group.sourceId} sync runs`} tabIndex={0}><table><caption>{group.name || group.sourceId}</caption><thead><tr><th scope="col">Started</th><th scope="col">Trigger</th><th scope="col">Status</th><th scope="col">Finished</th><th scope="col">Error</th></tr></thead><tbody>{group.runs.map(run => <tr key={run.id}><td>{new Date(run.startedAt).toLocaleString()}</td><td>{run.trigger}</td><td>{run.status}</td><td>{run.finishedAt ? new Date(run.finishedAt).toLocaleString() : '—'}</td><td>{run.error || '—'}</td></tr>)}</tbody></table></div>)}</div></SettingsSection>
            {!authorizationLost && <DevelopmentLogsPanel session={session} enabled={ops?.developmentLogsEnabled === true} onRequestError={checkAuthorization} />}
        </div>
        <div hidden={tab !== 'matches'}><MatchSuggestions csrfToken={session.csrfToken} onRequestError={checkAuthorization} /></div>
        <div hidden={tab !== 'approvals'}><ApprovalPolicy csrfToken={session.csrfToken} onRequestError={checkAuthorization} /><ApprovalGrants csrfToken={session.csrfToken} canEdit={session.capabilities.manageAccess} users={users} onRequestError={checkAuthorization} /></div><div hidden={tab !== 'users'}><SettingsSection title="New people" description="The role someone gets the first time they sign in. It never applies to people who already have an account, and it cannot be administrator. Every administrator is notified when someone signs in for the first time.">{peopleError && <p role="alert" className="error">{peopleError}</p>}{defaultRole && <label className="field">Role for people who sign in for the first time<select value={defaultRole} onChange={event => void changeDefaultRole(event.target.value as PeopleSettings['defaultRole'])}><option value="viewer">viewer</option><option value="requester">requester</option></select></label>}{peopleMessage && <p role="status">{peopleMessage}</p>}</SettingsSection><UserManagement users={users} rolesFromGroups={rolesFromGroups} csrfToken={session.csrfToken} currentUserId={session.user.id} onRoleChanged={(userId, role) => setUsers(current => current.map(item => item.id === userId ? { ...item, role, roleFromGroups: false } : item))} onRequestError={checkAuthorization} /></div>
    </main>
}
