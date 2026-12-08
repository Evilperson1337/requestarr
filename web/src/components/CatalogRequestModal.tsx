import { Dialog } from './ui/Dialog'
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { RequesterPicker, requestForLabel } from './RequesterPicker'
import { api, ApiError, type MoviePreviewState, type Selection, type ResolvedItem, type Session } from '../api'
import { followLink } from '../navigation'
import { LibraryTags } from './LibraryTags'
import { isWhole } from '../selection'
import { TrackPicker } from './SelectionPicker'

// What the confirmation screen shows for one catalog item, whatever its media
// type. Each media type fills it from its own provider details.
type Facts = {
    eyebrow: string; noun: string; source: string; tagLabel: string
    backdropUrl?: string; badges: string[]; upcoming: boolean
    lines: ReactNode[]; rating: ReactNode
    overview: string; credit?: { label: string; names: string[] }
    alsoOn?: { label: string; names: string[] }
    needsPlatforms: boolean
}

const longDate = (iso?: string) => {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null
    // Parse date-only values at local noon so locale formatting never shifts a day.
    const date = new Date(`${iso}T12:00:00`)
    return Number.isNaN(date.getTime()) ? null : <time dateTime={iso}>{date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}</time>
}
const todayISO = () => new Date().toLocaleDateString('en-CA')

function describe(resolved: ResolvedItem): Facts {
    const item = resolved.Item
    if (item.MediaType === 'game') {
        const game = resolved.Game
        const date = longDate(game?.releaseDate)
        return {
            eyebrow: 'Game preview', noun: 'game', source: 'IGDB', tagLabel: 'Genres', backdropUrl: game?.backdropUrl, badges: game?.genres ?? [],
            upcoming: !!game?.releaseDate && game.releaseDate > todayISO(),
            lines: [date ? <><strong>Release date:</strong> {date}</> : 'Release date unknown'],
            rating: game?.ratingCount && game.score !== undefined ? <><strong>{Math.round(game.score)}/100</strong> · {game.ratingCount.toLocaleString()} {game.ratingCount === 1 ? 'rating' : 'ratings'}</> : '· Not yet rated',
            overview: game?.overview ?? '', credit: game?.developers?.length ? { label: game.developers.length > 1 ? 'Developers' : 'Developer', names: game.developers } : undefined,
            needsPlatforms: true,
        }
    }
    if (item.MediaType === 'audiobook') return describeAudiobook(item)
    const music = resolved.Music
    const isSong = item.MediaType === 'song'
    const date = longDate(music?.releaseDate)
    const length = music?.lengthSeconds ? `${Math.floor(music.lengthSeconds / 60)}:${String(music.lengthSeconds % 60).padStart(2, '0')}` : ''
    return {
        eyebrow: isSong ? 'Song preview' : 'Album preview', noun: isSong ? 'song' : 'album', source: 'MusicBrainz', tagLabel: 'Type and genres',
        badges: [music?.primaryType, ...(music?.secondaryTypes ?? []), ...(music?.genres ?? [])].filter((x): x is string => !!x),
        upcoming: !!music?.releaseDate && music.releaseDate > todayISO(),
        lines: [date ? <><strong>Release date:</strong> {date}</> : item.Year ? <><strong>Released:</strong> {item.Year}</> : 'Release date unknown', ...(length ? [<><strong>Length:</strong> {length}</>] : [])],
        rating: music?.ratingCount && music.score !== undefined ? <><strong>{music.score.toFixed(1)}/5</strong> · {music.ratingCount.toLocaleString()} {music.ratingCount === 1 ? 'rating' : 'ratings'}</> : '· Not yet rated',
        overview: '', credit: music?.artists?.length ? { label: music.artists.length > 1 ? 'Artists' : 'Artist', names: music.artists } : undefined,
        alsoOn: music?.appearsOn?.length ? { label: 'Appears on', names: music.appearsOn } : undefined,
        needsPlatforms: false,
    }
}

const strings = (value: unknown): string[] => Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string' && x !== '') : []

// An audiobook the library already holds is previewed from the library's record; otherwise it
// comes from Audnexus or Audible. Every field is optional, and a title whose providers were
// unreachable carries only its ASIN (D031).
function describeAudiobook(item: ResolvedItem['Item']): Facts {
    const meta = item.Metadata ?? {}
    const unresolved = meta.unresolved === true
    const narrators = strings(meta.narrators)
    const minutes = typeof meta.runtimeMinutes === 'number' ? meta.runtimeMinutes : 0
    const chapters = typeof meta.chapters === 'number' ? meta.chapters : 0
    const genres = strings(meta.genres)
    const region = typeof meta.region === 'string' ? meta.region.toUpperCase() : ''
    const series = typeof meta.series === 'string' ? `${meta.series}${typeof meta.seriesPosition === 'string' && meta.seriesPosition ? ` #${meta.seriesPosition}` : ''}` : ''
    const subtitle = typeof meta.subtitle === 'string' ? meta.subtitle : ''
    const authors = strings(meta.authors)
    return {
        eyebrow: 'Audiobook preview', noun: 'audiobook', source: 'Audible', tagLabel: 'Edition', backdropUrl: undefined, needsPlatforms: false, upcoming: false,
        badges: [meta.abridged === true ? 'Abridged' : meta.abridged === false ? 'Unabridged' : '', series, ...genres, region ? `Audible ${region}` : ''].filter(Boolean),
        lines: unresolved ? [<>Details will fill in once Audible answers. The request is by ASIN <strong>{item.ProviderID}</strong>.</>]
            : [...(subtitle ? [subtitle] : []), ...(narrators.length ? [<><strong>Narrated by:</strong> {narrators.join(', ')}</>] : []),
                ...(minutes ? [<><strong>Length:</strong> {Math.floor(minutes / 60)} h {minutes % 60} min</>] : []),
                ...(chapters ? [<><strong>Chapters:</strong> {chapters}</>] : [])],
        rating: '', overview: typeof meta.synopsis === 'string' ? meta.synopsis : '', credit: authors.length ? { label: authors.length > 1 ? 'Authors' : 'Author', names: authors } : undefined,
    }
}

// The submit button names what it requests (reference album-v6, song-v4, audiobook-v3): "Request album".
const catalogNoun: Record<string, string> = { album: 'album', song: 'song', audiobook: 'audiobook', game: 'game' }

export function CatalogRequestModal({ resolved, session, onClose }: { resolved: ResolvedItem; session: Session; onCreated: () => void; onClose: () => void }) {
    const item = resolved.Item
    const facts = describe(resolved)
    const dialog = useRef<HTMLElement>(null)
    const [posterFailed, setPosterFailed] = useState(false)
    const [backdropFailed, setBackdropFailed] = useState(false)
    const [note, setNote] = useState('')
    const [noteOpen, setNoteOpen] = useState(false)
    const [any, setAny] = useState(true)
    const [platforms, setPlatforms] = useState<string[]>([])
    const [preview, setPreview] = useState<MoviePreviewState>(resolved.Preview || { availability: 'unknown', canRequest: session.capabilities.request, canSubscribe: false })
    const [success, setSuccess] = useState('')
    const [authLost, setAuthLost] = useState(false)
    const pending = useRef<AbortController | null>(null)
    const successMessage = useRef<HTMLParagraphElement>(null)
    const [busy, setBusy] = useState(false)
    const [selection, setSelection] = useState<Selection>({})
    const [selectionValid, setSelectionValid] = useState(true)
    const [error, setError] = useState('')
    useEffect(() => {
        const resize = () => {
            if (!dialog.current) return
            if (window.matchMedia('(max-width: 600px)').matches) dialog.current.style.height = `${window.visualViewport?.height || window.innerHeight}px`
            else dialog.current.style.removeProperty('height')
        }
        resize(); window.visualViewport?.addEventListener('resize', resize); window.addEventListener('resize', resize)
        dialog.current?.focus()
        return () => { pending.current?.abort(); window.visualViewport?.removeEventListener('resize', resize); window.removeEventListener('resize', resize); }
    }, [])
    useEffect(() => { if (success) successMessage.current?.focus() }, [success])
    function toggle(key: string) { setAny(false); setPlatforms(current => current.includes(key) ? current.filter(x => x !== key) : [...current, key]) }
    const platformsValid = !facts.needsPlatforms || any || platforms.length > 0
    const canCreate = !authLost && !success && preview.canRequest && !preview.request && preview.availability !== 'available' && session.capabilities.request
    const tracks = item.MediaType === 'album' ? resolved.Music?.tracks ?? [] : []
    const canExtend = !authLost && !success && !!preview.canExtend && tracks.length > 0 && session.capabilities.request
    const canSubmit = canCreate || canExtend
    const [onBehalfOf, setOnBehalfOf] = useState('')
    const [onBehalfName, setOnBehalfName] = useState('')
    async function create() {
        if (pending.current || !canSubmit || !platformsValid || !selectionValid) return
        const controller = new AbortController(); pending.current = controller
        setBusy(true); setError('')
        try {
            const result = await api<{ Created: boolean; Merged?: boolean; Request: { ID: string; Status: string } }>('/requests', { method: 'POST', signal: controller.signal, body: JSON.stringify({ catalogId: item.ID, onBehalfOf: onBehalfOf || undefined, note, platforms: facts.needsPlatforms ? { any, platformKeys: any ? [] : platforms } : { any: true }, selection: isWhole(selection) ? undefined : selection }) }, session.csrfToken)
            if (controller.signal.aborted) return
            if (!result?.Request?.ID) throw new Error('The request result could not be confirmed. Retry safely to check the shared Request.')
            setPreview({ availability: preview.availability, canRequest: false, canExtend: false, canSubscribe: !result.Created && !result.Merged && ['requested', 'approved'].includes(result.Request.Status), request: { id: result.Request.ID, status: result.Request.Status, subscribed: result.Created || !!result.Merged } })
            setSuccess(result.Created ? `${facts.noun[0].toUpperCase()}${facts.noun.slice(1)} requested` : result.Merged ? 'Added to the existing request' : `This ${facts.noun} was already requested`)
            try { setPreview(await api<MoviePreviewState>(`/catalog/${encodeURIComponent(item.ID)}/preview`, { signal: controller.signal, cache: 'no-store' })) }
            catch (e) { if (!controller.signal.aborted) actionError(e, 'The Request was saved, but its latest state could not be refreshed. Close and preview it again to refresh.') }
        } catch (e) { if (!controller.signal.aborted) actionError(e, 'Could not create the request') }
        finally { if (!controller.signal.aborted) { pending.current = null; setBusy(false) } }
    }
    function actionError(e: unknown, fallback: string) {
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
            setAuthLost(true); setSuccess(''); setNote(''); setPreview({ availability: 'unknown', canRequest: false, canSubscribe: false })
        }
        setError(e instanceof Error ? e.message : fallback)
    }
    async function subscribe() {
        if (pending.current || !preview.request || !preview.canSubscribe || authLost) return
        const controller = new AbortController(); pending.current = controller; setBusy(true); setError('')
        try {
            await api(`/requests/${encodeURIComponent(preview.request.id)}/subscription`, { method: 'PUT', signal: controller.signal }, session.csrfToken)
            if (!controller.signal.aborted) setPreview(current => ({ ...current, canSubscribe: false, request: current.request && { ...current.request, subscribed: true } }))
        } catch (e) { if (!controller.signal.aborted) actionError(e, 'Could not enable notifications') }
        finally { if (!controller.signal.aborted) { pending.current = null; setBusy(false) } }
    }
    const overview = facts.overview
    // Album and single art is square: it keeps its own shape, and with no backdrop it hangs over a flat band.
    const square = item.ArtworkKind === 'square'
    const banner = facts.backdropUrl && !backdropFailed ? facts.backdropUrl : ''
    // With no backdrop (albums), the banner is a flat band so the cover still hangs over an edge.
    const flatBanner = !banner && !!item.ArtworkURL && !posterFailed
    const hasActions = canSubmit || (!authLost && (!!preview.request || preview.canSubscribe))
    const source = item.ExternalURL ? <a href={item.ExternalURL} target="_blank" rel="noreferrer" aria-label={`${facts.source} (opens in a new tab)`}>{facts.source}</a> : facts.source
    return <Dialog ref={dialog} labelledBy="catalog-preview-title" size="media" className="movieModal" overlayClassName="movieOverlay" closeButton={false} onClose={onClose}>
            <button className="close movieClose" aria-label="Close Preview" onClick={onClose}>×</button>
            <div className="movieScroll">
                {banner && <div className="movieBanner"><img className="bannerImg" src={banner} alt="" onError={() => setBackdropFailed(true)} /></div>}
                {flatBanner && <div className="movieBanner flat" aria-hidden="true" />}
                <div className={`movieIdentity${banner || flatBanner ? ' overlap' : ''}${square ? ' square' : ''}`}>
                    {item.ArtworkURL && !posterFailed ? <img className="moviePoster" src={item.ArtworkURL} alt={`${item.MediaType === 'game' ? 'Cover' : 'Cover art'} for ${item.Title}`} onError={() => setPosterFailed(true)} /> : <div className="moviePoster moviePlaceholder" role="img" aria-label="Cover Unavailable">Cover unavailable</div>}
                    <div className="movieHeading"><span className="movieKind">{facts.eyebrow}</span><h2 id="catalog-preview-title">{item.Title}{item.Year ? ` (${item.Year})` : ''}</h2>
                        {facts.credit && <p className="movieCredit"><span className="sr-only">{facts.credit.label}: </span>{facts.credit.names.join(', ')}</p>}
                        <div className="movieFacts">{facts.upcoming && <span className="movieBadge">Upcoming</span>}</div>
                        {facts.badges.length > 0 && <ul className="tags" aria-label={facts.tagLabel}>{facts.badges.map((badge, index) => <li className="tag" key={`${badge}-${index}`}>{badge}</li>)}</ul>}
                        {facts.lines.map((line, index) => <p key={index}>{line}</p>)}
                        <p className="movieRating">{source} {facts.rating}</p>
                        {!authLost && <LibraryTags preview={preview} />}
                    </div>
                </div>
                {overview && <section aria-label="Synopsis"><h3>Synopsis</h3><p>{overview}</p></section>}
                {facts.alsoOn && <p><strong>{facts.alsoOn.label}:</strong> {facts.alsoOn.names.join(', ')}</p>}
                {canSubmit && tracks.length > 0 && <TrackPicker items={tracks} existing={preview.request?.selection} noun="album" onChange={(next, valid) => { setSelection(next); setSelectionValid(valid) }} />}
                {canCreate && facts.needsPlatforms && <fieldset className="platformPicker"><legend>Platforms</legend>
                    <label className="check"><input type="radio" checked={any} onChange={() => { setAny(true); setPlatforms([]) }} /> Any Platform</label>
                    {resolved.Platforms?.map(p => <label className="check" key={p.key}><input type="checkbox" checked={!any && platforms.includes(p.key)} onChange={() => toggle(p.key)} /> {p.name}</label>)}
                    {!platformsValid && <p role="status">Choose at least one platform, or select Any Platform.</p>}
                </fieldset>}
                {!authLost && <section className="movieState" aria-label="Request and Availability">
                    {success && <p ref={successMessage} tabIndex={-1} role="status"><strong>{success}</strong></p>}
                    {preview.request && <><p>Shared Request: {preview.request.status}</p><p role="status">{preview.request.subscribed ? 'Notifications On' : 'You are not subscribed to this Request.'}</p></>}
                    {!session.capabilities.request && !preview.request && <p>Your viewer role cannot create Requests. Ask an administrator to make you a requester.</p>}
                </section>}
                {error && <p role="alert" className="error">{error}</p>}
            </div>
            {hasActions && <footer className="movieFooter" aria-busy={busy}>
                <p className="movieFooterNote">Requests are shared with other users.</p>
                {canSubmit && <RequesterPicker session={session} value={onBehalfOf} onChange={(id, name) => { setOnBehalfOf(id); setOnBehalfName(name) }} disabled={busy} />}
                <div className="movieFooterActions">
                    {canCreate && <section className="movieNote" aria-label="Request Note"><button className="button secondary" aria-expanded={noteOpen} aria-controls="catalog-note" onClick={() => setNoteOpen(!noteOpen)}>{noteOpen ? 'Hide Note' : 'Add a Note'}</button>{noteOpen && <label className="field" id="catalog-note">Note (optional)<textarea maxLength={2000} value={note} disabled={busy} onChange={event => setNote(event.target.value)} /></label>}</section>}
                    {!authLost && preview.request && <a className="button secondary" href={`/requests?requestId=${encodeURIComponent(preview.request.id)}`} onClick={followLink}>View Request</a>}
                    {!authLost && preview.canSubscribe && <button className="button" disabled={busy} onClick={() => void subscribe()}>{busy ? 'Saving…' : 'Notify Me'}</button>}
                    {canSubmit && <button className="button" disabled={busy || !platformsValid || !selectionValid} onClick={() => void create()}>{busy ? 'Submitting…' : canExtend ? 'Add to request' : onBehalfName ? requestForLabel(onBehalfName) : `Request ${catalogNoun[item.MediaType] ?? 'item'}`}</button>}
                    {busy && <span className="sr-only" role="status">Saving your request…</span>}
                </div>
            </footer>}
    </Dialog>
}
