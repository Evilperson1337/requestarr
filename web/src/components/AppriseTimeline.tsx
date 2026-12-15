import { useEffect, useId, useState, type FormEvent } from 'react'
import { api } from '../api'

// Only events Requestarr produces today. Request processing, partial availability
// and request creation have no event in the app yet, so they are not listed.
const eventGroups: { heading: string; events: { kind: string; label: string }[] }[] = [
    { heading: 'Requests', events: [
        { kind: 'request_auto_approved', label: 'Request approved automatically' },
        { kind: 'request_approved', label: 'Request approved' },
        { kind: 'request_declined', label: 'Request declined' },
        { kind: 'request_cancelled', label: 'Request cancelled' },
        { kind: 'request_available', label: 'Request now available' },
    ] },
    { heading: 'Issues', events: [
        { kind: 'issue_reported', label: 'Issue reported' },
        { kind: 'issue_updated', label: 'Issue updated' },
        { kind: 'issue_resolved', label: 'Issue resolved' },
        { kind: 'issue_reopened', label: 'Issue reopened' },
    ] },
]

type TimelineSettings = { richAvailable: boolean; richEnabled: boolean; disabledEvents: string[] }

export function AppriseTimeline({ csrfToken, onRequestError }: { csrfToken: string; onRequestError: (error: unknown) => void }) {
    const id = useId()
    const [saved, setSaved] = useState<TimelineSettings | null>(null)
    const [enabled, setEnabled] = useState(false)
    const [disabled, setDisabled] = useState<string[]>([])
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [notice, setNotice] = useState('')
    useEffect(() => {
        const controller = new AbortController()
        api<TimelineSettings>('/admin/settings/apprise', { cache: 'no-store', signal: controller.signal }).then(result => {
            if (controller.signal.aborted) return
            if (!result || typeof result.richAvailable !== 'boolean' || !Array.isArray(result.disabledEvents)) throw new Error('invalid response')
            setSaved(result); setEnabled(result.richEnabled); setDisabled(result.disabledEvents)
        }).catch(e => { if (!controller.signal.aborted) { onRequestError(e); setError('Timeline settings could not be loaded.') } })
        return () => controller.abort()
    }, [onRequestError])
    if (!saved) return <p role={error ? 'alert' : 'status'}>{error || 'Loading timeline settings…'}</p>
    const same = saved.richEnabled === enabled && saved.disabledEvents.length === disabled.length && saved.disabledEvents.every(k => disabled.includes(k))
    const dirty = !same
    const toggleEvent = (kind: string, on: boolean) => {
        setNotice(''); setError('')
        setDisabled(list => on ? list.filter(k => k !== kind) : [...list, kind])
    }
    const save = async (event: FormEvent) => {
        event.preventDefault()
        setBusy(true); setError(''); setNotice('')
        try {
            const result = await api<TimelineSettings>('/admin/settings/apprise', { method: 'PUT', body: JSON.stringify({ richEnabled: enabled, disabledEvents: disabled }) }, csrfToken)
            setSaved(result); setEnabled(result.richEnabled); setDisabled(result.disabledEvents)
            setNotice('Discord timeline settings saved and applied.')
        } catch (e) {
            onRequestError(e)
            setError('Discord timeline settings could not be saved. Nothing changed.')
        } finally {
            setBusy(false)
        }
    }
    return <form onSubmit={event => void save(event)} aria-labelledby={`${id}-heading`}>
        <h3 id={`${id}-heading`}>Discord timeline messages</h3>
        <p className="fieldHelp">Discord destinations on the saved route get rich timeline messages with the poster, synopsis and each step. Other destinations keep plain text.</p>
        {!saved.richAvailable && <p className="fieldHelp">Rich messages need the Discord templates mounted in the Apprise server. Set REQUESTARR_APPRISE_RICH_TEMPLATE_DIR on this server to enable them.</p>}
        <label className="check"><input type="checkbox" checked={enabled} disabled={busy || !saved.richAvailable} onChange={event => { setEnabled(event.target.checked); setNotice(''); setError('') }} /> Send rich Discord messages</label>
        <fieldset disabled={busy}>
            <legend>Events to send</legend>
            <p className="fieldHelp">An event that is switched off is not sent to any destination.</p>
            {eventGroups.map(group => <div key={group.heading}>
                <h4>{group.heading}</h4>
                {group.events.map(ev => <label key={ev.kind} className="check"><input type="checkbox" checked={!disabled.includes(ev.kind)} onChange={event => toggleEvent(ev.kind, event.target.checked)} /> {ev.label}</label>)}
            </div>)}
        </fieldset>
        <button className="button" type="submit" disabled={!dirty || busy}>{busy ? 'Saving…' : 'Save Timeline Settings'}</button>
        {notice && <p role="status">{notice}</p>}{error && <p role="alert">{error}</p>}
    </form>
}
