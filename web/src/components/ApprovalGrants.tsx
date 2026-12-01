import { useEffect, useId, useState } from 'react'
import { api, ApiError, type AdminUser, type ApprovalGrantSettings, type ApprovalGrantSubject } from '../api'
import { SettingsSection } from './SettingsSection'
import { UncertainMutation } from './states/StateViews'
import { Field } from './ui/Field'

const mediaTypes = [['movie', 'Movie'], ['tv', 'TV'], ['album', 'Album'], ['song', 'Song'], ['game', 'Game'], ['audiobook', 'Audiobook']] as const
const mediaLabel = Object.fromEntries(mediaTypes) as Record<string, string>
const roleLabel: Record<string, string> = { requester: 'Requester', admin: 'Admin', superuser: 'Superuser' }

type Props = { csrfToken: string; canEdit: boolean; users: AdminUser[]; onRequestError: (error: unknown) => void }

// Approval grants (D046): additive rules that approve new requests by a role or
// one person. Only a superuser saves; an administrator can read them.
// The card's summary of a subject's media: all, none, or the chosen types.
const summarise = (types: string[]) => types.length === 0 ? 'No media' : types.length === mediaTypes.length ? 'All media' : mediaTypes.filter(([m]) => types.includes(m)).map(([, label]) => label).join(', ')

export function ApprovalGrants({ csrfToken, canEdit, users: loadedUsers, onRequestError }: Props) {
    // The users list may not have loaded yet; an absent list is an empty one.
    const users = loadedUsers ?? []
    const [saved, setSaved] = useState<ApprovalGrantSettings | null>(null)
    const [draft, setDraft] = useState<ApprovalGrantSubject[]>([])
    const [reason, setReason] = useState('')
    const [person, setPerson] = useState('')
    const [message, setMessage] = useState('')
    const [error, setError] = useState('')
    const [busy, setBusy] = useState(false)
    // The save's outcome is unknown when the response never arrived (ticket 03).
    const [uncertain, setUncertain] = useState(false)
    const personId = useId()
    const [openPanels, setOpenPanels] = useState<Record<string, boolean>>({})

    // An answer without a field (a partial or an older response) reads as empty, never as a crash.
    function accept(result: Partial<ApprovalGrantSettings>) {
        const next: ApprovalGrantSettings = { revision: result.revision ?? 0, grantableRoles: result.grantableRoles ?? [], grants: result.grants ?? [] }
        setSaved(next); setDraft(next.grants.map(g => ({ ...g, mediaTypes: [...g.mediaTypes] })))
        return next
    }
    function load() {
        return api<Partial<ApprovalGrantSettings>>('/admin/settings/approval-grants', { cache: 'no-store' })
            .then(accept)
            .catch(e => { onRequestError(e); setError('Could not load the approval grants') })
    }
    useEffect(() => { void load() }, [])

    if (!saved) return <SettingsSection title="Approval grants" description="Loading approval grants…"><p role="status">Loading…</p></SettingsSection>

    const nameOf = (id: string) => { const u = users.find(item => item.id === id); return u ? (u.displayName || u.email || u.id) : id }
    const subjectLabel = (g: ApprovalGrantSubject) => g.subjectKind === 'role' ? roleLabel[g.subject] ?? g.subject : nameOf(g.subject)
    const key = (g: ApprovalGrantSubject) => `${g.subjectKind}|${g.subject}`
    const dirty = JSON.stringify(normalize(draft)) !== JSON.stringify(normalize(saved.grants))
    const people = users.filter(u => u.canRequest && !draft.some(g => g.subjectKind === 'user' && g.subject === u.id))

    function normalize(list: ApprovalGrantSubject[]) {
        return list.filter(g => g.mediaTypes.length > 0).map(g => ({ subjectKind: g.subjectKind, subject: g.subject, mediaTypes: mediaTypes.map(([m]) => m).filter(m => g.mediaTypes.includes(m)) })).sort((a, b) => key(a).localeCompare(key(b)))
    }
    function rowFor(kind: 'role' | 'user', subject: string): ApprovalGrantSubject {
        return draft.find(g => g.subjectKind === kind && g.subject === subject) ?? { subjectKind: kind, subject, mediaTypes: [] }
    }
    function setMedia(kind: 'role' | 'user', subject: string, media: string, on: boolean) {
        setMessage(''); setError('')
        setDraft(current => {
            const others = current.filter(g => !(g.subjectKind === kind && g.subject === subject))
            const row = rowFor(kind, subject)
            const mediaTypesNext = on ? [...row.mediaTypes, media] : row.mediaTypes.filter(m => m !== media)
            return [...others, { subjectKind: kind, subject, mediaTypes: mediaTypesNext }]
        })
    }
    function addPerson() {
        if (!person) return
        setMessage(''); setError('')
        setDraft(current => [...current, { subjectKind: 'user', subject: person, mediaTypes: [] }])
        setPerson('')
    }
    function removePerson(id: string) {
        setMessage(''); setError('')
        setDraft(current => current.filter(g => !(g.subjectKind === 'user' && g.subject === id)))
    }

    async function save() {
        setBusy(true); setMessage(''); setError(''); setUncertain(false)
        try {
            const grants = normalize(draft)
            const result = accept(await api<Partial<ApprovalGrantSettings>>('/admin/settings/approval-grants', { method: 'PUT', body: JSON.stringify({ expectedRevision: saved!.revision, reason: reason.trim(), grants }) }, csrfToken))
            setReason('')
            setMessage(result.grants.length ? `Approval grants saved. Requests from ${result.grants.map(subjectLabel).join(', ')} are approved for the types chosen, from now on.` : 'Approval grants cleared. Every request waits unless the approval policy above approves it.')
        } catch (e) {
            onRequestError(e)
            if (!(e instanceof ApiError)) {
                // No response: the save may have been applied. Reconcile before resubmitting.
                setUncertain(true)
            } else if (e.code === 'revision_conflict') {
                setError('Someone else changed the approval grants. Your choices were not saved; the current grants are shown below.')
                await load()
            } else {
                setError(e instanceof Error ? e.message : 'Could not save the approval grants')
            }
        } finally { setBusy(false) }
    }

    const requesterGranted = draft.some(g => g.subjectKind === 'role' && g.subject === 'requester' && g.mediaTypes.length > 0)
    const roles = (saved.grantableRoles.length ? saved.grantableRoles : ['requester', 'admin', 'superuser']) as string[]
    const personRows = draft.filter(g => g.subjectKind === 'user')

    return <SettingsSection title="Approval grants" description="Requests made by a role or one person start approved for the media types chosen. A grant adds to the approval policy above and applies to new requests only. Viewers cannot receive a grant.">
        {error && <p role="alert" className="error">{error}</p>}
        {uncertain && <UncertainMutation onReconcile={() => { setUncertain(false); void load() }} />}
        {!canEdit && <p className="fieldHelp">Only a superuser can change approval grants.</p>}
        {canEdit ? <>
            <section className="grantCard" aria-labelledby="grant-roles">
                <div className="grantHead"><h3 id="grant-roles">Role-based approval</h3><p className="fieldHelp">Additional automatic approval for eligible roles.</p></div>
                {roles.map(role => {
                    const name = roleLabel[role] ?? role
                    const k = `role|${role}`
                    const isOpen = !!openPanels[k]
                    const row = rowFor('role', role)
                    return <div className="grantItem" key={role}>
                        <div className="grantLine"><strong>{name}</strong><span className="grantSummary">{summarise(row.mediaTypes)}</span><button type="button" className="button secondary" aria-expanded={isOpen} aria-controls={`panel-${role}`} onClick={() => setOpenPanels(current => ({ ...current, [k]: !isOpen }))}>Configure {name}</button></div>
                        <div id={`panel-${role}`} className="grantPanel" hidden={!isOpen}>{mediaTypes.map(([m, label]) => <label key={m} className="grantSwitch"><input type="checkbox" className="toggleSwitch" checked={row.mediaTypes.includes(m)} onChange={event => setMedia('role', role, m, event.target.checked)} /><span className="sr-only">{name} </span>{label}</label>)}</div>
                    </div>
                })}
            </section>
            <section className="grantCard" aria-labelledby="grant-people">
                <div className="grantHead"><h3 id="grant-people">Individual user approval</h3><p className="fieldHelp">Grant additional approval without changing a user’s role.</p></div>
                {personRows.length === 0 && <p className="fieldHelp">No one has an individual grant.</p>}
                {personRows.map(row => {
                    const name = nameOf(row.subject)
                    const k = `user|${row.subject}`
                    const isOpen = !!openPanels[k]
                    return <div className="grantItem" key={row.subject}>
                        <div className="grantLine"><strong>{name}</strong><span className="grantSummary">{summarise(row.mediaTypes)}</span><button type="button" className="button secondary" aria-expanded={isOpen} aria-controls={`panel-user-${row.subject}`} onClick={() => setOpenPanels(current => ({ ...current, [k]: !isOpen }))}>Edit {name}</button><button type="button" className="button quiet" onClick={() => removePerson(row.subject)}>Remove {name}</button></div>
                        <div id={`panel-user-${row.subject}`} className="grantPanel" hidden={!isOpen}>{mediaTypes.map(([m, label]) => <label key={m} className="grantSwitch"><input type="checkbox" className="toggleSwitch" checked={row.mediaTypes.includes(m)} onChange={event => setMedia('user', row.subject, m, event.target.checked)} /><span className="sr-only">{name} </span>{label}</label>)}</div>
                    </div>
                })}
                <div className="row grantAdd">
                    <label htmlFor={personId}>Add a person</label>
                    <select id={personId} value={person} onChange={event => setPerson(event.target.value)}>
                        <option value="">Choose a person</option>
                        {people.map(u => <option key={u.id} value={u.id}>{u.displayName || u.email || u.id}</option>)}
                    </select>
                    <button type="button" className="button secondary" onClick={addPerson} disabled={!person}>Add user</button>
                </div>
                <p className="fieldHelp">Grants are additive. Viewers cannot receive a grant.</p>
            </section>
            {requesterGranted && <p role="note" className="warning">Every requester’s new requests for the chosen types will be approved without review.</p>}
            <Field label="Reason for this change (recorded in the audit log)">{control => <textarea {...control} value={reason} maxLength={500} rows={2} onChange={event => setReason(event.target.value)} />}</Field>
            <div className="row"><button type="button" className="button" onClick={() => void save()} disabled={busy || !dirty || reason.trim() === ''}>{busy ? 'Saving…' : 'Save approval grants'}</button></div>
        </> : <ul>{saved.grants.length === 0 && <li>No approval grants.</li>}{saved.grants.map(g => <li key={key(g)}>{subjectLabel(g)}: {g.mediaTypes.map(m => mediaLabel[m] ?? m).join(', ') || 'none'}</li>)}</ul>}
        {message && <p role="status">{message}</p>}
    </SettingsSection>
}
