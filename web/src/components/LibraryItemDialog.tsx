import { Fragment, useEffect, useRef, useState, type FormEvent } from 'react'
import { api, ApiError, type Issue, type LibraryCopy, type LibraryDetails, type LibraryItem, type Selection, type Session } from '../api'
import { followLink } from '../navigation'
import { IssueDialog } from './IssueDialog'
import { Dialog } from './ui/Dialog'
import { hasProviderLogo, ProviderLogo } from './ProviderLogo'

const labels: Record<string, string> = { movie: 'Movie', tv: 'Series', album: 'Album', game: 'Game', audiobook: 'Audiobook' }

// One Library item: what it is, where it lives, and the way to report a problem with it (D030).
// The details a library can give for each kind of title (ticket 06). "unknown" means
// the library gave none of them; "partial" means it gave some; "complete" means all.
// A zero rating or an empty list counts as not given, as the dialog shows it.
export function metadataCoverage(details: LibraryDetails | undefined, mediaType: string): 'unknown' | 'partial' | 'complete' {
    const expected: Record<string, boolean[]> = {
        movie: [!!details?.synopsis, !!details?.rating, !!details?.genres?.length, !!details?.contentRating, !!details?.runtimeMinutes],
        tv: [!!details?.synopsis, !!details?.rating, !!details?.genres?.length, !!details?.contentRating, !!details?.runtimeMinutes],
        game: [!!details?.synopsis, !!details?.rating, !!details?.genres?.length],
        album: [!!details?.genres?.length, !!details?.rating],
        audiobook: [!!details?.synopsis, !!details?.runtimeMinutes, !!details?.narrators?.length, !!details?.language, details?.abridged !== undefined, !!details?.chapters],
    }
    const given = expected[mediaType] ?? []
    const count = given.filter(Boolean).length
    if (count === 0) return 'unknown'
    return count === given.length ? 'complete' : 'partial'
}

export function LibraryItemDialog({ item, session, onClose, onReported }: { item: LibraryItem; session: Session; onClose: () => void; onReported: () => void }) {
    const copies: LibraryCopy[] = item.copies?.length ? item.copies : [{ id: item.id, source: item.source, sourceKind: item.sourceKind, addedAt: item.addedAt, detail: item.detail, artworkUrl: item.artworkUrl, link: item.link, openIssues: item.openIssues }]
    const [reporting, setReporting] = useState(false)
    const [reportCopy, setReportCopy] = useState<LibraryCopy | null>(null)
    const [kind, setKind] = useState('')
    const [reportStep, setReportStep] = useState(0)
    const [specificPart, setSpecificPart] = useState(false)
    const [description, setDescription] = useState('')
    const [season, setSeason] = useState('')
    const [episode, setEpisode] = useState('')
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [done, setDone] = useState<{ joined: boolean } | null>(null)
    // The list carries no details or tracks; the single item does.
    const [tracks, setTracks] = useState(item.tracks ?? [])
    const [details, setDetails] = useState<LibraryDetails | undefined>(item.details)
    const initialDetailsReady = !!item.details && (item.mediaType !== 'album' || !!item.tracks)
    const [detailsState, setDetailsState] = useState<'loading' | 'ready' | 'error'>(initialDetailsReady ? 'ready' : 'loading')
    const [detailsAttempt, setDetailsAttempt] = useState(0)
    const [picked, setPicked] = useState<Set<string>>(new Set())
    const [itemIssues, setItemIssues] = useState<Issue[] | null>(null)
    const [issueCursor, setIssueCursor] = useState<string | null>(null)
    const [issuesCopy, setIssuesCopy] = useState<LibraryCopy | null>(null)
    const [issueLoading, setIssueLoading] = useState(false)
    const [selectedIssue, setSelectedIssue] = useState<string | null>(null)
    const [sourceDetailsOpen, setSourceDetailsOpen] = useState(false)
    const [showAllTracks, setShowAllTracks] = useState(false)
    const stepHeading = useRef<HTMLHeadingElement>(null)
    useEffect(() => { if (reporting) stepHeading.current?.focus() }, [reporting, reportStep])
    async function loadIssues(copy: LibraryCopy, cursor: string | null = null) {
        if (issueLoading) return
        setIssueLoading(true); setError(''); setIssuesCopy(copy)
        if (!cursor) { setItemIssues(null); setIssueCursor(null) }
        const query = new URLSearchParams({ libraryItemId: copy.id, limit: '25' })
        if (cursor) query.set('cursor', cursor)
        try {
            const page = await api<{ items: Issue[]; nextCursor: string | null }>(`/issues?${query}`, { cache: 'no-store' })
            setItemIssues(current => cursor ? [...(current ?? []), ...page.items] : page.items)
            setIssueCursor(page.nextCursor)
        } catch (e) { setError(e instanceof Error ? e.message : 'Issues could not be loaded.') }
        finally { setIssueLoading(false) }
    }
    async function startReport(copy: LibraryCopy) {
        setReportCopy(copy); setReporting(true); setReportStep(0); setKind(''); setPicked(new Set()); setItemIssues(null); setError('')
        if (item.mediaType === 'album' && copy.id !== item.id) {
            try {
                const full = await api<LibraryItem>(`/library/items/${encodeURIComponent(copy.id)}`, { cache: 'no-store' })
                setTracks(full.tracks ?? [])
            } catch (e) { setError(e instanceof Error ? e.message : 'The selected copy could not be loaded.') }
        }
    }
    async function stopReport() {
        setReporting(false); setReportCopy(null); setError('')
        if (item.mediaType === 'album' && reportCopy?.id !== item.id) {
            try {
                const full = await api<LibraryItem>(`/library/items/${encodeURIComponent(item.id)}`, { cache: 'no-store' })
                setTracks(full.tracks ?? [])
            } catch { /* Keep the currently loaded details if the reset request fails. */ }
        }
    }
    useEffect(() => {
        if (item.details && (item.mediaType !== 'album' || item.tracks)) { setDetailsState('ready'); return }
        const controller = new AbortController()
        setDetailsState('loading')
        api<LibraryItem>(`/library/items/${encodeURIComponent(item.id)}`, { signal: controller.signal }).then(full => { setDetails(full.details); setTracks(full.tracks ?? []); setDetailsState('ready') }).catch(() => { if (!controller.signal.aborted) setDetailsState('error') })
        return () => controller.abort()
    }, [item.id, item.mediaType, item.tracks, item.details, detailsAttempt])
    const needsWords = kind === 'other'
    const part = (): Selection | undefined => {
        if (item.mediaType === 'album') return picked.size ? { tracks: tracks.filter(t => picked.has(t.id)).map((t, index) => ({ id: t.id, position: t.position || index + 1, title: t.title })) } : undefined
        if (item.mediaType !== 'tv' || !season) return undefined
        const s = Number(season), e = Number(episode)
        return episode ? { episodes: [{ season: s, episode: e }] } : { seasons: [s] }
    }
    const partValid = item.mediaType !== 'tv' || ((!season || (Number.isInteger(Number(season)) && Number(season) >= 0 && Number(season) <= 999)) && (!episode || (!!season && Number.isInteger(Number(episode)) && Number(episode) >= 1)))
    async function submit(event: FormEvent) {
        event.preventDefault()
        if (reportStep !== 2 || busy || !kind || (needsWords && !description.trim()) || !partValid || (specificPart && !season)) return
        setBusy(true); setError('')
        try {
            const result = await api<{ joined: boolean }>('/issues', { method: 'POST', body: JSON.stringify({ libraryItemId: reportCopy?.id ?? item.id, kind, description: description.trim() || undefined, part: part() }) }, session.csrfToken)
            setDone({ joined: !!result?.joined }); onReported()
        } catch (e) {
            setError(e instanceof ApiError && e.status === 429 ? 'You have reported a lot of issues recently. Please try again in a while.' : e instanceof Error ? e.message : 'The report could not be sent.')
        } finally { setBusy(false) }
    }
    const coverage = metadataCoverage(details, item.mediaType)
    const trackDiscs = [...new Set(tracks.map(track => track.disc || 1))].sort((a, b) => a - b)
    const visibleTracks = showAllTracks ? tracks : tracks.slice(0, 5)
    const runtimeText = details?.runtimeMinutes ? `${Math.floor(details.runtimeMinutes / 60) ? `${Math.floor(details.runtimeMinutes / 60)}h ` : ''}${details.runtimeMinutes % 60}m` : ''
    // The fact line: runtime and certification, then the album's tracks, or an audiobook's format, language, year and chapters.
    const audiobookFacts = item.mediaType !== 'audiobook' ? [] : [
        details?.abridged === undefined ? '' : details.abridged ? 'Abridged' : 'Unabridged',
        details?.language ? details.language.charAt(0).toUpperCase() + details.language.slice(1) : '',
        details?.releaseYear ? `Released ${details.releaseYear}` : '',
        details?.chapters ? `${details.chapters} ${details.chapters === 1 ? 'chapter' : 'chapters'}` : '',
    ].filter(Boolean)
    const facts = [runtimeText, details?.contentRating ?? '', item.mediaType === 'album' && tracks.length > 0 ? `${tracks.length} ${tracks.length === 1 ? 'track' : 'tracks'}` : '', ...audiobookFacts].filter(Boolean)
    if (selectedIssue) return <IssueDialog id={selectedIssue} session={session} onClose={() => setSelectedIssue(null)} onChanged={() => { onReported(); if (issuesCopy) void loadIssues(issuesCopy) }} />
    return <Dialog labelledBy="library-item-title" size="media" className="movieModal movieEditorialModal" overlayClassName="movieOverlay" closeButton={false} onClose={onClose}>
            <button className="close movieClose" aria-label="Close Preview" onClick={onClose}>×</button>
            <div className="movieScroll">
                <header className={`movieHero${reporting ? ' compact' : ''}`}>{item.mediaType === 'album' && item.artworkUrl && !reporting && <div className="movieBanner flat" aria-hidden="true" />}{reporting ? <div className="movieIdentity reportIdentity">{item.artworkUrl ? <img className="moviePoster" src={item.artworkUrl} alt="" /> : <div className="moviePoster moviePlaceholder" aria-hidden="true">{labels[item.mediaType]}</div>}<div className="movieHeading"><span className="movieKind">Library / {labels[item.mediaType]}</span><h2 id="library-item-title">Report an Issue<span className="sr-only">: {item.title}</span></h2><p className="movieFacts">{[item.title, labels[item.mediaType], item.year, reportCopy?.source ?? item.source].filter(Boolean).join(' · ')}</p></div></div> : <div className={`movieIdentity${['album', 'audiobook'].includes(item.mediaType) ? ' square' : ''}${item.mediaType === 'album' && item.artworkUrl ? ' overlap' : ''}`}>
                    {item.artworkUrl ? <img className="moviePoster" src={item.artworkUrl} alt={`Cover for ${item.title}`} /> : <div className="moviePoster moviePlaceholder" role="img" aria-label="Cover unavailable">{labels[item.mediaType]}</div>}
                    <div className="movieHeading"><span className="movieKind">{labels[item.mediaType]}{item.year ? ` · ${item.year}` : ''}</span><h2 id="library-item-title">{item.title}</h2>
                        {/* The year is in the eyebrow; the creator sits under the title (reference library-details-v3, audiobook-v3). */}
                        {!!details?.authors?.length && <p className="movieCredit"><span className="sr-only">{details.authors.length > 1 ? 'Authors' : 'Author'}: </span>{details.authors.join(', ')}</p>}
                        {facts.length > 0 && <div className="movieFacts">{facts.map((fact, index) => <Fragment key={`${fact}-${index}`}>{index > 0 && <span aria-hidden="true">·</span>}<span>{fact}</span></Fragment>)}</div>}
                        {!!details?.narrators?.length && <p className="movieCredit">Narrated by {details.narrators.join(', ')}</p>}
                        {!!details?.genres?.length && <ul className="tags movieGenres" aria-label="Genres">{details.genres.map((genre, index) => <li className="tag" key={`${genre}-${index}`}>{genre}</li>)}</ul>}
                        {!!details?.rating && <p className="movieRating"><strong>{details.rating.toFixed(1)}/10</strong> · {item.source} rating</p>}
                        <p className="movieCredit">Added {new Date(item.addedAt).toLocaleDateString()}</p>
                        {detailsState === 'ready' && coverage !== 'complete' && <p className="movieCredit libCoverage" data-coverage={coverage}><strong>Metadata details:</strong> {coverage === 'unknown' ? `Not supplied by ${item.source}.` : `Some details are missing from ${item.source}.`}</p>}
                        {copies.length === 1 && !copies[0].link && <p className="movieCredit libNoLink">{copies[0].source} doesn’t give a link to this title.</p>}
                        {item.openIssues > 0 && <p role="status" className="movieCredit">{item.openIssues} open {item.openIssues === 1 ? 'issue' : 'issues'} across the available copies.</p>}
                    </div>
                </div>}</header>
                <div className="movieContent">
                {!reporting && !done && <section className="movieState isAvailable" aria-label="Library Presence"><span className="movieStateIcon" aria-hidden="true">✓</span><div className="movieStateCopy"><div className="movieStateHeading"><h3 className="libPresence">In Your Library</h3></div><p>Available in {copies.map(copy => copy.source).join(' and ')}.</p></div></section>}
                {itemIssues && !done && <div><h3>Issues You Can View{issuesCopy ? ` · ${issuesCopy.source}` : ''}</h3>{itemIssues.length === 0 ? <p>No issues are visible to your account.</p> : <ul>{itemIssues.map(issue => <li key={issue.id}><button className="button secondary" type="button" onClick={() => setSelectedIssue(issue.id)}>{issue.kindLabel} · {issue.status.replace('_', ' ')}</button></li>)}</ul>}{issueCursor && issuesCopy && <button className="button secondary" type="button" disabled={issueLoading} onClick={() => void loadIssues(issuesCopy, issueCursor)}>Show More Issues</button>}</div>}
        {error && !reporting && <p role="alert" className="error">{error}</p>}
        {!reporting && !done && <section className="movieSynopsis" aria-label="Synopsis"><h3>Synopsis</h3>{detailsState === 'loading' ? <p role="status">Loading details from {item.source}…</p> : detailsState === 'error' ? <div><p role="alert">Could not load details from {item.source}.</p><button type="button" className="button quiet" onClick={() => setDetailsAttempt(attempt => attempt + 1)}>Retry Details</button></div> : details?.synopsis ? <p>{details.synopsis}</p> : <p className="libFacts">Not supplied by this library source.</p>}</section>}
        {!reporting && !done && item.mediaType === 'album' && detailsState === 'loading' && tracks.length === 0 && <p className="libFacts" role="status">Loading album tracks…</p>}
        {!reporting && !done && item.mediaType === 'album' && tracks.length > 0 && <section className="libTracks" aria-labelledby="library-track-list-title">
            <div className="libTrackHeading"><h3 id="library-track-list-title">{trackDiscs.length === 1 ? `Tracks · Disc ${trackDiscs[0]}` : 'Tracks'}</h3>{tracks.length > 5 && <small>Showing {showAllTracks ? tracks.length : 5} of {tracks.length} tracks</small>}</div>
            {trackDiscs.map(disc => <div className="libTrackDisc" key={disc}>
                {trackDiscs.length > 1 && <h4>Disc {disc}</h4>}
                <ol>{visibleTracks.filter(track => (track.disc || 1) === disc).map((track, index) => <li key={track.id}><span>{String(track.position || index + 1).padStart(2, '0')}</span>{track.title}</li>)}</ol>
            </div>)}
            {tracks.length > 5 && <button type="button" className="button quiet libTrackToggle" aria-expanded={showAllTracks} onClick={() => setShowAllTracks(value => !value)}>{showAllTracks ? 'Show Fewer Tracks' : `Show All ${tracks.length} Tracks`}</button>}
        </section>}
        {item.mediaType === 'tv' && !reporting && !done && <section className="libCoverageNote"><h3>Series Coverage</h3><p>Season and episode inventory is not supplied. Presence does not establish complete coverage.</p></section>}
        {done ? <div className="libDone" role="status">
            <p><strong>{done.joined ? 'Added to the existing report.' : 'Thanks, your report was sent.'}</strong> An administrator has been told, and you will hear when it is dealt with.</p>
            <div className="draftActions"><a className="button secondary" href="/issues" onClick={event => { followLink(event); onClose() }}>See Your Issues</a><button className="button" type="button" onClick={onClose}>Done</button></div>
        </div> : reporting ? <form className="libReport" onSubmit={submit}>
            <p className="reportSource">Affected Library Source <strong>{reportCopy?.source ?? item.source} · Selected Copy</strong></p>
            <ol className="reportSteps" aria-label="Report Progress">{['Problem', 'Affected Content', 'Details'].map((label, index) => <li key={label} aria-current={reportStep === index ? 'step' : undefined}>{index + 1} · {label}</li>)}</ol>
            <h3 ref={stepHeading} tabIndex={-1}>Step {reportStep + 1} of 3: {['Problem', 'Affected Content', 'Details'][reportStep]}</h3>
            {reportStep === 0 && <fieldset className="picker">
                <legend>What Is Wrong?</legend>
                <div className="pickMode" role="radiogroup" aria-label="Kind of Problem">{item.issueKinds.map(option => <label key={option.kind}><input type="radio" name="issue-kind" checked={kind === option.kind} onChange={() => setKind(option.kind)} /> {option.label}</label>)}</div>
            </fieldset>}
            {reportStep === 1 && <>
                {item.mediaType === 'tv' ? <fieldset className="picker"><legend>What Is Affected?</legend><div className="pickMode"><label><input type="radio" name="issue-scope" checked={!specificPart} onChange={() => { setSpecificPart(false); setSeason(''); setEpisode('') }} /> Entire Series</label><label><input type="radio" name="issue-scope" checked={specificPart} onChange={() => setSpecificPart(true)} /> One Season or Episode</label></div>{specificPart && <div className="libPart"><label>Season Number<input inputMode="numeric" value={season} onChange={event => setSeason(event.target.value.replace(/\D/g, '').slice(0, 3))} /></label><label>Episode Number (Optional)<input inputMode="numeric" value={episode} disabled={!season} onChange={event => setEpisode(event.target.value.replace(/\D/g, '').slice(0, 5))} /></label></div>}</fieldset> : item.mediaType === 'album' ? <fieldset className="picker"><legend>Which Tracks Are Affected?</legend><p>Choose tracks, or leave them unselected to report the whole album.</p><ul className="pickList" aria-label="Tracks">{tracks.map((track, index) => <li key={track.id}><label><input type="checkbox" checked={picked.has(track.id)} onChange={() => setPicked(current => { const next = new Set(current); if (!next.delete(track.id)) next.add(track.id); return next })} /><span className="pickIndex">{track.position || index + 1}</span><span className="pickName">{track.title}</span></label></li>)}</ul></fieldset> : <section><h3>What Is Affected?</h3><p>The whole {item.mediaType === 'movie' ? 'movie' : 'game'} is selected.</p></section>}
            </>}
            {reportStep === 2 && <><label className="field">{needsWords ? 'Describe the Problem (Required)' : 'Details (Optional)'}<textarea maxLength={2000} required={needsWords} value={description} disabled={busy} onChange={event => setDescription(event.target.value)} /></label><p>If this library copy already has an open issue for the same problem and affected content, your report will join it.</p></>}
            {error && <p role="alert" className="error">{error}</p>}
            <div className="draftActions reportFooter">
                {reportStep === 2 ? <button key="submit" className="button" type="submit" disabled={busy || (needsWords && !description.trim())}>{busy ? 'Sending…' : 'Send Report'}</button> : <button key="continue" className="button" type="button" disabled={!kind || (reportStep === 1 && (!partValid || (specificPart && !season)))} onClick={() => { setError(''); setReportStep(step => step + 1) }}>Continue</button>}
                <button className="button secondary" type="button" disabled={busy} onClick={() => { if (reportStep === 0) void stopReport(); else { setError(''); setReportStep(step => step - 1) } }}>Back</button>
            </div>
        </form> : !done && <section className="libCopies" aria-labelledby="library-copies-title">
            <div className="libCopiesHead"><h3 id="library-copies-title">Available In</h3><span className="libFacts">{copies.length} {copies.length === 1 ? 'copy' : 'copies'}</span></div>
            {copies.map(copy => <div className="libCopy" key={copy.id}>
                <div className="libCopyHeading"><strong>{copy.source}</strong><span className="libFacts">{labels[item.mediaType]} · {copy.openIssues > 0 ? `${copy.openIssues} open ${copy.openIssues === 1 ? 'issue' : 'issues'}` : 'No open issues'}</span>{copy.detail && <span className="libFacts">{copy.detail}</span>}</div>
                <div className="libCopyActions">
                    {item.mediaType === 'audiobook' && item.issueKinds.length === 0 && <span className="libFacts">Issue reporting is not supported for this media type.</span>}
                    {copy.openIssues > 0 && <button className="button secondary" type="button" disabled={issueLoading} onClick={() => void loadIssues(copy)}>{issueLoading && issuesCopy?.id === copy.id ? 'Loading Issues…' : `View Issues in ${copy.source}`}</button>}
                    {item.issueKinds.length > 0 && <button className="button secondary" type="button" onClick={() => void startReport(copy)}>{copies.length === 1 ? 'Report an Issue' : `Report an Issue in ${copy.source}`}</button>}
                </div>
            </div>)}
        </section>}
        {!reporting && !done && <details className="libSourceDetails" open={sourceDetailsOpen} onToggle={event => setSourceDetailsOpen(event.currentTarget.open)}>
            <summary>Source Details</summary>
            <dl>
                <div><dt>Libraries</dt><dd>{copies.map(copy => copy.source).join(', ')}</dd></div>
                <div><dt>Media Type</dt><dd>{labels[item.mediaType]}</dd></div>
                {copies.map(copy => <div key={copy.id}><dt>{copy.source} Item ID</dt><dd><code>{copy.id}</code></dd></div>)}
            </dl>
        </details>}
                </div>
            </div>
            {!reporting && !done && <footer className="movieFooter">
                <p className="movieFooterNote">Sources: {copies.map(copy => copy.source).join(', ')}</p>
                <div className="movieFooterActions">
                    {copies.map((copy, index) => copy.link
                        ? <a key={copy.id} className={`button${index === 0 ? '' : ' secondary'} libOpen`} href={copy.link} target="_blank" rel="noreferrer" aria-label={`Open in ${copy.source} (opens in a new tab)`}>{hasProviderLogo(copy.sourceKind) && <ProviderLogo slug={copy.sourceKind} size={20} />}Open in {copy.source} <span aria-hidden="true">↗</span></a>
                        : <button key={copy.id} className="button secondary libOpen" type="button" disabled title={`${copy.source} gives no link to this title`}>Open in {copy.source} <span aria-hidden="true">↗</span></button>)}
                    <button className="button secondary" type="button" onClick={onClose}>Done</button>
                </div>
            </footer>}
    </Dialog>
}
