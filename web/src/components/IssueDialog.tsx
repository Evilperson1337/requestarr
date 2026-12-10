import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, type IssueDetail, type IssueStatus, type Session } from '../api'
import { describeSelection } from '../selection'
import { Dialog } from './ui/Dialog'

const labels: Record<IssueStatus, string> = { open: 'Open', in_progress: 'In Progress', resolved: 'Resolved', closed: "Closed (Won't Fix)" }
const eventLabels: Record<string, string> = { reported: 'reported this', reporter_added: 'reported it too', commented: 'commented', in_progress: 'started working on it', resolved: 'resolved it', closed: "closed it (won't fix)", reopened: 'set it back to open', left: 'stopped following' }
const issueDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
const issueDateTime = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })

export function IssueDialog({ id, session, onClose, onChanged }: { id: string; session: Session; onClose: () => void; onChanged: () => void }) {
    const [detail, setDetail] = useState<IssueDetail | null>(null)
    const [error, setError] = useState('')
    const [missing, setMissing] = useState(false)
    const [comment, setComment] = useState('')
    const [note, setNote] = useState('')
    const [target, setTarget] = useState<IssueStatus>('open')
    const [busy, setBusy] = useState(false)
    const [showScrollCue, setShowScrollCue] = useState(false)
    const dialogRef = useRef<HTMLElement>(null)
    const admin = session.capabilities.manageRequests
    const load = useCallback(async () => {
        try { setDetail(await api<IssueDetail>(`/issues/${encodeURIComponent(id)}`, { cache: 'no-store' })); setMissing(false) }
        catch (e) { if (e instanceof ApiError && e.status === 404) setMissing(true); else setError(e instanceof Error ? e.message : 'The issue could not be loaded.') }
    }, [id])
    useEffect(() => { void load() }, [load])
    useEffect(() => { if (detail) setTarget(detail.issue.status) }, [detail?.issue.status, detail?.issue.id])
    useEffect(() => {
        const dialog = dialogRef.current
        if (!dialog) return
        const updateCue = () => {
            const hasMoreBelow = dialog.scrollHeight - dialog.clientHeight - dialog.scrollTop > 24
            setShowScrollCue(window.matchMedia('(max-width: 600px)').matches && hasMoreBelow && dialog.scrollTop < 16)
        }
        updateCue()
        dialog.addEventListener('scroll', updateCue, { passive: true })
        window.addEventListener('resize', updateCue)
        return () => {
            dialog.removeEventListener('scroll', updateCue)
            window.removeEventListener('resize', updateCue)
        }
    }, [detail])
    async function act(work: () => Promise<unknown>, fail: string) {
        if (busy) return
        setBusy(true); setError('')
        try { await work(); await load(); onChanged() } catch (e) { setError(e instanceof Error && e.message ? e.message : fail) } finally { setBusy(false) }
    }
    const issue = detail?.issue
    return <Dialog ref={dialogRef} labelledBy="issue-dialog-title" size="media" className="issueDialog" onClose={onClose}>
        {!issue ? <><h2 id="issue-dialog-title">{missing ? 'Issue Not Found' : 'Issue Details'}</h2><p role={error || missing ? 'alert' : 'status'}>{missing ? 'It may have been removed, or it is not one you reported.' : error || 'Loading…'}</p></> : <>
            <div className="issueTop">
                <span className={`railCover issueCover${issue.mediaType === 'album' || issue.mediaType === 'song' || issue.mediaType === 'audiobook' ? ' square' : issue.mediaType === 'game' ? ' game' : ''}`}>{issue.artworkUrl ? <img src={issue.artworkUrl} alt={`Cover for ${issue.title}`} /> : <span className="railBlank" aria-hidden="true">{issue.mediaType === 'tv' ? 'TV' : issue.mediaType}</span>}</span>
                <div><p className="issueDialogStatus">{labels[issue.status]}</p><h2 id="issue-dialog-title">{issue.title}{issue.year ? ` (${issue.year})` : ''}</h2><p className="libFacts">Reported {issueDate.format(new Date(issue.createdAt))} · {issue.reporters} {issue.reporters === 1 ? 'reporter' : 'reporters'}</p>{issue.goneFromLibrary && <p role="status" className="tag">No Longer in the Library</p>}{issue.link && <p><a className="button secondary" href={issue.link} target="_blank" rel="noreferrer">Open in {issue.source}</a></p>}</div>
            </div>
            <div className="issueFacts"><div>Issue Type<strong>{issue.kindLabel}</strong></div><div>Affected Content<strong>{describeSelection(issue.part) || 'Whole Item'}</strong></div><div>Library Source<strong>{issue.source}</strong></div></div>
            <div className="issueDialogColumns">
                <div className="issueDiscussion"><section><h3>Reported Problem</h3><p className="issueDescription">{issue.description || 'No description provided.'}</p></section><section><h3>Activity</h3>{detail.events.length === 0 ? <p className="issueEmptyActivity">No Activity Yet.</p> : <ol className="timeline">{detail.events.map(event => <li key={event.id}><div><strong>{event.actorName}</strong> {eventLabels[event.type] ?? event.type}</div><time dateTime={event.at}>{issueDateTime.format(new Date(event.at))}</time>{event.comment && event.comment !== issue.description && <p>{event.comment}</p>}</li>)}</ol>}</section>
                    {(admin || detail.youReported) && <form className="issueComment" onSubmit={event => { event.preventDefault(); if (comment.trim()) void act(() => api(`/issues/${issue.id}/comments`, { method: 'POST', body: JSON.stringify({ text: comment.trim() }) }, session.csrfToken).then(() => setComment('')), 'The comment could not be sent.') }}><label className="field">Add a Comment<textarea maxLength={2000} placeholder="Share an update…" value={comment} disabled={busy} onChange={event => setComment(event.target.value)} /></label><div className="draftActions"><button className="button secondary" type="submit" disabled={busy || !comment.trim()}>Comment</button></div></form>}
                    {detail.youReported && (issue.status === 'open' || issue.status === 'in_progress') && !admin && <div className="draftActions"><button className="button secondary" type="button" disabled={busy} onClick={() => void act(() => api(`/issues/${issue.id}/reporter`, { method: 'DELETE' }, session.csrfToken).then(onClose), 'Could not stop following.')}>Stop Following</button></div>}
                </div>
                {admin && <section className="issueManage" aria-labelledby="issue-manage-heading"><h3 id="issue-manage-heading">Manage Issue</h3><div className="issueStatusForm"><label>Status<select value={target} disabled={busy} onChange={event => setTarget(event.target.value as IssueStatus)}>{(Object.keys(labels) as IssueStatus[]).map(key => <option key={key} value={key}>{labels[key]}</option>)}</select></label><label className="field">Note (Optional)<textarea maxLength={2000} placeholder="Explain the status change…" value={note} disabled={busy} onChange={event => setNote(event.target.value)} /></label></div><div className="draftActions"><button className="button" type="button" disabled={busy || target === issue.status} onClick={() => void act(() => api(`/issues/${issue.id}/status`, { method: 'POST', body: JSON.stringify({ status: target, comment: note.trim() || undefined }) }, session.csrfToken).then(() => setNote('')), 'The status could not be changed.')}>Update Status</button></div>{detail.reporters.length > 0 && <><h3>Reporters</h3><ul>{detail.reporters.map(reporter => <li key={reporter.userId}>{reporter.name}{reporter.left ? ' (stopped following)' : ''}{reporter.note && reporter.note !== issue.description ? `: ${reporter.note}` : ''}</li>)}</ul></>}</section>}
            </div>{error && <p role="alert" className="error">{error}</p>}<div className="issueDialogFooter">{showScrollCue && <span className="issueScrollCue"><span aria-hidden="true">↓</span> {admin || detail?.youReported ? 'Scroll for Comment' : 'More Below'}</span>}<button className="button" type="button" onClick={onClose}>Done</button></div>
        </>}
    </Dialog>
}
