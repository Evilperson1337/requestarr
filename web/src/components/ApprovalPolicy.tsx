import { useEffect, useState, type ReactNode } from 'react'
import { api, type ApprovalSettings } from '../api'
import { SettingsSection } from './SettingsSection'

const mediaTypes = [['movie', 'Movies'], ['tv', 'TV Shows'], ['album', 'Albums'], ['song', 'Songs'], ['game', 'Games'], ['audiobook', 'Audiobooks']] as const

// A line icon for each category (reference approvals-v4). Decorative: the words name the category.
const glyphs: Record<string, ReactNode> = {
    movie: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" /></>,
    tv: <><rect x="3" y="5" width="18" height="12" rx="2" /><path d="M8 21h8M12 17v4" /></>,
    album: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2.5" /></>,
    song: <><path d="M9 18V6l10-2v12" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="16" r="2.5" /></>,
    game: <><path d="M7 7h10a4 4 0 014 4l-1 5a2.5 2.5 0 01-4.4 1.2L14 15h-4l-1.6 2.2A2.5 2.5 0 014 16l-1-5a4 4 0 014-4z" /><path d="M8 10v3M6.5 11.5h3M15.5 10.5h.01M17.5 12.5h.01" /></>,
    audiobook: <><path d="M4 15v-3a8 8 0 0116 0v3" /><rect x="3" y="14" width="4" height="6" rx="1.5" /><rect x="17" y="14" width="4" height="6" rx="1.5" /></>,
}

// The approval policy (D036): media types whose new requests start approved.
export function ApprovalPolicy({ csrfToken, onRequestError }: { csrfToken: string; onRequestError: (error: unknown) => void }) {
    const [chosen, setChosen] = useState<string[] | null>(null)
    const [message, setMessage] = useState('')
    const [error, setError] = useState('')
    useEffect(() => {
        api<ApprovalSettings>('/admin/settings/approvals', { cache: 'no-store' }).then(result => setChosen(result.autoApproveTypes)).catch(e => { onRequestError(e); setError('Could not load the approval settings') })
    }, [onRequestError])
    async function toggle(type: string, on: boolean) {
        if (!chosen) return
        const next = mediaTypes.map(([key]) => key as string).filter(key => key === type ? on : chosen.includes(key))
        setMessage(''); setError(''); setChosen(next)
        try {
            const saved = await api<ApprovalSettings>('/admin/settings/approvals', { method: 'PUT', body: JSON.stringify({ autoApproveTypes: next }) }, csrfToken)
            setChosen(saved.autoApproveTypes)
            const names = mediaTypes.filter(([key]) => saved.autoApproveTypes.includes(key)).map(([, label]) => label)
            setMessage(names.length ? `Requests for ${names.join(', ')} are approved automatically.` : 'Every request waits for an administrator to approve it.')
        } catch (e) { setChosen(chosen); onRequestError(e); setError(e instanceof Error ? e.message : 'Could not save the approval settings') }
    }
    return <SettingsSection title="Approvals" description="Requests of the chosen types start approved, with a note in their history that a policy approved them. Everything else waits for an administrator. This applies to new requests only; requests already waiting stay as they are.">
        {error && <p role="alert" className="error">{error}</p>}
        {chosen && <p className="grantSummary">{chosen.length} automatic · {mediaTypes.length - chosen.length} manual</p>}
        {chosen && <fieldset className="policyChoices"><legend>Approve These Automatically</legend>{mediaTypes.map(([key, label]) => <label className="switchRow policyRow" key={key}>
            <svg className="policyIcon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{glyphs[key]}</svg>
            <span className="policyName">{label}</span>
            <span className={`switchStatus${chosen.includes(key) ? ' on' : ''}`}><span aria-hidden="true">{chosen.includes(key) ? '✓ ' : '◷ '}</span>{chosen.includes(key) ? 'Automatic' : 'Manual by default'}</span>
            <input type="checkbox" className="toggleSwitch" aria-label={label} checked={chosen.includes(key)} onChange={event => void toggle(key, event.target.checked)} />
        </label>)}</fieldset>}
        {chosen && <p className="fieldHelp">Category changes save automatically.</p>}
        {message && <p role="status">{message}</p>}
    </SettingsSection>
}
