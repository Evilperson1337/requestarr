import { useEffect, useState, type FormEvent } from 'react'
import { api, ApiError, type LibraryDetails, type LibraryItem, type Selection, type Session } from '../api'
import { followLink } from '../navigation'
import { Modal } from './Modal'
import { hasProviderLogo, ProviderLogo } from './ProviderLogo'

const labels: Record<string, string> = { movie: 'Movie', tv: 'Series', album: 'Album', game: 'Game' }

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
        audiobook: [!!details?.synopsis, !!details?.runtimeMinutes],
    }
    const given = expected[mediaType] ?? []
    const count = given.filter(Boolean).length
    if (count === 0) return 'unknown'
    return count === given.length ? 'complete' : 'partial'
}

export function LibraryItemDialog({ item, session, onClose, onReported }: { item: LibraryItem; session: Session; onClose: () => void; onReported: () => void }) {
    const [reporting, setReporting] = useState(false)
    const [kind, setKind] = useState(item.issueKinds[0]?.kind ?? '')
    const [description, setDescription] = useState('')
    const [season, setSeason] = useState('')
    const [episode, setEpisode] = useState('')
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [done, setDone] = useState<{ joined: boolean } | null>(null)
    // The list carries no details or tracks; the single item does.
    const [tracks, setTracks] = useState(item.tracks ?? [])
    const [details, setDetails] = useState<LibraryDetails | undefined>(item.details)
    const [picked, setPicked] = useState<Set<string>>(new Set())
    useEffect(() => {
        if (item.details && (item.mediaType !== 'album' || item.tracks)) return
        const controller = new AbortController()
        api<LibraryItem>(`/library/items/${encodeURIComponent(item.id)}`, { signal: controller.signal }).then(full => { setDetails(full.details); setTracks(full.tracks ?? []) }).catch(() => undefined)
        return () => controller.abort()
    }, [item.id, item.mediaType, item.tracks, item.details])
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
        if (busy || !kind || (needsWords && !description.trim()) || !partValid) return
        setBusy(true); setError('')
        try {
            const result = await api<{ joined: boolean }>('/issues', { method: 'POST', body: JSON.stringify({ libraryItemId: item.id, kind, description: description.trim() || undefined, part: part() }) }, session.csrfToken)
            setDone({ joined: !!result?.joined }); onReported()
        } catch (e) {
            setError(e instanceof ApiError && e.status === 429 ? 'You have reported a lot of issues recently. Please try again in a while.' : e instanceof Error ? e.message : 'The report could not be sent.')
        } finally { setBusy(false) }
    }
    const coverage = metadataCoverage(details, item.mediaType)
    return <Modal labelledBy="library-item-title" onClose={onClose}>
        <div className="libItem">
            <span className={`railCover libCover ${item.mediaType === 'album' ? 'square' : item.mediaType === 'game' ? 'game' : ''}`}>
                {item.artworkUrl ? <img src={item.artworkUrl} alt={`Cover for ${item.title}`} /> : <span className="railBlank" aria-hidden="true">{labels[item.mediaType]}</span>}
            </span>
            <div className="libItemBody">
                <h2 id="library-item-title">{item.title}{item.year ? ` (${item.year})` : ''}</h2>
                <p className="libFacts">{[labels[item.mediaType], item.detail, item.source, details?.runtimeMinutes ? `${Math.floor(details.runtimeMinutes / 60) ? `${Math.floor(details.runtimeMinutes / 60)}h ` : ''}${details.runtimeMinutes % 60}m` : '', details?.contentRating].filter(Boolean).join(' · ')}</p>
                {!!details?.rating && <p className="libFacts libRating"><strong>{details.rating.toFixed(1)}/10</strong> · {item.source} rating</p>}
                {!!details?.genres?.length && <ul className="tags" aria-label="Genres">{details.genres.map((genre, index) => <li className="tag" key={`${genre}-${index}`}>{genre}</li>)}</ul>}
                <p className="libFacts">Added {new Date(item.addedAt).toLocaleDateString()}</p>
                {coverage !== 'complete' && <p className="libFacts libCoverage" data-coverage={coverage}>{coverage === 'unknown' ? `We don’t have details for this title from ${item.source} yet.` : `${item.source} has some details for this title, not all of them.`}</p>}
                {!item.link && <p className="libFacts libNoLink">{item.source} doesn’t give a link to this title.</p>}
                {item.openIssues > 0 && <p role="status">{item.openIssues === 1 ? '1 open issue' : `${item.openIssues} open issues`} reported for this item.</p>}
            </div>
        </div>
        {details?.synopsis && !reporting && !done && <section className="libSynopsis" aria-label="Synopsis"><h3>Synopsis</h3><p>{details.synopsis}</p></section>}
        {done ? <div className="libDone" role="status">
            <p><strong>{done.joined ? 'Added to the existing report.' : 'Thanks, your report was sent.'}</strong> An administrator has been told, and you will hear when it is dealt with.</p>
            <div className="draftActions"><a className="button secondary" href="/issues" onClick={event => { followLink(event); onClose() }}>See your issues</a><button className="button" type="button" onClick={onClose}>Done</button></div>
        </div> : reporting ? <form className="libReport" onSubmit={submit}>
            <fieldset className="picker">
                <legend>What is wrong?</legend>
                <div className="pickMode" role="radiogroup" aria-label="Kind of problem">{item.issueKinds.map(option => <label key={option.kind}><input type="radio" name="issue-kind" checked={kind === option.kind} onChange={() => setKind(option.kind)} /> {option.label}</label>)}</div>
            </fieldset>
            {item.mediaType === 'tv' && <div className="libPart">
                <label>Season (optional)<input inputMode="numeric" value={season} onChange={event => setSeason(event.target.value.replace(/\D/g, '').slice(0, 3))} /></label>
                <label>Episode (optional)<input inputMode="numeric" value={episode} disabled={!season} onChange={event => setEpisode(event.target.value.replace(/\D/g, '').slice(0, 5))} /></label>
            </div>}
            {item.mediaType === 'album' && tracks.length > 0 && <fieldset className="picker">
                <legend>Which tracks? (optional)</legend>
                <ul className="pickList" aria-label="Tracks">{tracks.map((track, index) => <li key={track.id}><label>
                    <input type="checkbox" checked={picked.has(track.id)} onChange={() => setPicked(current => { const next = new Set(current); if (!next.delete(track.id)) next.add(track.id); return next })} />
                    <span className="pickIndex">{track.position || index + 1}</span><span className="pickName">{track.title}</span>
                </label></li>)}</ul>
            </fieldset>}
            <label className="field">{needsWords ? 'Describe the problem' : 'Details (optional)'}<textarea maxLength={2000} required={needsWords} value={description} disabled={busy} onChange={event => setDescription(event.target.value)} /></label>
            {error && <p role="alert" className="error">{error}</p>}
            <div className="draftActions">
                <button className="button" type="submit" disabled={busy || !kind || (needsWords && !description.trim()) || !partValid}>{busy ? 'Sending…' : 'Send report'}</button>
                <button className="button secondary" type="button" disabled={busy} onClick={() => setReporting(false)}>Back</button>
            </div>
        </form> : (item.link || item.issueKinds.length > 0) && <div className="draftActions">
            {item.link && <a className="button libOpen" href={item.link} target="_blank" rel="noreferrer" aria-label={`Open in ${item.source} (opens in a new tab)`}>{hasProviderLogo(item.sourceKind) && <ProviderLogo slug={item.sourceKind} size={20} />}Open in {item.source}</a>}
            {item.issueKinds.length > 0 && <button className="button secondary" type="button" onClick={() => setReporting(true)}>Report an issue</button>}
        </div>}
    </Modal>
}
