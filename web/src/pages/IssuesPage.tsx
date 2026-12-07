import { useCallback, useEffect, useState } from 'react'
import { api, type Issue, type IssueStatus, type Selection, type Session } from '../api'
import { IssueDialog } from '../components/IssueDialog'
import { EmptyState, Skeleton } from '../components/states/StateViews'
import { followLink, navigate, useLocation } from '../navigation'
import { describeSelection } from '../selection'

const statuses = [['open', 'Open'], ['in_progress', 'In Progress'], ['resolved', 'Resolved'], ['closed', 'Closed'], ['', 'All']] as const
const statusLabels: Record<IssueStatus, string> = { open: 'Open', in_progress: 'In Progress', resolved: 'Resolved', closed: "Closed (Won't Fix)" }
const part = (p: Selection) => describeSelection(p)

function StatusBadge({ status }: { status: IssueStatus }) {
    return <span className={`badge status-${status === 'open' ? 'requested' : status === 'in_progress' ? 'approved' : status === 'resolved' ? 'available' : 'cancelled'}`}>{statusLabels[status]}</span>
}

// Reports of problems with items a library holds (D030). Administrators see every one; everyone else, their own.
export function IssuesPage({ session, onChanged }: { session: Session; onChanged: () => void }) {
    const view = useLocation()
    const params = new URLSearchParams(view.includes('?') ? view.slice(view.indexOf('?')) : '')
    const issueId = params.get('issueId')
    return <><IssueList session={session} />{issueId && <IssueDialog id={issueId} session={session} onChanged={onChanged} onClose={() => navigate('/issues', {}, true)} />}</>
}

function IssueList({ session }: { session: Session }) {
    const [status, setStatus] = useState<string>('open')
    const [items, setItems] = useState<Issue[]>([])
    const [next, setNext] = useState<string | null>(null)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const admin = session.capabilities.manageRequests
    const load = useCallback(async (cursor: string | null) => {
        setLoading(true); setError('')
        const q = new URLSearchParams({ limit: '25' })
        if (status) q.set('status', status)
        if (cursor) q.set('cursor', cursor)
        try {
            const page = await api<{ items: Issue[]; nextCursor: string | null }>(`/issues?${q}`, { cache: 'no-store' })
            if (!page || !Array.isArray(page.items)) throw new Error('Issues could not be loaded.')
            setItems(current => cursor ? [...current, ...page.items] : page.items); setNext(page.nextCursor)
        } catch (e) { setError(e instanceof Error ? e.message : 'Issues could not be loaded.') }
        finally { setLoading(false) }
    }, [status])
    useEffect(() => { setItems([]); void load(null) }, [load])
    return <main className="shell issuesPage">
        <h1>Issues</h1>
        <p className="libFacts">{admin ? 'Problems people have reported with items in your libraries.' : 'Problems you have reported with items in the libraries.'}</p>
        <div className="settingsTabs" role="group" aria-label="Issue Status">{statuses.map(([key, label]) => <button key={key} type="button" className="settingsTab" aria-pressed={status === key} onClick={() => setStatus(key)}>{label}</button>)}</div>
        {error && <p role="alert" className="error">{error}</p>}
        {!loading && !error && items.length === 0 && <EmptyState title={status === 'open' ? 'No open issues.' : 'No issues here.'}>{!admin && <p>Report one from an item in the Library.</p>}</EmptyState>}
        {items.length > 0 && <div className="table-wrap" role="region" aria-label="Issues" tabIndex={0}><table className="issueTable" aria-busy={loading}>
            <caption className="sr-only">Reported issues, newest first</caption>
            <thead><tr><th scope="col">Media</th><th scope="col">Reported Problem</th><th scope="col">Source</th><th scope="col">Reported</th><th scope="col">Status</th></tr></thead>
            <tbody>{items.map(issue => <tr key={issue.id}>
                <td className="issueMediaCell">
                    <div className="issueMediaRow">
                        <span className="issueThumb" aria-hidden="true">{issue.artworkUrl ? <img src={issue.artworkUrl} alt="" loading="lazy" /> : null}</span>
                        <div>
                            <a className="issueTitleLink" href={`/issues?issueId=${issue.id}`} onClick={followLink}>{issue.title}</a>
                            <p className="issueReporters">{issue.reporters} {issue.reporters === 1 ? 'reporter' : 'reporters'}{issue.goneFromLibrary && <span className="tag issueGone">No longer in the library</span>}</p>
                        </div>
                    </div>
                </td>
                <td><span className="issueProblem">{issue.kindLabel}</span><span className="issuePart">{part(issue.part) || 'Whole item'}</span></td>
                <td className="issueSource">{issue.source}</td>
                <td><time dateTime={issue.createdAt}>{new Date(issue.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</time></td>
                <td><StatusBadge status={issue.status} /> <span className="issueChevron" aria-hidden="true">›</span></td>
            </tr>)}</tbody>
        </table></div>}
        {loading && items.length === 0 && <Skeleton label="Loading issues" />}{loading && items.length > 0 && <p role="status">Loading…</p>}
        {next && !loading && <div className="draftActions"><button className="button secondary" type="button" onClick={() => void load(next)}>Show More</button></div>}
    </main>
}
