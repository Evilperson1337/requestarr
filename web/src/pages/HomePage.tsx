import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { api, ApiError, type LibraryItem, type MoviePreviewState, type SearchPage, type SearchResult, type RecentLibraryItem, type RequestItem, type RequestPage, type ResolvedItem, type Session } from '../api'
import { EmptyState, PartialNotice, Skeleton } from '../components/states/StateViews'
import { LibraryRail, RequestRail } from '../components/RequestRail'
import { RequestModal } from '../components/RequestModal'
import { LibraryItemDialog } from '../components/LibraryItemDialog'
import { followLink, navigate, useLocation } from '../navigation'
import { isLinkInput, locationForSearch, searchBadges, searchFromLocation, searchHints, searchTypeLabels, singlesTypes, typeaheadTypes, useSearchTypes, type SearchState } from '../search'

// The switch only means something for the types that have it, so it is not part of any other search's identity.
const searchKey = (type: string, query: string, singles: boolean) => `${type}:${query}${singles && singlesTypes.has(type) ? ':singles' : ''}`

// What the search box can do, in words: only the kinds of search this server offers, then the paste path.
function heroText(types: string[]): string {
    const names = ['movie_tv', 'album', 'song', 'game', 'audiobook'].filter(type => types.includes(type)).map(type => heroNouns[type])
    const list = names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`
    const paste = 'a TMDB, MusicBrainz, IGDB or Audible link, or an audiobook ASIN'
    return names.length ? `Search by name for a ${list}, or paste ${paste}, to preview it before requesting.` : `Paste ${paste} to preview it before requesting.`
}
const heroNouns: Record<string, string> = { movie_tv: 'movie or show', album: 'album', song: 'song', game: 'game', audiobook: 'audiobook' }

export function HomePage({ session, onCreated }: { session: Session; onCreated: () => void }) {
    const here = useLocation()
    const fromUrl = useRef(searchFromLocation(here))
    const [text, setText] = useState(fromUrl.current.q)
    const [item, setItem] = useState<ResolvedItem | null>(null)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const previewButton = useRef<HTMLButtonElement>(null)
    const returnFocus = useRef<HTMLElement | null>(null)
    const lookup = useRef<AbortController | null>(null)
    const cached = useRef<{ key: string; item: ResolvedItem } | null>(null)
    useEffect(() => () => lookup.current?.abort(), [])
    // The requests this person follows, newest first: the screen's second question after "what do I want".
    const [recent, setRecent] = useState<RequestItem[] | null>(null)
    const [recentFailed, setRecentFailed] = useState(false)
    const loadRecent = useCallback(async (signal?: AbortSignal) => {
        try {
            const page = await api<RequestPage>('/requests?mine=true&limit=12', { cache: 'no-store', signal })
            if (!signal?.aborted) { setRecent(Array.isArray(page?.items) ? page.items : []); setRecentFailed(false) }
        } catch { if (!signal?.aborted) setRecentFailed(true) }
    }, [])
    useEffect(() => { const controller = new AbortController(); void loadRecent(controller.signal); return () => controller.abort() }, [session.user.id, loadRecent])
    // Shared and optional: what has just become available. A failure simply leaves the row out.
    const [available, setAvailable] = useState<RequestItem[]>([])
    const [addedVideo, setAddedVideo] = useState<RecentLibraryItem[]>([])
    const [addedMusic, setAddedMusic] = useState<RecentLibraryItem[]>([])
    const [addedGames, setAddedGames] = useState<RecentLibraryItem[]>([])
    const [addedBooks, setAddedBooks] = useState<RecentLibraryItem[]>([])
    // Shelves are optional, but a failed one is disclosed rather than silently left out.
    const [failedShelves, setFailedShelves] = useState<string[]>([])
    const shelfFailed = (name: string) => setFailedShelves(current => current.includes(name) ? current : [...current, name])
    useEffect(() => {
        const controller = new AbortController()
        api<RequestPage>('/requests?status=available&limit=12', { cache: 'no-store', signal: controller.signal })
            .then(page => { if (!controller.signal.aborted) setAvailable(Array.isArray(page?.items) ? page.items : []) })
            .catch(() => { if (!controller.signal.aborted) shelfFailed('recently available requests') })
        return () => controller.abort()
    }, [session.user.id])
    useEffect(() => {
        const controller = new AbortController()
        // One shelf per cover shape, so every cover in a row has the same proportions.
        const shelf = (types: string, set: (items: RecentLibraryItem[]) => void) => api<{ items: RecentLibraryItem[] }>(`/library/recent?types=${types}&limit=48`, { signal: controller.signal })
            .then(result => { if (!controller.signal.aborted) set(Array.isArray(result?.items) ? result.items : []) })
            .catch(() => { if (!controller.signal.aborted) shelfFailed(`recently added ${types}`) })
        void shelf('movie,tv', setAddedVideo); void shelf('album', setAddedMusic); void shelf('game', setAddedGames); void shelf('audiobook', setAddedBooks)
        return () => controller.abort()
    }, [session.user.id])
    // A cover under "New … in your libraries" opens that item as the Library page does. The shelf holds only
    // a summary, so the full item (details, issue kinds, link) is read when it is opened.
    const [libraryItem, setLibraryItem] = useState<LibraryItem | null>(null)
    const [libraryError, setLibraryError] = useState('')
    const openingLibrary = useRef<AbortController | null>(null)
    useEffect(() => () => openingLibrary.current?.abort(), [])
    async function openLibraryItem(recentItem: RecentLibraryItem) {
        openingLibrary.current?.abort()
        const controller = new AbortController(); openingLibrary.current = controller
        setLibraryError('')
        try {
            const full = await api<LibraryItem>(`/library/items/${encodeURIComponent(recentItem.id)}`, { signal: controller.signal, cache: 'no-store' })
            if (!controller.signal.aborted) setLibraryItem(full)
        } catch { if (!controller.signal.aborted) setLibraryError(`${recentItem.title} could not be opened. Try again, or find it in the Library.`) }
    }
    // Search state is kept apart from the link-resolve state above.
    const { types, searchType, chooseType } = useSearchTypes(fromUrl.current.type)
    const [search, setSearch] = useState<SearchState>({ status: 'idle', query: '', results: [], error: '' })
    const searchController = useRef<AbortController | null>(null)
    const searched = useRef('')
    const [includeSingles, setIncludeSingles] = useState(fromUrl.current.singles)
    const singlesNow = useRef(includeSingles)
    useEffect(() => () => searchController.current?.abort(), [])
    const link = isLinkInput(text)
    // The URL follows the search: the first search pushes one entry, later ones replace it, so Back is not flooded.
    // `written` is the last location this page set itself; any other change is Back/Forward and is read back in.
    const written = useRef(here)
    const urlDriven = useRef(!!fromUrl.current.q)
    const writeUrl = useCallback((query: string, type: string, singles = false) => {
        const next = locationForSearch(query, type, singles)
        if (next === location.pathname + location.search) return
        written.current = next
        navigate(next, {}, location.search.includes('q='))
    }, [])
    useEffect(() => {
        if (here === written.current) return
        written.current = here
        const wanted = searchFromLocation(here)
        urlDriven.current = !!wanted.q
        setText(wanted.q)
        singlesNow.current = wanted.singles
        setIncludeSingles(wanted.singles)
        if (wanted.type) chooseType(wanted.type)
    }, [here, chooseType])
    const runSearch = useCallback(async (query: string, type: string, singles = false) => {
        searchController.current?.abort()
        const controller = new AbortController(); searchController.current = controller
        searched.current = searchKey(type, query, singles)
        writeUrl(query, type, singles)
        setSearch(previous => ({ ...previous, status: 'loading', error: '' }))
        try {
            const page = await api<SearchPage>(`/search?${new URLSearchParams({ q: query, type, ...(singles && singlesTypes.has(type) ? { singles: 'true' } : {}) })}`, { signal: controller.signal, cache: 'no-store' })
            if (searchController.current === controller && !controller.signal.aborted) setSearch({ status: 'done', query, results: Array.isArray(page?.results) ? page.results : [], hasMore: !!page?.hasMore, error: '' })
        } catch (e) {
            if (searchController.current !== controller || controller.signal.aborted) return
            if (e instanceof ApiError && e.code === 'search_rate_limited') {
                // Too many searches: keep what is on screen, say so, and try once more when the server says to.
                const wait = Math.min(Math.max(e.retryAfter || 2, 1), 30)
                setSearch(previous => ({ ...previous, status: 'limited', error: `You are searching too fast. Trying again in ${wait} ${wait === 1 ? 'second' : 'seconds'}.` }))
                setTimeout(() => { if (searchController.current === controller && !controller.signal.aborted) void runSearch(query, type, singles) }, wait * 1000)
                return
            }
            setSearch({ status: 'error', query, results: [], error: `${e instanceof Error ? e.message : 'The search failed.'} You can still paste a link.` })
        }
    }, [writeUrl])
    // Switching type drops the previous type's answer and anything still in flight.
    useEffect(() => {
        searchController.current?.abort(); searched.current = ''
        setSearch(previous => previous.status === 'idle' ? previous : { status: 'idle', query: '', results: [], error: '' })
    }, [searchType])
    // Typeahead: search once typing pauses. Anything newer cancels what is in flight, so a slow answer can never land late.
    // Types that are not typeahead search only on submit, so typing leaves their answer and any request in flight alone.
    useEffect(() => {
        // Only a search carried in the address (a shared link, Back) runs without submit for a slow provider.
        const immediate = urlDriven.current
        if (!searchType || (!immediate && !typeaheadTypes.has(searchType))) return
        const query = text.trim()
        searchController.current?.abort()
        if (link || [...query].length < 2) {
            searched.current = ''
            setSearch(previous => previous.status === 'idle' ? previous : { status: 'idle', query: '', results: [], error: '' })
            return
        }
        const key = searchKey(searchType, query, singlesNow.current)
        if (searched.current === key) return
        urlDriven.current = false
        const timer = setTimeout(() => void runSearch(query, searchType, singlesNow.current), immediate ? 0 : 300)
        return () => clearTimeout(timer)
    }, [text, link, searchType, runSearch])
    // Emptying the box, or pasting a link over a search, takes the search out of the URL.
    function edit(value: string) {
        setText(value)
        const query = value.trim()
        if ((isLinkInput(value) || [...query].length < 2) && location.search.includes('q=')) writeUrl('', '')
    }
    function submit(e: FormEvent) {
        e.preventDefault()
        if (link) { void resolve(text, document.activeElement instanceof HTMLElement ? document.activeElement : previewButton.current); return }
        const query = text.trim()
        if ([...query].length < 2) { setSearch({ status: 'error', query, results: [], error: 'Type at least 2 characters to search, or paste a link.' }); return }
        if (!searchType) { setSearch({ status: 'error', query, results: [], error: 'Searching by name is not set up here. You can still paste a link.' }); return }
        void runSearch(query, searchType, includeSingles)
    }
    // A search option changes what the last question means, so ask it again.
    function chooseSingles(on: boolean) {
        singlesNow.current = on
        setIncludeSingles(on)
        if (search.query && search.status !== 'idle' && searchType) void runSearch(search.query, searchType, on)
    }
    async function resolve(raw: string, opener: HTMLElement | null) {
        if (busy) return
        returnFocus.current = opener ?? previewButton.current
        setBusy(true); setError(''); setItem(null)
        lookup.current?.abort()
        const controller = new AbortController(); lookup.current = controller
        const key = `${session.user.id}:${session.user.role}:${raw.trim()}`
        try {
            let result: ResolvedItem
            if (cached.current?.key === key && ['movie', 'tv'].includes(cached.current.item.Item.MediaType)) {
                const state = await api<MoviePreviewState>(`/catalog/${encodeURIComponent(cached.current.item.Item.ID)}/preview`, { signal: controller.signal, cache: 'no-store' })
                result = { ...cached.current.item, Preview: state }
            } else result = await api<ResolvedItem>('/resolve', { method: 'POST', signal: controller.signal, body: JSON.stringify({ url: raw }) }, session.csrfToken)
            if (!controller.signal.aborted) { cached.current = { key, item: result }; setItem(result) }
        }
        catch (e) { if (!controller.signal.aborted) { setError(e instanceof Error ? e.message : 'Could not resolve that link'); cached.current = null } }
        finally { if (!controller.signal.aborted) setBusy(false) }
    }
    const searchStatus = search.status === 'loading' ? 'Searching…'
        : search.status === 'done' ? (search.results.length === 0 ? `No results for ${search.query}. Try another spelling, or paste a link.` : `${search.results.length} ${search.results.length === 1 ? 'result' : 'results'} for ${search.query}`)
        : search.status === 'error' ? 'Search unavailable'
        : ''
    return <main className="shell">
        <section className="card hero"><h1>Request Something</h1><p>{heroText(types)}</p>
            <form onSubmit={submit}><label className="urlBox"><span aria-hidden="true">↗</span><span className="sr-only">Search by name, or paste a TMDB, MusicBrainz, IGDB or Audible URL, or an audiobook ASIN</span><input type="text" inputMode="search" autoComplete="off" spellCheck={false} maxLength={2048} required aria-describedby={searchType && !typeaheadTypes.has(searchType) ? 'searchHint' : undefined} value={text} onChange={e => edit(e.target.value)} placeholder="Search or paste a link…" /></label><button ref={previewButton} className="button" disabled={busy} onClick={event => { if (event.detail > 0) event.currentTarget.focus() }}>{busy ? 'Resolving…' : link || !text.trim() ? 'Preview' : 'Search'}</button></form>
            {types.length > 0 && <fieldset className="searchTypes" role="radiogroup"><legend>Search for</legend>{types.map(type => <label key={type}><input type="radio" name="searchType" value={type} checked={searchType === type} onChange={() => chooseType(type)} />{searchTypeLabels[type] ?? type}</label>)}</fieldset>}
            {singlesTypes.has(searchType) && <label className="searchOption"><input type="checkbox" checked={includeSingles} onChange={e => chooseSingles(e.target.checked)} />Include singles &amp; EPs</label>}
            {searchType && !typeaheadTypes.has(searchType) && <p id="searchHint" className="searchHint">{searchHints[searchType] ?? 'Press Enter or Search to look this up.'}</p>}
            {busy && <p role="status">Looking up metadata…</p>}{error && <p role="alert" className="error">{error}</p>}
            {(search.status === 'error' || search.status === 'limited') && <p role="alert" className="error">{search.error}</p>}
            <p role="status" className="searchStatus">{searchStatus}</p>
            {search.results.length > 0 && <ul className="searchResults" aria-label="Search results" aria-busy={search.status === 'loading'}>{search.results.map(result => <SearchRow key={result.ref} result={result} onPick={opener => void resolve(result.ref, opener)} />)}</ul>}
            {search.status === 'done' && search.hasMore && <p className="searchMore">There are more matches. Add more of the title to narrow them down.</p>}
            <ul className="providers" aria-label="Supported links"><li>TMDB · Movies &amp; TV</li><li>MusicBrainz · Music</li><li>IGDB · Games</li><li>Audible · Audiobooks (link or ASIN)</li></ul>
        </section>
        <section className="recent" aria-labelledby="recent-heading">
            <div className="recentHeader"><h2 id="recent-heading">Your recent requests</h2><a href="/requests?mine=true" onClick={followLink}>Open the full queue</a></div>
            {recent === null ? (recentFailed ? <p className="error">Your recent requests could not be loaded.</p> : <Skeleton label="Loading your recent requests" />) : recent.length === 0 ? <EmptyState title="Nothing yet." compact><p>Paste a link above to make your first request.</p></EmptyState> : <RequestRail items={recent} />}
        </section>
        {available.length > 0 && <section className="recent" aria-labelledby="available-heading">
            <div className="recentHeader"><h2 id="available-heading">Recently available</h2><a href="/requests?status=available" onClick={followLink}>All available</a></div>
            <RequestRail items={available} />
        </section>}
        {addedVideo.length > 0 && <section className="recent" aria-labelledby="added-video-heading">
            <div className="recentHeader"><h2 id="added-video-heading">New movies and shows in your libraries</h2></div>
            <LibraryRail items={addedVideo} label="movies and shows" onOpen={item => void openLibraryItem(item)} />
        </section>}
        {addedMusic.length > 0 && <section className="recent" aria-labelledby="added-music-heading">
            <div className="recentHeader"><h2 id="added-music-heading">New music in your libraries</h2></div>
            <LibraryRail items={addedMusic} label="albums" onOpen={item => void openLibraryItem(item)} />
        </section>}
        {addedGames.length > 0 && <section className="recent" aria-labelledby="added-games-heading">
            <div className="recentHeader"><h2 id="added-games-heading">New games in your libraries</h2></div>
            <LibraryRail items={addedGames} label="games" onOpen={item => void openLibraryItem(item)} />
        </section>}
        {addedBooks.length > 0 && <section className="recent" aria-labelledby="added-books-heading">
            <div className="recentHeader"><h2 id="added-books-heading">New audiobooks in your libraries</h2></div>
            <LibraryRail items={addedBooks} label="audiobooks" onOpen={item => void openLibraryItem(item)} />
        </section>}
        {/* Below the shelves, so a notice never moves a rail under someone's finger. */}
        {failedShelves.length > 0 && <PartialNotice what="the recent shelves" />}
        {libraryError && <p role="alert" className="error">{libraryError}</p>}
        {libraryItem && <LibraryItemDialog item={libraryItem} session={session} onClose={() => setLibraryItem(null)} onReported={() => undefined} />}
        {item && <RequestModal resolved={item} session={session} onCreated={onCreated} onClose={() => { setItem(null); void loadRecent(); requestAnimationFrame(() => returnFocus.current?.focus({ preventScroll: true })) }} />}
    </main>
}

function SearchRow({ result, onPick }: { result: SearchResult; onPick: (opener: HTMLElement) => void }) {
    // A cover that will not load becomes the plain placeholder instead of a broken image.
    const [broken, setBroken] = useState(false)
    const shape = result.artworkKind === 'square' ? 'searchPoster searchSquare' : 'searchPoster'
    const kind = result.mediaType === 'tv' ? 'TV show' : result.mediaType === 'movie' ? 'Movie' : ''
    return <li><button type="button" className="searchRow" onClick={event => onPick(event.currentTarget)}>
        {result.artworkUrl && !broken ? <img className={shape} src={result.artworkUrl} alt="" loading="lazy" onError={() => setBroken(true)} /> : <span className={shape} aria-hidden="true" />}
        <span className="searchText"><span className="searchTitle">{result.title}</span> <span className="searchMeta">{[result.year || '', kind, result.subtitle].filter(Boolean).join(' · ')}</span></span>
        {searchBadges(result.local).map(badge => <span key={badge.key} className={`searchBadge ${badge.key}`}><span aria-hidden="true">{badge.icon}</span> {badge.label}</span>)}
    </button></li>
}
