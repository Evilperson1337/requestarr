import { useCallback, useEffect, useState } from 'react'
import { api, ApiError, type AdminUser, type JobRun, type PeopleSettings, type OperationalStatus, type Session, type SourceRuns } from '../api'
import { navigate, useLocation } from '../navigation'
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
import { followLink } from '../navigation'
import { CredentialsReview } from '../components/CredentialsReview'
import { ProviderLogo } from '../components/ProviderLogo'
import { Dialog } from '../components/ui/Dialog'

const allTabs = [['libraries', 'Media Libraries'], ['metadata', 'Metadata Providers'], ['notifications', 'Notification Delivery'], ['authentication', 'Authentication'], ['activity', 'Activity'], ['matches', 'Matches'], ['users', 'Users'], ['approvals', 'Approval Policies'], ['credentials', 'Stored Credentials']] as const
// The section list is grouped as in settings-v4: integrations, who may sign in and manage access, and operations.
const railGroups = [['Integrations', ['libraries', 'metadata', 'notifications']], ['Access', ['authentication', 'users', 'approvals', 'credentials']], ['Operations', ['activity', 'matches']]] as const
type TabKey = (typeof allTabs)[number][0]
// Integrations and Authentication hold connections, credentials and sign-in: the owner's, and absent for everyone else. Logs is its own page (D044).
const accessTabs: TabKey[] = ['libraries', 'metadata', 'notifications', 'authentication', 'credentials']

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
    const [usersError, setUsersError] = useState('')
    const [defaultRole, setDefaultRole] = useState<PeopleSettings['defaultRole'] | null>(null)
    const [peopleMessage, setPeopleMessage] = useState('')
    const [peopleError, setPeopleError] = useState('')
    const [notice, setNotice] = useState('')
    const [sources, setSources] = useState<SourceRuns[]>([])
    const [historySource, setHistorySource] = useState('')
    const [historyStatus, setHistoryStatus] = useState('')
    const [historyTrigger, setHistoryTrigger] = useState('')
    const [selectedRun, setSelectedRun] = useState<{ run: JobRun; sourceName: string } | null>(null)
    const [starting, setStarting] = useState('')
    const [ops, setOps] = useState<OperationalStatus | null>(null)
    const [opsError, setOpsError] = useState('')
    const [statusFailed, setStatusFailed] = useState(false)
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
    // A failed refresh keeps the last status on screen, says so, and locks the sync controls until a refresh works (reference activity-v3 refresh-failure).
    const loadStatus = useCallback(() => api<OperationalStatus>('/admin/status', { cache: 'no-store' }).then(result => { setOps(withLists(result)); setStatusFailed(false) }).catch(e => { checkAuthorization(e); setStatusFailed(true) }), [checkAuthorization])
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
    useEffect(() => { api<{ users: AdminUser[]; rolesFromGroups?: boolean }>('/admin/users').then(result => { setUsers(result.users); setRolesFromGroups(!!result.rolesFromGroups) }).catch(e => { checkAuthorization(e); setUsersError(e instanceof ApiError && e.status === 403 ? 'You don’t have access to users. Ask an administrator if you think you should have access.' : 'Could not load users. Try again later.') }) }, [checkAuthorization])
    const when = (value: string | null | undefined) => value ? new Date(value).toLocaleString() : 'Never'
    const tabs = allTabs.filter(([key]) => session.capabilities.manageAccess || !accessTabs.includes(key))
    // Which page opens: ?tab=, where the old ?tab=integrations means Media Libraries, else the page an anchor names, else the first.
    const [tab, setTab] = useState<TabKey>(() => {
        const requested = new URLSearchParams(window.location.search).get('tab')
        const byTab = tabs.find(([key]) => key === (requested === 'integrations' ? 'libraries' : requested))?.[0]
        const byAnchor = tabs.find(([key]) => `#group-${key === 'libraries' ? 'libraries' : key}` === window.location.hash)?.[0]
        return byTab ?? byAnchor ?? tabs[0][0]
    })
    // A link to another tab while Settings is open (for example "View sync activity") changes the address; follow it.
    const location = useLocation()
    useEffect(() => {
        const requested = new URLSearchParams(location.includes('?') ? location.slice(location.indexOf('?')) : '').get('tab')
        const next = tabs.find(([key]) => key === (requested === 'integrations' ? 'libraries' : requested))?.[0]
        if (next) setTab(next)
    }, [location])
    // A deep link such as /settings?tab=integrations#group-metadata (from Get Started) scrolls to its section once it exists.
    useEffect(() => { if (ops && window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView() }, [ops])
    const failing = ops?.sources.filter(source => source.configured && source.lastRun?.status === 'failed').length ?? 0
    const configuredSources = ops?.sources.filter(source => source.configured).length ?? 0
    const runningSources = ops?.sources.filter(source => source.configured && source.lastRun?.status === 'running').length ?? 0
    const sourceName = (id: string) => ops?.sources.find(source => source.slug === id)?.name ?? id
    const allRuns = sources.flatMap(group => group.runs.map(run => ({ run, sourceName: group.name || sourceName(group.sourceId) })))
        .sort((a, b) => Date.parse(b.run.startedAt) - Date.parse(a.run.startedAt))
    const filteredRuns = allRuns.filter(({ run, sourceName: name }) =>
        (!historySource || name === historySource) && (!historyStatus || run.status === historyStatus) && (!historyTrigger || run.trigger === historyTrigger))
    const visibleRuns = filteredRuns.slice(0, 6)
    const runDuration = (run: JobRun) => {
        if (!run.finishedAt) return '—'
        const seconds = Math.max(0, Math.round((Date.parse(run.finishedAt) - Date.parse(run.startedAt)) / 1000))
        return seconds < 60 ? `${seconds} sec` : `${Math.floor(seconds / 60)} min ${seconds % 60} sec`
    }
    const runStatus = (status: JobRun['status']) => status === 'running' ? 'Running' : status === 'failed' ? 'Failed' : 'Succeeded'
    return <main className="shell settingsPage"><p className="settingsCrumb">Settings / {allTabs.find(([key]) => key === tab)?.[1] ?? ""}</p><h1 id="opsHeading">Settings</h1>
        <div className="settingsTabs" role="group" aria-label="Settings Sections">{railGroups.map(([title, keys]) => {
            const shown = tabs.filter(([key]) => (keys as readonly string[]).includes(key))
            if (shown.length === 0) return null
            return <div key={title} className="settingsGroup" role="group" aria-label={title}><span className="settingsGroupTitle" aria-hidden="true">{title}</span>{shown.map(([key, label]) => <button key={key} type="button" className="settingsTab" aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>)}</div>
        })}</div>
        {session.capabilities.manageAccess && tab === 'authentication' && !authorizationLost && <AuthenticationSettings session={session} onRequestError={checkAuthorization} />}
        {session.capabilities.manageAccess && tab === 'credentials' && !authorizationLost && <CredentialsReview onRequestError={checkAuthorization} />}
        {opsError && <p role="alert" className="error">{opsError}</p>}{!ops && !opsError && <Skeleton label="Loading operational status" />}
        {ops && session.capabilities.manageAccess && <div hidden={tab !== 'libraries'}>
            <section className="integrationGroup" aria-labelledby="group-libraries"><div className="groupHead"><h2 id="group-libraries">Media Libraries</h2><p>Where Requestarr looks to see what you already have. Saving an address or its credential applies at once; an address set by an environment variable is shown but cannot be changed here.</p></div>
                <p className="integrationSummary">{ops.sources.filter(source => source.configured).length} of {ops.sources.length} Configured{failing > 0 && <> · <span className="integrationIssue">{failing} Sync {failing === 1 ? 'Issue' : 'Issues'}</span></>}<> · <a href="/settings?tab=activity" onClick={event => { event.preventDefault(); navigate('/settings?tab=activity') }}>View sync activity →</a></></p>
                <LibraryConnections csrfToken={session.csrfToken} onRequestError={checkAuthorization} sources={ops.sources} syncing={starting || (syncActive ? 'running' : '')} syncLocked={statusFailed} onSync={slug => void syncNow(slug)} /></section>
            <SecretsReview csrfToken={session.csrfToken} onRequestError={checkAuthorization} />
        </div>}
        {ops && session.capabilities.manageAccess && <div hidden={tab !== 'metadata'}>
            <section className="integrationGroup" aria-labelledby="group-metadata"><div className="groupHead"><h2 id="group-metadata">Metadata Providers</h2><p>Where a pasted link is looked up and a name is searched. Credentials are stored encrypted, never shown again, and apply as soon as you save them, including whether Movies &amp; TV and Games appear as search types; an environment value always wins.</p></div>
                <p className="integrationSummary">{ops.providers.filter(provider => ['tmdb', 'igdb'].includes(provider.key) && provider.configured).length} of 2 Configured · {ops.providers.filter(provider => provider.key === 'musicbrainz').length} Built-In</p>
                <ProviderIntegrations providers={ops.providers} keys={['tmdb', 'musicbrainz', 'igdb']} csrfToken={session.csrfToken} onRequestError={checkAuthorization} onChanged={() => void loadStatus()} /></section>
        </div>}
        {ops && session.capabilities.manageAccess && <div hidden={tab !== 'notifications'}>
            <section className="integrationGroup deliveryGroup" aria-labelledby="group-notifications"><div className="groupHead"><h2 id="group-notifications">Notification Delivery</h2><p>How people hear that a request is available.</p></div>
                <p className="integrationSummary">{ops.providers.filter(provider => provider.key === 'apprise' && provider.configured).length} of 1 Configured</p>
                <ProviderIntegrations providers={ops.providers} keys={['apprise']} csrfToken={session.csrfToken} onRequestError={checkAuthorization} onChanged={() => void loadStatus()} />
                <div className="deliveryInbox"><div><h3>In-App Notifications</h3><p>Requestarr inbox · Built-in notifications, independent of external delivery.</p></div><a href="/notifications" onClick={followLink}>View inbox →</a></div></section>
        </div>}
        <div hidden={tab !== 'activity'}>
            <h2 className="settingsPageTitle">Activity</h2><p className="settingsPageIntro">Monitor library synchronization and investigate operational errors.</p>
            {statusFailed && <p role="alert" className="activityRefreshFailure">Could not refresh operational status. The last status is shown below, and synchronization controls are disabled. Try Refresh again.</p>}
            <div className="activityStatusBar"><p><span>{configuredSources} Configured</span> · {runningSources} Running · <span className={failing ? 'activityWarning' : ''}>{failing} Source{failing === 1 ? '' : 's'} with Sync Issues</span></p><button className="button secondary" type="button" disabled={!!starting} onClick={() => { setError(''); setNotice(''); void Promise.all([loadRuns(), loadStatus()]) }}>Refresh</button></div>
            {ops && <section className="activitySources" aria-labelledby="activity-sources-title"><h3 id="activity-sources-title">Library Synchronization</h3>{syncActive && <p className="activityHint">A synchronization is running. New syncs are paused until it finishes.</p>}<ul>{ops.sources.map(source => <li key={source.slug}><ProviderLogo slug={source.slug} /><div><strong>{source.name}</strong><span>{source.configured ? 'Configured' : 'Not Configured'}</span></div><span className={`activityRunStatus ${source.lastRun?.status ?? 'none'}`}>{source.lastRun ? runStatus(source.lastRun.status) : 'No Runs'}</span><span><small>Last Success</small>{when(source.lastSuccessAt)}</span>{source.configured && <button className="button secondary" type="button" disabled={!!starting || syncActive || statusFailed} onClick={() => void syncNow(source.slug)}>{starting === source.slug || source.lastRun?.status === 'running' ? 'Syncing…' : source.lastRun?.status === 'failed' ? 'Retry Sync' : 'Sync Now'}</button>}</li>)}</ul>{ops.recentErrors.length === 0 ? <EmptyState title="No recent job errors." compact /> : ops.recentErrors.map(entry => <div className="activityCallout" role="note" key={entry.run.id}><span aria-hidden="true">⚠</span><div><strong>{entry.source} · Last sync failed</strong><p>{entry.run.error || 'No error details recorded.'}</p></div><button type="button" className="button quiet" onClick={() => setSelectedRun({ run: entry.run, sourceName: entry.source })}>Run Details</button></div>)}</section>}
            <SettingsSection title="Sync History" description="Recent runs across connected libraries." wide>{error && <p role="alert" className="error">{error}</p>}{notice && <p role="status">{notice}</p>}<div className="activityFilters"><label>Source<select value={historySource} onChange={event => setHistorySource(event.target.value)}><option value="">All Sources</option>{ops?.sources.map(source => <option key={source.slug} value={source.name}>{source.name}</option>)}</select></label><label>Status<select value={historyStatus} onChange={event => setHistoryStatus(event.target.value)}><option value="">All Statuses</option><option value="running">Running</option><option value="succeeded">Succeeded</option><option value="failed">Failed</option></select></label><label>Trigger<select value={historyTrigger} onChange={event => setHistoryTrigger(event.target.value)}><option value="">All Triggers</option><option value="schedule">Scheduled</option><option value="manual">Manual</option></select></label><button className="button secondary" type="button" onClick={() => { setHistorySource(''); setHistoryStatus(''); setHistoryTrigger('') }}>Reset</button></div><p className="activityCount" aria-live="polite">{visibleRuns.length} recent runs shown</p>{visibleRuns.length === 0 ? <EmptyState title="No matching runs. Reset filters to see recent history." compact /> : <div className="table-wrap activityHistory" role="region" aria-label="Sync History" tabIndex={0}><table><thead><tr>{['Source', 'Started', 'Trigger', 'Status', 'Duration', 'Action'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead><tbody>{visibleRuns.map(({ run, sourceName: name }) => <tr key={run.id}><th scope="row">{name}</th><td><time dateTime={run.startedAt}>{new Date(run.startedAt).toLocaleString()}</time></td><td>{run.trigger === 'schedule' ? 'Scheduled' : 'Manual'}</td><td><span className={`activityRunStatus ${run.status}`}>{run.status === 'failed' ? <><span aria-hidden="true">⚠ </span>Failed</> : runStatus(run.status)}</span></td><td>{runDuration(run)}</td><td><button type="button" className="button secondary" aria-label={`Details for ${name} ${new Date(run.startedAt).toLocaleString()}`} onClick={() => setSelectedRun({ run, sourceName: name })}>Details</button></td></tr>)}</tbody></table></div>}</SettingsSection>
            <p className="activityAvailabilityNote">Availability is confirmed by positive library evidence. Sync errors do not change previously observed availability.</p>
            {!authorizationLost && <DevelopmentLogsPanel session={session} enabled={ops?.developmentLogsEnabled === true} onRequestError={checkAuthorization} />}
            {selectedRun && <Dialog labelledBy="sync-run-title" onClose={() => setSelectedRun(null)}><h2 id="sync-run-title">Sync Run Details</h2><p>{selectedRun.sourceName} · {selectedRun.run.trigger === 'schedule' ? 'Scheduled' : 'Manual'}</p><dl className="activityRunDetails"><div><dt>Status</dt><dd>{runStatus(selectedRun.run.status)}</dd></div><div><dt>Started</dt><dd>{new Date(selectedRun.run.startedAt).toLocaleString()}</dd></div><div><dt>Finished</dt><dd>{selectedRun.run.finishedAt ? new Date(selectedRun.run.finishedAt).toLocaleString() : 'Not finished'}</dd></div><div><dt>Duration</dt><dd>{runDuration(selectedRun.run)}</dd></div><div><dt>Run ID</dt><dd>{selectedRun.run.id}</dd></div></dl><p className={selectedRun.run.error ? 'error' : ''}>{selectedRun.run.error || 'No error recorded.'}</p></Dialog>}
        </div>
        <div hidden={tab !== 'matches'}><MatchSuggestions csrfToken={session.csrfToken} onRequestError={checkAuthorization} /></div>
        <div className="approvalsView" hidden={tab !== 'approvals'}><h2 className="settingsPageTitle">Approval Policies</h2><p className="settingsPageIntro">Choose which new media requests are approved automatically.</p><ApprovalPolicy csrfToken={session.csrfToken} onRequestError={checkAuthorization} /><ApprovalGrants csrfToken={session.csrfToken} canEdit={session.capabilities.manageAccess} users={users} onRequestError={checkAuthorization} /></div><div className="usersView" hidden={tab !== 'users'}><h2 className="settingsPageTitle">Users</h2><p className="settingsPageIntro">Manage access and permissions for people in your Requestarr instance.</p><SettingsSection title="New People" description="The role someone gets the first time they sign in. It never applies to people who already have an account, and it cannot be administrator. Every administrator is notified when someone signs in for the first time.">{peopleError && <p role="alert" className="error">{peopleError}</p>}{defaultRole && <label className="field">Role for people who sign in for the first time<select value={defaultRole} onChange={event => void changeDefaultRole(event.target.value as PeopleSettings['defaultRole'])}><option value="viewer">Viewer</option><option value="requester">Requester</option></select></label>}{peopleMessage && <p role="status">{peopleMessage}</p>}</SettingsSection>{usersError ? <SettingsSection title="User Management"><p role="alert" className="error">{usersError}</p></SettingsSection> : <UserManagement users={users} rolesFromGroups={rolesFromGroups} csrfToken={session.csrfToken} currentUserId={session.user.id} onRoleChanged={(userId, role) => setUsers(current => current.map(item => item.id === userId ? { ...item, role, roleFromGroups: false } : item))} onRequestError={checkAuthorization} />}</div>
    </main>
}
