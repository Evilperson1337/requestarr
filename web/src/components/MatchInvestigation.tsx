import { Fragment, useEffect, useId, useState } from 'react'
import { api, ApiError, type MatchArtwork, type MatchEvidence } from '../api'
import { mediaName } from './mediaName'
import { EmptyState, Skeleton } from './states/StateViews'
import { Button } from './ui/Button'
import { Notice } from './ui/Notice'

const statusText: Record<MatchEvidence['comparisons'][number]['status'], string> = {
    match: 'Matches',
    conflict: 'Conflict',
    missing_catalog: 'Missing from catalog',
    missing_library: 'Missing from library',
}

// The field names a reader knows, in place of the stored keys (externalId:tmdb and the like).
const fieldNames: Record<string, string> = { title: 'Title', year: 'Release year', platform: 'Platform', 'externalId:tmdb': 'TMDB ID', 'externalId:musicbrainz': 'MusicBrainz ID', 'externalId:igdb': 'IGDB ID', 'externalId:asin': 'Audible ASIN' }
const fieldName = (field: string) => fieldNames[field] ?? field.replace(/^externalId:/, '').toUpperCase() + ' ID'
// Names of the providers as people know them (the stored key is lower case).
const providerNames: Record<string, string> = { tmdb: 'TMDB', igdb: 'IGDB', musicbrainz: 'MusicBrainz', audible: 'Audible' }
const providerName = (key: string) => providerNames[key] ?? key
const dateOf = (iso: string) => new Date(iso).toLocaleDateString()

// A record's disclosure: the stored fields, and nothing fetched to fill a gap (a missing value reads "Not Stored").
function Details({ label, rows }: { label: string; rows: [string, string][] }) {
    const [open, setOpen] = useState(false)
    const id = useId()
    return <div className="recordDisclosure">
        <button type="button" className="button secondary" aria-expanded={open} aria-controls={id} onClick={() => setOpen(value => !value)}>{label} <span aria-hidden="true">{open ? '↑' : '↓'}</span></button>
        <dl id={id} className="recordDetails" hidden={!open}>{rows.map(([term, value]) => <Fragment key={term}><dt>{term}</dt><dd>{value}</dd></Fragment>)}</dl>
    </div>
}

// The library's own identifier for the title, with a button that copies it to the clipboard.
function ItemId({ id }: { id: string }) {
    const [message, setMessage] = useState('')
    async function copy() {
        try { await navigator.clipboard.writeText(id); setMessage('Copied.') } catch { setMessage('Could not copy. Select the ID instead.') }
    }
    return <p className="itemId">Item ID: <code>{id}</code> <button type="button" className="button quiet" onClick={() => void copy()}>Copy ID</button> <span role="status">{message}</span></p>
}

// The colour of a comparison's status, and the words that say it too (colour is never the only cue).
const statusClass: Record<MatchEvidence['comparisons'][number]['status'], string> = { match: 'matchStatusMatch', conflict: 'matchStatusConflict', missing_catalog: 'matchStatusMissing', missing_library: 'matchStatusMissing' }
const capitalise = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)

// Cover art keeps its stored ratio: 2:3 for posters, 1:1 for squares. Nothing is stretched or invented.
function Artwork({ art, title }: { art: MatchArtwork; title: string }) {
    // Without stored artwork there is no block to show (reference matches-v4): the words of the comparison carry the item.
    if (!art) return null
    return <img className={`matchArt ${art.kind === 'square' ? 'square' : 'poster'}`} src={art.url} alt={`Artwork for ${title}`} />
}

// The review of one suggested match (ticket 13, matches-v4), shown beside the queue. Confirm needs a
// conflict acknowledgement when the stable identifiers disagree. Review Later moves on and changes nothing.
export function MatchInvestigation({ suggestionId, title, csrfToken, onRequestError, onReviewed, onReviewLater }: {
    suggestionId: string; title: string; csrfToken: string; onRequestError?: (error: unknown) => void
    onReviewed: (message: string) => void; onReviewLater: () => void
}) {
    const [evidence, setEvidence] = useState<MatchEvidence | null>(null)
    const [error, setError] = useState<unknown>(null)
    const [differencesOnly, setDifferencesOnly] = useState(false)
    const [acknowledged, setAcknowledged] = useState(false)
    const [busy, setBusy] = useState(false)
    const [reviewError, setReviewError] = useState('')
    const headingId = useId()
    const ackId = useId()
    const synopsisId = useId()
    const identityId = useId()

    useEffect(() => {
        const controller = new AbortController()
        api<MatchEvidence>(`/admin/match-suggestions/${suggestionId}`, { cache: 'no-store', signal: controller.signal })
            .then(setEvidence)
            .catch(e => { if (!controller.signal.aborted) { setError(e); onRequestError?.(e) } })
        return () => controller.abort()
    }, [suggestionId, onRequestError])

    async function review(decision: 'accept' | 'dismiss') {
        setBusy(true); setReviewError('')
        try {
            await api<void>(`/admin/match-suggestions/${suggestionId}/${decision}`, { method: 'POST', body: JSON.stringify(decision === 'accept' ? { acknowledgeConflict: acknowledged, conflictFingerprint: acknowledged ? evidence?.conflictFingerprint ?? undefined : undefined } : {}) }, csrfToken)
            onReviewed(decision === 'accept' ? `Accepted the library match for ${title}. Availability has been reconciled.` : `Dismissed the library match for ${title}. Availability is unchanged.`)
        } catch (e) {
            onRequestError?.(e)
            setReviewError(e instanceof Error ? e.message : 'Could not review this match')
        } finally { setBusy(false) }
    }

    if (error) {
        const gone = error instanceof ApiError && error.status === 404
        return <section className="matchPane" aria-labelledby={headingId}>
            <h2 id={headingId}>{gone ? 'This match is no longer current' : 'The match could not be loaded'}</h2>
            <EmptyState title={gone ? 'Refresh the list to see the current matches.' : 'Try again in a moment.'} />
            <div className="matchFooter"><Button variant="quiet" onClick={onReviewLater}>Review Later</Button></div>
        </section>
    }
    if (!evidence) return <section className="matchPane" aria-labelledby={headingId}>
        <h2 id={headingId}>Review Match</h2>
        <Skeleton label="Loading the match evidence" />
    </section>

    const shown = evidence.comparisons.filter(c => !differencesOnly || c.status !== 'match')
    const conflict = evidence.strongIdConflict
    const canConfirm = !busy && (!conflict || acknowledged)
    return <section className="matchPane" aria-labelledby={headingId}>
        <h2 id={headingId}>Review Match: {evidence.catalog.title}</h2>
        <p className="fieldHelp">Compare the independent records before confirming availability.</p>
        {evidence.suggestion.confidence === 'title_only'
            ? <Notice tone="warning" title="Title-Only Suggestion"><p>This suggestion is not verified availability evidence.</p></Notice>
            : <p className="fieldHelp">{evidence.suggestion.reason}</p>}
        {conflict && <Notice tone="error" role="alert" title="The Stable Identifiers Disagree">
            <p>Confirming would link two different titles unless you have checked that they are the same.</p>
            <label className="check" htmlFor={ackId}><input id={ackId} type="checkbox" checked={acknowledged} onChange={event => setAcknowledged(event.target.checked)} /> I have checked the identifiers and this is the same title</label>
        </Notice>}
        <div className="matchColumns">
            <section className="matchCard matchRecord" aria-label="Catalog Record">
                <h3 className="matchEyebrow">Catalog Record</h3>
                <p className="fieldHelp">{providerName(evidence.catalog.provider)}{evidence.catalog.mediaType ? ` · ${mediaName(evidence.catalog.mediaType)}` : ''}</p>
                <Artwork art={evidence.catalog.artwork} title={evidence.catalog.title} />
                <p className="matchTitle">{evidence.catalog.title}</p>
                <p className={evidence.catalog.year ? undefined : 'matchStatusMissing'}>{evidence.catalog.year || 'Year unknown'}</p>
                <div className="recordActions">
                    {evidence.catalog.externalUrl
                        ? <a className="button secondary" href={evidence.catalog.externalUrl} target="_blank" rel="noreferrer">Open on {providerName(evidence.catalog.provider)}<span className="sr-only"> (opens in a new tab)</span> <span aria-hidden="true">↗</span></a>
                        : <button type="button" className="button secondary" disabled title="No safe provider link is stored">Open on {providerName(evidence.catalog.provider)}</button>}
                    <Details label="Full Details" rows={[['Provider', providerName(evidence.catalog.provider)], ['Provider ID', evidence.catalog.providerId || 'Not Stored'], ['Media Type', evidence.catalog.mediaType || 'Not Stored'], ['Release year', evidence.catalog.year ? String(evidence.catalog.year) : 'Not Stored']]} />
                </div>
                {!evidence.catalog.externalUrl && <p className="fieldHelp">No safe provider link is stored.</p>}
            </section>
            <section className="matchCard matchRecord" aria-label="Library Record">
                <h3 className="matchEyebrow">Library Record</h3>
                <p className="fieldHelp">{evidence.library.sourceName}{evidence.library.platformKey ? ` · ${evidence.library.platformKey}` : ''}</p>
                <Artwork art={evidence.library.artwork} title={evidence.library.title} />
                <p className="matchTitle">{evidence.library.title}</p>
                <p className={evidence.library.year ? undefined : 'matchStatusMissing'}>{evidence.library.year || 'Year unknown'}</p>
                <div className="recordActions">
                    {evidence.library.externalUrl
                        ? <a className="button secondary" href={evidence.library.externalUrl} target="_blank" rel="noreferrer">Open in {evidence.library.sourceName}<span className="sr-only"> (opens in a new tab)</span> <span aria-hidden="true">↗</span></a>
                        : <button type="button" className="button secondary" disabled title={`${evidence.library.sourceName} gives no link to this title`}>Open in {evidence.library.sourceName}</button>}
                    <Details label="Source Details" rows={[['Source', evidence.library.sourceName], ['Kind', evidence.library.sourceKind || 'Not Stored'], ['Platform', evidence.library.platformKey || 'Not Stored'], ...Object.entries(evidence.library.externalIds).map(([k, v]): [string, string] => [fieldName(`externalId:${k}`), v]), ['First seen', dateOf(evidence.library.provenance.firstSeenAt)], ['Last seen', dateOf(evidence.library.provenance.lastSeenAt)]]} />
                </div>
                {!evidence.library.externalUrl && <p className="fieldHelp">{evidence.library.sourceName} doesn’t give a link to this title.</p>}
                <ItemId id={evidence.library.sourceItemId} />
            </section>
        </div>
        <section className="matchCard" aria-labelledby={identityId}>
            <div className="matchCardHead">
                <h3 id={identityId}>Identity Comparison</h3>
                <label className="check"><input type="checkbox" checked={differencesOnly} onChange={event => setDifferencesOnly(event.target.checked)} /> Show Differences Only</label>
            </div>
            <div className="table-wrap" role="region" aria-label="Field Comparison" tabIndex={0}><table>
                <caption className="sr-only">{shown.length} of {evidence.comparisons.length} fields shown</caption>
                <thead><tr><th scope="col">Field</th><th scope="col">Catalog</th><th scope="col">Library</th><th scope="col">Comparison</th></tr></thead>
                <tbody>{shown.map(c => <tr key={c.field}>
                    <th scope="row">{fieldName(c.field)}</th>
                    <td>{c.catalogValue || 'Not Stored'}</td>
                    <td>{c.libraryValue || 'Not Stored'}</td>
                    <td><span className={`matchStatus ${statusClass[c.status]}`}>{statusText[c.status]}</span></td>
                </tr>)}</tbody>
            </table></div>
            <p className="fieldHelp">Matching fields are evidence, not proof of identity.</p>
        </section>
        <section aria-labelledby={synopsisId} className="matchCard matchSynopsis">
            <h3 id={synopsisId}>Synopsis Comparison</h3>
            <div className="matchColumns">
                <div><h4>Catalog</h4><p className={evidence.catalog.synopsis ? undefined : 'fieldHelp'}>{evidence.catalog.synopsis || 'Not Stored'}</p></div>
                <div><h4>Library</h4><p className={evidence.library.synopsis ? undefined : 'fieldHelp'}>{evidence.library.synopsis || 'Not Stored'}</p></div>
            </div>
        </section>
        <section className="matchCard" aria-label="Requests for This Title">
            <h3>Requests for This Title</h3>
            {evidence.affectedRequests.length === 0 ? <p className="fieldHelp">No request is made for this catalog item.</p> : <ul className="matchRequests">{evidence.affectedRequests.map(r => <li key={r.id}>{capitalise(r.status)}, made {new Date(r.requestedAt).toLocaleDateString()}</li>)}</ul>}
        </section>
        {reviewError && <p role="alert" className="error">{reviewError}</p>}
        <div className="matchFooter">
            <Button variant="quiet" onClick={onReviewLater} disabled={busy}>Review Later</Button>
            <Button variant="secondary" className="matchReject" onClick={() => void review('dismiss')} disabled={busy}>Not a Match</Button>
            <Button onClick={() => void review('accept')} disabled={!canConfirm}>Confirm Match</Button>
        </div>
    </section>
}
