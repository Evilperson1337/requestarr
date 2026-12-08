import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { api, ApiError, type MatchSuggestion } from '../api'
import { EmptyState } from './states/StateViews'
import { MatchInvestigation } from './MatchInvestigation'
import { SettingsSection } from './SettingsSection'

const mediaLabels: Record<string, string> = { movie: 'Movie', tv: 'TV show', album: 'Album', song: 'Song', game: 'Game', audiobook: 'Audiobook' }
const mediaName = (type: string) => mediaLabels[type] ?? type
// Codes that mean the list on screen is out of date: a suggestion was reviewed elsewhere, went stale, or is gone.
const staleCodes = new Set(['suggestion_stale', 'suggestion_already_reviewed', 'suggestion_not_found', 'match_not_found'])

// The suggested-matches queue (ticket 13, matches-v4): a searchable list on the left and the selected
// match's review on the right. Phones stack the review under the list. Nothing is reviewed from the list itself.
export function MatchSuggestions({ csrfToken, onRequestError }: { csrfToken: string; onRequestError?: (error: unknown) => void }) {
    const [items, setItems] = useState<MatchSuggestion[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [notice, setNotice] = useState('')
    const [selectedId, setSelectedId] = useState<string | null>(null)
    // On phones the review replaces the queue once a match is opened; "← Queue" brings the queue back (reference matches-v4 mobile).
    const [reviewing, setReviewing] = useState(false)
    const [query, setQuery] = useState('')
    const [mediaFilter, setMediaFilter] = useState('')
    const searchId = useId()
    const mediaId = useId()
    // The caller's error handler is read through a ref, so the callbacks below keep one identity and the list
    // does not reload each time the caller re-renders.
    const onRequestErrorRef = useRef(onRequestError)
    useEffect(() => { onRequestErrorRef.current = onRequestError }, [onRequestError])
    const load = useCallback(async (signal?: AbortSignal) => {
        setLoading(true)
        try {
            const result = await api<{ items: MatchSuggestion[] }>('/admin/match-suggestions', { signal })
            setItems(result.items)
        } catch (e) {
            if (!signal?.aborted) { onRequestErrorRef.current?.(e); setError(e instanceof Error ? e.message : 'Could not load suggested matches') }
        } finally {
            if (!signal?.aborted) setLoading(false)
        }
    }, [])
    useEffect(() => {
        const controller = new AbortController()
        void load(controller.signal)
        return () => controller.abort()
    }, [load])
    // Errors from the review pane. A stale suggestion reloads the queue, so the list stops offering it.
    const reportError = useCallback((e: unknown) => {
        onRequestErrorRef.current?.(e)
        if (e instanceof ApiError && staleCodes.has(e.code)) void load()
    }, [load])

    const mediaTypes = useMemo(() => [...new Set(items.map(item => item.mediaType).filter(Boolean))], [items])
    const visible = useMemo(() => {
        const q = query.trim().toLowerCase()
        return items.filter(item => (!mediaFilter || item.mediaType === mediaFilter) && (!q || `${item.catalogTitle} ${item.inventoryTitle}`.toLowerCase().includes(q)))
    }, [items, query, mediaFilter])
    // The selection is the chosen item when it is still shown, otherwise the first shown item.
    const selected = visible.find(item => item.id === selectedId) ?? visible[0] ?? null

    // Moves to the next shown suggestion after the given one (or the previous, at the end), so a queue is worked top to bottom.
    function selectAfter(id: string, nextItems: MatchSuggestion[]) {
        const shown = nextItems.filter(item => (!mediaFilter || item.mediaType === mediaFilter) && (!query.trim() || `${item.catalogTitle} ${item.inventoryTitle}`.toLowerCase().includes(query.trim().toLowerCase())))
        const at = shown.findIndex(item => item.id === id)
        setSelectedId(shown[at + 1]?.id ?? shown[at - 1]?.id ?? null)
    }

    return <SettingsSection wide headingId="match-review-heading" title="Suggested Matches" description="These title/year candidates are not availability evidence. Accept only when the catalog item and library item are the same. Accepting records library evidence and may notify subscribers; dismissing leaves availability unchanged and will not reopen this candidate.">
        <button className="button secondary" disabled={loading} onClick={() => { setError(''); void load() }}>Refresh Suggestions</button>
        {error && <p role="alert" className="error">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {loading && items.length === 0 && <p role="status">Loading suggested matches…</p>}
        {!loading && !error && items.length === 0 && <p>No pending suggested matches.</p>}
        {items.length > 0 && <div className={reviewing ? 'matchSplit reviewing' : 'matchSplit'}>
            <div className="matchQueue">
                <div className="matchQueueTools">
                    <label htmlFor={searchId}>Search Suggestions</label>
                    <input id={searchId} type="search" placeholder="Search titles" value={query} maxLength={100} onChange={event => setQuery(event.target.value)} />
                    <label htmlFor={mediaId}>Media Type</label>
                    <select id={mediaId} value={mediaFilter} onChange={event => setMediaFilter(event.target.value)}>
                        <option value="">All Media Types</option>
                        {mediaTypes.map(type => <option key={type} value={type}>{mediaName(type)}</option>)}
                    </select>
                </div>
                <p role="status" className="fieldHelp">{selected ? `${visible.indexOf(selected) + 1} of ${visible.length}` : '0'} pending {visible.length === 1 ? 'match' : 'matches'}</p>
                {visible.length === 0 && <EmptyState title="No suggestions match that search." compact />}
                <ul className="matchQueueList" aria-label="Pending Matches">{visible.map(item => <li key={item.id}>
                    <button type="button" className="matchQueueItem" aria-pressed={selected?.id === item.id} aria-label={`Review Match for ${item.catalogTitle} from ${item.sourceName}`} onClick={() => { setSelectedId(item.id); setReviewing(true) }}>
                        <strong>{item.catalogTitle}</strong>
                        <span>{mediaName(item.mediaType)} · {item.sourceName}</span>
                        {item.confidence === 'title_only' && <span className="matchFlag">Title Only</span>}
                    </button>
                </li>)}</ul>
            </div>
            <div className="matchDetail" aria-busy={loading}>
                {selected && <div className="matchDetailBar">
                    <button type="button" className="button secondary" onClick={() => setReviewing(false)}>← Queue</button>
                    <span className="fieldHelp">{visible.indexOf(selected) + 1} of {visible.length}</span>
                </div>}
                {selected
                    ? <MatchInvestigation key={selected.id} suggestionId={selected.id} title={selected.catalogTitle} csrfToken={csrfToken} onRequestError={reportError}
                        onReviewLater={() => selectAfter(selected.id, items)}
                        onReviewed={message => { setNotice(message); setItems(current => current.filter(candidate => candidate.id !== selected.id)); selectAfter(selected.id, items); void load() }} />
                    : <EmptyState title="Choose a match to review." compact />}
            </div>
        </div>}
    </SettingsSection>
}
