import { Dialog } from './ui/Dialog'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { RequesterPicker, requestForLabel } from './RequesterPicker'
import { api, ApiError, type MoviePreviewState, type ResolvedItem, type Selection, type Session } from '../api'
import { followLink } from '../navigation'
import { LibraryTags } from './LibraryTags'
import { isWhole } from '../selection'
import { SeasonPicker } from './SelectionPicker'

export function MovieRequestModal({ resolved, session, onClose }: { resolved: ResolvedItem; session: Session; onCreated: () => void; onClose: () => void }) {
    const item = resolved.Item, tv = resolved.TV
    const isTV = item.MediaType === 'tv'
    const movie = isTV ? tv && { ...tv, runtime: tv.episodeRuntime, releaseDate: tv.firstAirDate, releaseStatus: tv.seriesStatus, directors: tv.creators } : resolved.Movie
    const requestLabel = isTV ? 'Request series' : 'Request movie'
    const dialog = useRef<HTMLElement>(null)
    const [posterFailed, setPosterFailed] = useState(false)
    const [backdropFailed, setBackdropFailed] = useState(false)
    const [note, setNote] = useState('')
    const [noteOpen, setNoteOpen] = useState(false)
    const [overviewExpanded, setOverviewExpanded] = useState(false)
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
    const [onBehalfOf, setOnBehalfOf] = useState('')
    const [onBehalfName, setOnBehalfName] = useState('')
    async function create() {
        if (pending.current || !canSubmit || !selectionValid) return
        const controller = new AbortController(); pending.current = controller
        setBusy(true); setError('')
        try {
            const result = await api<{ Created: boolean; Merged?: boolean; Request: { ID: string; Status: string } }>('/requests', { method: 'POST', signal: controller.signal, body: JSON.stringify({ catalogId: item.ID, onBehalfOf: onBehalfOf || undefined, note, platforms: { any: true }, selection: isWhole(selection) ? undefined : selection }) }, session.csrfToken)
            if (controller.signal.aborted) return
            if (!result?.Request?.ID) throw new Error('The request result could not be confirmed. Retry safely to check the shared Request.')
            setPreview({ availability: preview.availability, canRequest: false, canExtend: false, canSubscribe: !result.Created && !result.Merged && ['requested', 'approved'].includes(result.Request.Status), request: { id: result.Request.ID, status: result.Request.Status, subscribed: result.Created || !!result.Merged } })
            setSuccess(result.Created ? isTV ? 'Series requested' : 'Movie requested' : result.Merged ? 'Added to the existing request' : isTV ? 'This series was already requested' : 'This movie was already requested')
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
    const canCreate = !authLost && !success && preview.canRequest && !preview.request && preview.availability !== 'available' && session.capabilities.request
    const hasActions = canCreate || (!authLost && (!!preview.request || preview.canSubscribe))
    const tmdb = item.ExternalURL ? <a href={item.ExternalURL} target="_blank" rel="noreferrer" aria-label="TMDB (Opens in a New Tab)">TMDB</a> : 'TMDB'
    const seasonList = isTV ? tv?.seasonList ?? [] : []
    const canExtend = !authLost && !success && !!preview.canExtend && seasonList.length > 0 && session.capabilities.request
    const canSubmit = canCreate || canExtend
    const overview = movie?.overview || ''
    // Parse date-only values at local noon so locale formatting never shifts a day.
    const releaseDate = movie?.releaseDate && /^\d{4}-\d{2}-\d{2}$/.test(movie.releaseDate) ? new Date(`${movie.releaseDate}T12:00:00`) : null
    const today = new Date(); const todayISO = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
    const upcoming = isTV
        ? !['Ended', 'Canceled'].includes(tv?.seriesStatus || '') && (releaseDate ? movie!.releaseDate! > todayISO : ['Planned', 'In Production', 'Pilot'].includes(tv?.seriesStatus || ''))
        : movie?.releaseStatus !== 'Canceled' && (releaseDate ? movie!.releaseDate! > todayISO : movie?.releaseStatus && movie.releaseStatus !== 'Released')
    const lastAirDate = tv?.lastAirDate && /^\d{4}-\d{2}-\d{2}$/.test(tv.lastAirDate) ? new Date(`${tv.lastAirDate}T12:00:00`) : null
    return <Dialog ref={dialog} labelledBy="movie-preview-title" size="media" className="movieModal movieEditorialModal" overlayClassName="movieOverlay" closeButton={false} onClose={onClose}>
            <button className="close movieClose" aria-label="Close Preview" onClick={onClose}>×</button>
            <div className="movieScroll">
                <header className="movieHero">
                    {movie?.backdropUrl && !backdropFailed && <img className="movieBackdrop" src={movie.backdropUrl} alt="" onError={() => setBackdropFailed(true)} />}
                    <div className="movieIdentity">
                        {item.ArtworkURL && !posterFailed ? <img className="moviePoster" src={item.ArtworkURL} alt={`Poster for ${item.Title}`} onError={() => setPosterFailed(true)} /> : <div className="moviePoster moviePlaceholder" role="img" aria-label="Poster unavailable">Poster unavailable</div>}
                        <div className="movieHeading"><span className="movieKind">{isTV ? 'TV preview' : 'Movie preview'}{item.Year ? ` · ${item.Year}` : ''}</span><h2 id="movie-preview-title">{item.Title}</h2>
                            <div className="movieFacts">{movie?.runtime ? <span>{Math.floor(movie.runtime / 60) ? `${Math.floor(movie.runtime / 60)}h ` : ''}{movie.runtime % 60}m{isTV ? ' per episode' : ''}</span> : null}{releaseDate && !Number.isNaN(releaseDate.getTime()) ? <><span aria-hidden="true">·</span><span>{isTV ? 'First aired: ' : ''}<time dateTime={movie?.releaseDate}>{releaseDate.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}</time></span></> : <span>{isTV ? 'First air date unknown' : 'Release date unknown'}</span>}{isTV && tv?.seasons ? <><span aria-hidden="true">·</span><span>{tv.seasons.toLocaleString()} {tv.seasons === 1 ? 'season' : 'seasons'}</span></> : null}{isTV && tv?.episodes ? <><span aria-hidden="true">·</span><span>{tv.episodes.toLocaleString()} {tv.episodes === 1 ? 'episode' : 'episodes'}</span></> : null}{upcoming ? <span className="movieBadge">Upcoming</span> : movie?.releaseStatus && <span>{movie.releaseStatus}</span>}</div>
                            {!!movie?.genres?.length && <ul className="tags movieGenres" aria-label="Genres">{movie.genres.map((genre, index) => <li className="tag" key={`${genre}-${index}`}>{genre}</li>)}</ul>}
                            {!!movie?.directors?.length && <p className="movieCredit"><strong>{isTV ? 'Creator' : 'Director'}{movie.directors.length > 1 ? 's' : ''}:</strong> {movie.directors.join(', ')}</p>}
                            {isTV && !seasonList.length && <p className="movieCredit">Requests cover the whole series.</p>}
                            {isTV && lastAirDate && !Number.isNaN(lastAirDate.getTime()) && <p className="movieCredit"><strong>Last aired:</strong> <time dateTime={tv?.lastAirDate}>{lastAirDate.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}</time></p>}
                            <p className="movieRating">{movie?.ratingCount && movie.score !== undefined ? <>{tmdb} <strong>{movie.score.toFixed(1)}/10</strong> · {movie.ratingCount.toLocaleString()} {movie.ratingCount === 1 ? 'rating' : 'ratings'}</> : <>{tmdb} · Not yet rated</>}</p>
                        </div>
                    </div>
                </header>
                <div className="movieContent">
                    {!authLost && <section className={`movieState${preview.availability === 'available' ? ' isAvailable' : preview.request ? ' isRequested' : ''}`} aria-label="Request and Availability">
                        <span className="movieStateIcon" aria-hidden="true">{preview.availability === 'available' ? '✓' : preview.request ? '↗' : '＋'}</span>
                        <div className="movieStateCopy">
                            <div className="movieStateHeading"><h3>{preview.request ? 'Requested' : preview.availability === 'available' ? 'Available' : 'Not requested'}</h3><LibraryTags preview={preview} /></div>
                            <p>{success || (preview.request ? `This shared request is ${preview.request.status}.` : preview.availability === 'available' ? 'This title is available in your connected library.' : 'Request it so everyone knows you want it.')}</p>
                            {preview.request && <p className="movieSubscription" role="status">{preview.request.subscribed ? 'Notifications On' : 'You are not subscribed to this Request.'}</p>}
                            {!session.capabilities.request && !preview.request && <p>Your viewer role cannot create Requests. Ask an administrator to make you a requester.</p>}
                            {success && <span ref={successMessage} tabIndex={-1} className="sr-only" role="status">{success}</span>}
                        </div>
                    </section>}
                    {overview && <section className="movieSynopsis" aria-label="Synopsis"><h3>Synopsis</h3><p id="movie-synopsis-text" className={overviewExpanded ? 'expanded' : ''}>{overview}</p>{overview.length > 160 && <button className="movieSynopsisToggle" aria-controls="movie-synopsis-text" aria-expanded={overviewExpanded} onClick={() => setOverviewExpanded(value => !value)}>{overviewExpanded ? 'Read less' : 'Read more'}</button>}</section>}
                    {!!movie?.cast?.length && <section aria-label="Lead Cast"><h3>Lead Cast</h3><ul className="movieCast">{movie.cast.slice(0, 5).map((person, index) => <li key={`${person.name}-${index}`}><CastPhoto name={person.name} url={person.profileUrl} /><div><strong>{person.name}</strong>{person.character && <span>{person.character}</span>}</div></li>)}</ul></section>}
                    {movie?.detailsUnavailable && <p role="status">Some details unavailable.</p>}
                    {canSubmit && seasonList.length > 0 && <SeasonPicker items={seasonList} existing={preview.request?.selection} noun="series" onChange={(next, valid) => { setSelection(next); setSelectionValid(valid) }} />}
                    {error && <p role="alert" className="error">{error}</p>}
                </div>
            </div>
            {hasActions && <footer className="movieFooter" aria-busy={busy}>
                {canSubmit && <RequesterPicker session={session} value={onBehalfOf} onChange={(id, name) => { setOnBehalfOf(id); setOnBehalfName(name) }} disabled={busy} />}
                <p className="movieFooterNote">Requests are shared with other users.</p>
                <div className="movieFooterActions">
                    {canCreate && <section className="movieNote" aria-label="Request Note"><button className="button secondary" aria-expanded={noteOpen} aria-controls="movie-note" onClick={() => setNoteOpen(!noteOpen)}>{noteOpen ? 'Hide Note' : 'Add a Note'}</button>{noteOpen && <label className="field" id="movie-note">Note (optional)<textarea maxLength={2000} value={note} disabled={busy} onChange={event => setNote(event.target.value)} /></label>}</section>}
                    {!authLost && preview.request && <a className="button secondary" href={`/requests?requestId=${encodeURIComponent(preview.request.id)}`} onClick={followLink}>View Request</a>}
                    {!authLost && preview.canSubscribe && <button className="button" disabled={busy} onClick={() => void subscribe()}>{busy ? 'Saving…' : 'Notify Me'}</button>}
                    {canSubmit && <button className="button" disabled={busy || !selectionValid} onClick={() => void create()}>{busy ? 'Submitting…' : canExtend ? 'Add to Request' : onBehalfName ? requestForLabel(onBehalfName) : requestLabel}</button>}
                    {busy && <span className="sr-only" role="status">Saving your request…</span>}
                </div>
            </footer>}
    </Dialog>
}

function CastPhoto({ name, url }: { name: string; url?: string }) {
    const [failed, setFailed] = useState(false)
    if (url && !failed) return <img className="castPhoto" src={url} alt="" loading="lazy" onError={() => setFailed(true)} />
    const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => [...word][0]).join('').toUpperCase()
    return <span className="castPhoto castInitials" aria-hidden="true">{initials}</span>
}
