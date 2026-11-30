import { useEffect, useId, useState } from 'react'
import { api, ApiError, type MatchArtwork, type MatchEvidence } from '../api'
import { EmptyState, Skeleton } from './states/StateViews'
import { Button } from './ui/Button'
import { Dialog } from './ui/Dialog'
import { Notice } from './ui/Notice'

const statusText: Record<MatchEvidence['comparisons'][number]['status'], string> = {
    match: 'Matches',
    conflict: 'Conflict',
    missing_catalog: 'Missing from catalog',
    missing_library: 'Missing from library',
}

// Cover art keeps its stored ratio: 2:3 for posters, 1:1 for squares. Nothing is stretched or invented.
function Artwork({ art, title }: { art: MatchArtwork; title: string }) {
    if (!art) return <div className="matchArt matchArtEmpty" role="img" aria-label={`No artwork stored for ${title}`}>No artwork stored</div>
    return <img className={`matchArt ${art.kind === 'square' ? 'square' : 'poster'}`} src={art.url} alt={`Artwork for ${title}`} />
}

// The investigation of one suggested match (ticket 13). Accept needs a conflict acknowledgement when
// the stable identifiers disagree; Review later closes the panel and changes nothing.
export function MatchInvestigation({ suggestionId, title, csrfToken, onClose, onReviewed, onRequestError }: {
    suggestionId: string; title: string; csrfToken: string; onClose: () => void; onReviewed: (message: string) => void; onRequestError?: (error: unknown) => void
}) {
    const [evidence, setEvidence] = useState<MatchEvidence | null>(null)
    const [error, setError] = useState<unknown>(null)
    const [differencesOnly, setDifferencesOnly] = useState(false)
    const [acknowledged, setAcknowledged] = useState(false)
    const [busy, setBusy] = useState(false)
    const [reviewError, setReviewError] = useState('')
    const headingId = useId()
    const ackId = useId()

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
        return <Dialog labelledBy={headingId} size="compact" onClose={onClose}>
            <h2 id={headingId}>{gone ? 'This match is no longer current' : 'The match could not be loaded'}</h2>
            <EmptyState title={gone ? 'Refresh the list to see the current matches.' : 'Try again in a moment.'} />
            <div className="draftActions"><Button variant="secondary" onClick={onClose}>Close</Button></div>
        </Dialog>
    }
    if (!evidence) return <Dialog labelledBy={headingId} size="media" onClose={onClose}>
        <h2 id={headingId}>Investigate match</h2>
        <Skeleton label="Loading the match evidence" />
    </Dialog>

    const shown = evidence.comparisons.filter(c => !differencesOnly || c.status !== 'match')
    const conflict = evidence.strongIdConflict
    const canAccept = !busy && (!conflict || acknowledged)
    return <Dialog labelledBy={headingId} size="media" className="matchDialog" onClose={onClose}>
        <h2 id={headingId}>Investigate match: {evidence.catalog.title}</h2>
        <p className="fieldHelp">{evidence.suggestion.confidence === 'title_year' ? 'Title and year match' : 'Title matches; year is missing on one side'}. {evidence.suggestion.reason}</p>
        {conflict && <Notice tone="error" role="alert" title="The stable identifiers disagree">
            <p>Accepting would link two different titles unless you have checked that they are the same.</p>
            <label className="check" htmlFor={ackId}><input id={ackId} type="checkbox" checked={acknowledged} onChange={event => setAcknowledged(event.target.checked)} /> I have checked the identifiers and this is the same title</label>
        </Notice>}
        <div className="matchColumns">
            <section aria-label="Catalog record">
                <h3>Catalog</h3>
                <Artwork art={evidence.catalog.artwork} title={evidence.catalog.title} />
                <p><strong>{evidence.catalog.title}</strong>{evidence.catalog.year ? ` (${evidence.catalog.year})` : ''}</p>
                <p className="fieldHelp">{evidence.catalog.mediaType} · {evidence.catalog.provider} {evidence.catalog.providerId}</p>
                {evidence.catalog.externalUrl ? <p><a href={evidence.catalog.externalUrl} target="_blank" rel="noreferrer" aria-label={`Open ${evidence.catalog.title} at ${evidence.catalog.provider} (opens in a new tab)`}>Open at {evidence.catalog.provider}</a></p> : <p className="fieldHelp">No safe provider link is stored.</p>}
            </section>
            <section aria-label="Library record">
                <h3>Library</h3>
                <Artwork art={evidence.library.artwork} title={evidence.library.title} />
                <p><strong>{evidence.library.title}</strong>{evidence.library.year ? ` (${evidence.library.year})` : ''}</p>
                <p className="fieldHelp">{evidence.library.sourceName}{evidence.library.platformKey ? ` · ${evidence.library.platformKey}` : ''} · Library ID {evidence.library.sourceItemId}</p>
                <p className="fieldHelp">First seen {new Date(evidence.library.provenance.firstSeenAt).toLocaleDateString()} · last seen {new Date(evidence.library.provenance.lastSeenAt).toLocaleDateString()}</p>
                {evidence.library.externalUrl ? <p><a href={evidence.library.externalUrl} target="_blank" rel="noreferrer" aria-label={`Open in ${evidence.library.sourceName} (opens in a new tab)`}>Open in {evidence.library.sourceName}</a></p> : <p className="fieldHelp">{evidence.library.sourceName} doesn’t give a link to this title.</p>}
                {Object.keys(evidence.library.externalIds).length > 0 && <ul className="tags" aria-label="Library identifiers">{Object.entries(evidence.library.externalIds).map(([k, v]) => <li className="tag" key={k}>{k}: {v}</li>)}</ul>}
            </section>
        </div>
        <div className="matchFilter"><label className="check"><input type="checkbox" checked={differencesOnly} onChange={event => setDifferencesOnly(event.target.checked)} /> Show differences only</label></div>
        <div className="table-wrap" role="region" aria-label="Field comparison" tabIndex={0}><table>
            <caption>{shown.length} of {evidence.comparisons.length} fields shown</caption>
            <thead><tr><th scope="col">Field</th><th scope="col">Catalog</th><th scope="col">Library</th><th scope="col">Status</th></tr></thead>
            <tbody>{shown.map(c => <tr key={c.field}>
                <th scope="row">{c.field}</th>
                <td>{c.catalogValue || 'Not stored'}</td>
                <td>{c.libraryValue || 'Not stored'}</td>
                <td><strong>{statusText[c.status]}</strong></td>
            </tr>)}</tbody>
        </table></div>
        <section aria-label="Requests for this title">
            <h3>Requests for this title</h3>
            {evidence.affectedRequests.length === 0 ? <p className="fieldHelp">No request is made for this catalog item.</p> : <ul>{evidence.affectedRequests.map(r => <li key={r.id}>Request {r.id.slice(0, 8)}: {r.status}</li>)}</ul>}
        </section>
        {reviewError && <p role="alert" className="error">{reviewError}</p>}
        <div className="draftActions">
            <Button onClick={() => void review('accept')} disabled={!canAccept}>Accept match</Button>
            <Button variant="secondary" onClick={() => void review('dismiss')} disabled={busy}>Dismiss match</Button>
            <Button variant="quiet" onClick={onClose} disabled={busy}>Review later</Button>
        </div>
    </Dialog>
}
