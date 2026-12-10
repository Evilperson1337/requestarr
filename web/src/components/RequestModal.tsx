import { Dialog } from './ui/Dialog'
import { useRef, useState } from 'react'
import { RequesterPicker } from './RequesterPicker'
import { api, type ResolvedItem, type Session } from '../api'
import { MovieRequestModal } from './MovieRequestModal'
import { CatalogRequestModal } from './CatalogRequestModal'

export function RequestModal({ resolved, session, onCreated, onClose }: { resolved: ResolvedItem; session: Session; onCreated: () => void; onClose: () => void }) {
    if (['game', 'album', 'song', 'audiobook'].includes(resolved.Item.MediaType)) return <CatalogRequestModal resolved={resolved} session={session} onCreated={onCreated} onClose={onClose} />
    return ['movie', 'tv'].includes(resolved.Item.MediaType) ? <MovieRequestModal resolved={resolved} session={session} onCreated={onCreated} onClose={onClose} /> : <BasicRequestModal resolved={resolved} session={session} onCreated={onCreated} onClose={onClose} />
}

function BasicRequestModal({ resolved, session, onCreated, onClose }: { resolved: ResolvedItem; session: Session; onCreated: () => void; onClose: () => void }) {
    const [note, setNote] = useState('')
    const [any, setAny] = useState(true)
    const [platforms, setPlatforms] = useState<string[]>([])
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const item = resolved.Item
    const dialog = useRef<HTMLElement>(null)
    const [onBehalfOf, setOnBehalfOf] = useState('')
    async function create() {
        setBusy(true); setError('')
        try { await api('/requests', { method: 'POST', body: JSON.stringify({ catalogId: item.ID, onBehalfOf: onBehalfOf || undefined, note, platforms: item.MediaType === 'game' ? { any, platformKeys: any ? [] : platforms } : { any: true } }) }, session.csrfToken); onCreated() }
        catch (e) { setError(e instanceof Error ? e.message : 'Could not create the request') }
        finally { setBusy(false) }
    }
    function toggle(key: string) { setAny(false); setPlatforms(current => current.includes(key) ? current.filter(x => x !== key) : [...current, key]) }
    return <Dialog ref={dialog} labelledBy="preview-title" size="media" className="modal card" closeButton={false} onClose={onClose}>
        <button className="close" aria-label="Close Preview" onClick={onClose}>×</button><p className="eyebrow">{item.MediaType} preview</p><h2 id="preview-title">{item.Title}{item.Year ? ` (${item.Year})` : ''}</h2>
        <div className="preview">{item.ArtworkURL && <img src={item.ArtworkURL} alt={`Artwork for ${item.Title}`} className={item.ArtworkKind === 'square' ? 'art square' : 'art'} />}<div><p>Provider: {item.Provider}</p>{item.ExternalURL && <a href={item.ExternalURL} target="_blank" rel="noreferrer">Open Metadata Source</a>}</div></div>
        {item.MediaType === 'game' && <fieldset><legend>Platforms</legend><label className="check"><input type="radio" checked={any} onChange={() => { setAny(true); setPlatforms([]) }} /> Any Platform</label>{resolved.Platforms?.map(p => <label className="check" key={p.key}><input type="checkbox" checked={!any && platforms.includes(p.key)} onChange={() => toggle(p.key)} /> {p.name}</label>)}{!any && platforms.length === 0 && <p role="status">Choose at least one platform, or select Any Platform.</p>}</fieldset>}
        <RequesterPicker session={session} value={onBehalfOf} onChange={id => setOnBehalfOf(id)} disabled={busy} />
        <label className="field">Note (Optional)<textarea maxLength={2000} value={note} onChange={e => setNote(e.target.value)} /></label>
        {error && <p role="alert" className="error">{error}</p>}<div className="actions"><button className="button secondary" onClick={onClose}>Cancel</button><button className="button" disabled={busy || (item.MediaType === 'game' && !any && platforms.length === 0)} onClick={() => void create()}>{busy ? 'Submitting…' : 'Create Request'}</button></div>
    </Dialog>
}
