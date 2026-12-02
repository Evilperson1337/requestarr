import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type LibraryItem, type LibraryPage as Page, type Session } from '../api'
import { LibraryItemDialog } from '../components/LibraryItemDialog'
import { EmptyState, ErrorState, Skeleton } from '../components/states/StateViews'
import { Button } from '../components/ui/Button'

// Ticket 05: the Library opens on shelves, one per enabled media type, in the order
// the person chose. "View all" opens the grid for one type, with its search and filter.
const tabs = [['movie', 'Movies'], ['tv', 'TV'], ['album', 'Music'], ['game', 'Games'], ['audiobook', 'Audiobooks']] as const
type Shelf = (typeof tabs)[number][0]
const labelOf = (shelf: string) => tabs.find(([key]) => key === shelf)?.[1] ?? shelf
const sources = [['', 'All libraries'], ['plex', 'Plex'], ['jellyfin', 'Jellyfin'], ['navidrome', 'Navidrome'], ['romm', 'RomM'], ['audiobookshelf', 'Audiobookshelf']] as const
const cover = (type: string) => type === 'album' || type === 'audiobook' ? ' square' : type === 'game' ? ' game' : ''

function LibraryCard({ item, onOpen }: { item: LibraryItem; onOpen: (item: LibraryItem) => void }) {
    return <button type="button" className="railCard libraryCard" onClick={() => onOpen(item)}>
        <span className={`railCover${cover(item.mediaType)}`}>
            {item.artworkUrl ? <img src={item.artworkUrl} alt="" loading="lazy" /> : <span className="railBlank" aria-hidden="true">{labelOf(item.mediaType)}</span>}
            {item.openIssues > 0 && <span className="railStatus status-denied" aria-hidden="true">{item.openIssues}</span>}
        </span>
        <span className="railTitle">{item.title}</span>
        <span className="railKind">{[item.year || '', item.detail || '', item.source].filter(Boolean).join(' · ')}</span>
        {item.openIssues > 0 && <span className="sr-only">{item.openIssues} open {item.openIssues === 1 ? 'issue' : 'issues'}</span>}
    </button>
}

// One shelf: the first page of one type, a horizontal rail with scroll arrows, and the controls to move it.
// A page that carries no count (an older or partial answer) reads as unknown: no number is shown, never "undefined items".
const knownTotal = (page: { total?: unknown }) => typeof page.total === 'number' && Number.isFinite(page.total) ? page.total : null

function ShelfRow({ shelf, index, count, source, onTotal, onMove, onViewAll, onOpen }: { shelf: Shelf; index: number; count: number; source: string; onTotal: (shelf: Shelf, total: number) => void; onMove: (index: number, by: number) => void; onViewAll: (shelf: Shelf) => void; onOpen: (item: LibraryItem) => void }) {
    const [items, setItems] = useState<LibraryItem[] | null>(null)
    const [total, setTotal] = useState<number | null>(null)
    const [failed, setFailed] = useState(false)
    const [attempt, setAttempt] = useState(0)
    const rail = useRef<HTMLUListElement>(null)
    const label = labelOf(shelf)
    useEffect(() => {
        const controller = new AbortController()
        setFailed(false); setItems(null)
        const query = new URLSearchParams({ type: shelf, limit: '24' })
        if (source) query.set('source', source)
        api<Page>(`/library/items?${query}`, { cache: 'no-store', signal: controller.signal })
            .then(page => { if (!controller.signal.aborted) { setItems(page.items); const known = knownTotal(page); setTotal(known); if (known !== null) onTotal(shelf, known) } })
            .catch(() => { if (!controller.signal.aborted) setFailed(true) })
        return () => controller.abort()
    }, [shelf, attempt, source])
    // Arrows scroll the rail by most of its width; the rail itself also scrolls by touch and keyboard.
    function scroll(direction: -1 | 1) {
        rail.current?.scrollBy({ left: direction * (rail.current.clientWidth * 0.8), behavior: 'smooth' })
    }
    const countText = total === null ? '' : `${total} ${total === 1 ? 'item' : 'items'}`
    return <section className="recent shelf" aria-labelledby={`shelf-${shelf}`}>
        <div className="recentHeader shelfHead">
            <div className="shelfTitle">
                <h2 id={`shelf-${shelf}`}>{label}</h2>
                {countText && <span className="shelfCount">{countText}</span>}
                <Button variant="quiet" onClick={() => onViewAll(shelf)}>View all {label} ›</Button>
            </div>
            <div className="shelfActions">
                <Button variant="quiet" aria-label={`Scroll ${label} left`} disabled={!items || items.length === 0} onClick={() => scroll(-1)}>‹</Button>
                <Button variant="quiet" aria-label={`Scroll ${label} right`} disabled={!items || items.length === 0} onClick={() => scroll(1)}>›</Button>
                <Button variant="quiet" aria-label={`Move ${label} earlier`} disabled={index === 0} onClick={() => onMove(index, -1)}>Earlier</Button>
                <Button variant="quiet" aria-label={`Move ${label} later`} disabled={index === count - 1} onClick={() => onMove(index, 1)}>Later</Button>
            </div>
        </div>
        {failed && <div className="stateNotice" role="alert">Could not load the {label} shelf. <Button variant="secondary" onClick={() => setAttempt(value => value + 1)}>Try again</Button></div>}
        {!failed && items === null && <Skeleton label={`Loading ${label}`} />}
        {!failed && items !== null && items.length === 0 && <EmptyState title={`Nothing in ${label} yet.`} compact />}
        {!failed && items !== null && items.length > 0 && <ul ref={rail} className="coverRail libraryGrid" aria-label={`${label} shelf`}>{items.map(item => <li key={item.id}><LibraryCard item={item} onOpen={onOpen} /></li>)}</ul>}
    </section>
}

// How the library is shown: its cards as a grid or a list, and how large the artwork is. Kept in this browser only.
type LibrarySort = 'added' | 'title' | 'year'
const sortOptions: [LibrarySort, string][] = [['added', 'Recently added'], ['title', 'Title, A to Z'], ['year', 'Release year, newest']]

type Display = { view: 'grid' | 'list'; density: 'standard' | 'compact' }
const displayKey = 'requestarr.library.display'
function readDisplay(): Display {
    try {
        const saved = JSON.parse(localStorage.getItem(displayKey) ?? 'null') as Partial<Display> | null
        if (saved && (saved.view === 'grid' || saved.view === 'list') && (saved.density === 'standard' || saved.density === 'compact')) return { view: saved.view, density: saved.density }
    } catch { /* storage unavailable or not JSON: the default applies */ }
    return { view: 'grid', density: 'standard' }
}

// One title as a row in the list view: its artwork, title, what it is, and open issues.
function LibraryRow({ item, onOpen }: { item: LibraryItem; onOpen: (item: LibraryItem) => void }) {
    return <button type="button" className="libraryRow" onClick={() => onOpen(item)}>
        <span className={`libraryRowArt${cover(item.mediaType)}`}>{item.artworkUrl ? <img src={item.artworkUrl} alt="" loading="lazy" /> : <span className="railBlank" aria-hidden="true">{labelOf(item.mediaType)}</span>}</span>
        <span className="libraryRowText">
            <span className="railTitle">{item.title}</span>
            <span className="railKind">{[item.year || '', item.detail || '', item.source].filter(Boolean).join(' · ')}</span>
        </span>
        {item.openIssues > 0 && <span className="libraryRowIssues">{item.openIssues} open {item.openIssues === 1 ? 'issue' : 'issues'}</span>}
    </button>
}

export function LibraryPage({ session }: { session: Session }) {
    const [display, setDisplay] = useState<Display>(readDisplay)
    const [displayOpen, setDisplayOpen] = useState(false)
    // The source filter opens by itself when a library is already chosen.
    const [filtersOpen, setFiltersOpen] = useState(false)
    const displayWrap = useRef<HTMLDivElement>(null)
    useEffect(() => { try { localStorage.setItem(displayKey, JSON.stringify(display)) } catch { /* not kept this time */ } }, [display])
    useEffect(() => {
        if (!displayOpen) return
        const outside = (event: MouseEvent) => { if (!displayWrap.current?.contains(event.target as Node)) setDisplayOpen(false) }
        document.addEventListener('mousedown', outside)
        return () => document.removeEventListener('mousedown', outside)
    }, [displayOpen])
    // The shelves the person sees, in their order, or null until the preference loads.
    const [shelves, setShelves] = useState<Shelf[] | null>(null)
    const [shelvesError, setShelvesError] = useState<unknown>(null)
    const [shelfMessage, setShelfMessage] = useState('')
    const [view, setView] = useState<'shelves' | 'grid'>('shelves')
    const [type, setType] = useState<Shelf>('movie')
    const [draft, setDraft] = useState('')
    const [search, setSearch] = useState('')
    const [source, setSource] = useState('')
    // How a listing is ordered (the API's sort). Shelves keep their own order.
    const [sort, setSort] = useState<LibrarySort>('added')
    useEffect(() => { if (source) setFiltersOpen(true) }, [source])
    const [items, setItems] = useState<LibraryItem[]>([])
    const [total, setTotal] = useState<number | null>(null)
    const [next, setNext] = useState<string | null>(null)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [open, setOpen] = useState<LibraryItem | null>(null)
    const generation = useRef(0)
    const loadShelves = useCallback(() => {
        setShelvesError(null)
        return api<{ libraryShelves: Shelf[] }>('/account/preferences', { cache: 'no-store' })
            .then(result => setShelves(result.libraryShelves))
            .catch(e => setShelvesError(e))
    }, [])
    useEffect(() => { void loadShelves() }, [loadShelves, session.user.id])
    // Moving a shelf saves the whole order at once. If the save fails, the old order comes back.
    async function move(index: number, by: number) {
        if (!shelves) return
        const target = index + by
        if (target < 0 || target >= shelves.length) return
        const previous = shelves
        const next = [...shelves]
        ;[next[index], next[target]] = [next[target], next[index]]
        setShelves(next); setShelfMessage('')
        try {
            const saved = await api<{ libraryShelves: Shelf[] }>('/account/preferences', { method: 'PUT', body: JSON.stringify({ libraryShelves: next }) }, session.csrfToken)
            setShelves(saved.libraryShelves)
            setShelfMessage(`${labelOf(next[target])} moved.`)
        } catch (e) {
            setShelves(previous)
            setShelfMessage(e instanceof Error ? `Could not save the order: ${e.message}` : 'Could not save the order.')
        }
    }
    useEffect(() => { const t = setTimeout(() => setSearch(draft.trim()), 300); return () => clearTimeout(t) }, [draft])
    const load = useCallback(async (cursor: string | null) => {
        const mine = ++generation.current
        setLoading(true); setError('')
        // On All media a search covers every type; a media type's grid searches that type.
        const params = new URLSearchParams({ type: view === 'grid' ? type : 'all', limit: '48' })
        if (search) params.set('q', search)
        if (source) params.set('source', source)
        if (sort !== 'added') params.set('sort', sort)
        if (cursor) params.set('cursor', cursor)
        try {
            const page = await api<Page>(`/library/items?${params}`, { cache: 'no-store' })
            if (mine !== generation.current) return
            setItems(current => cursor ? [...current, ...page.items] : page.items); setNext(page.nextCursor); setTotal(knownTotal(page))
        } catch (e) { if (mine === generation.current) setError(e instanceof Error ? e.message : 'The library could not be loaded.') }
        finally { if (mine === generation.current) setLoading(false) }
    }, [type, search, source, sort, view])
    // A grid loads its type; the All media shelves load only when a search is typed, and then show the results.
    useEffect(() => { if (view === 'grid' || search) { setItems([]); setNext(null); void load(null) } }, [load, view, search])
    // "View all" opens one type's grid with a clear search; the library source filter stays as chosen.
    function viewAll(shelf: Shelf) { setType(shelf); setSearch(''); setDraft(''); setView('grid') }
    // Shelf totals, reported as each shelf loads, sum to the count in the header.
    const [totals, setTotals] = useState<Record<string, number>>({})
    const reportTotal = useCallback((shelf: Shelf, value: number) => setTotals(current => ({ ...current, [shelf]: value })), [])
    const allShelvesCounted = Array.isArray(shelves) && shelves.every(shelf => shelf in totals)
    const headerCount = view === 'grid' || search ? total : allShelvesCounted ? (shelves as Shelf[]).reduce((sum, shelf) => sum + totals[shelf], 0) : null
    const sectionTabs = <div className="settingsTabs libraryTabs" role="group" aria-label="Library sections">
        <button type="button" className="settingsTab" aria-pressed={view === 'shelves'} onClick={() => setView('shelves')}>All media</button>
        {tabs.map(([key, label]) => <button key={key} type="button" className="settingsTab" aria-pressed={view === 'grid' && type === key} onClick={() => { setType(key); setView('grid') }}>{label}</button>)}
    </div>
    const header = <div className="libraryHead"><h1>Library</h1>{headerCount !== null && <span className="libraryCount">{headerCount} {headerCount === 1 ? 'item' : 'items'}</span>}</div>
    const sourceFilter = <div className="libraryFilters">
        <>
            <label className="sr-only" htmlFor="library-search">Search the library</label>
            <input id="library-search" type="search" placeholder="Search by title…" value={draft} onChange={event => setDraft(event.target.value)} maxLength={100} />
        </>
        <button type="button" className="button secondary" aria-expanded={filtersOpen} aria-controls="library-filter-panel" onClick={() => setFiltersOpen(value => !value)}>Filters <span aria-hidden="true">▾</span></button>
        <div id="library-filter-panel" className="libraryFilterPanel" hidden={!filtersOpen}>
            <label className="sr-only" htmlFor="library-source">Library</label>
            <select id="library-source" value={source} onChange={event => setSource(event.target.value)}>{sources.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
            {/* Sort orders a listing; the shelves keep date order (open item 6), so it is offered only where it applies. */}
            {(view === 'grid' || search) && <>
                <label className="sr-only" htmlFor="library-sort">Sort</label>
                <select id="library-sort" value={sort} onChange={event => setSort(event.target.value as LibrarySort)}>{sortOptions.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
            </>}
        </div>
        <div className="displayMenuWrap" ref={displayWrap} onKeyDown={event => { if (event.key === 'Escape' && displayOpen) { event.stopPropagation(); setDisplayOpen(false) } }}>
            <button type="button" className="button secondary" aria-expanded={displayOpen} aria-controls="library-display" onClick={() => setDisplayOpen(value => !value)}>Display <span aria-hidden="true">▾</span></button>
            <div id="library-display" className="displayMenu" hidden={!displayOpen}>
                <fieldset><legend>View</legend>
                    <button type="button" className="settingsTab" aria-pressed={display.view === 'grid'} onClick={() => setDisplay(current => ({ ...current, view: 'grid' }))}>Grid</button>
                    <button type="button" className="settingsTab" aria-pressed={display.view === 'list'} onClick={() => setDisplay(current => ({ ...current, view: 'list' }))}>List</button>
                </fieldset>
                <fieldset><legend>Artwork density</legend>
                    <button type="button" className="settingsTab" aria-pressed={display.density === 'standard'} onClick={() => setDisplay(current => ({ ...current, density: 'standard' }))}>Standard</button>
                    <button type="button" className="settingsTab" aria-pressed={display.density === 'compact'} onClick={() => setDisplay(current => ({ ...current, density: 'compact' }))}>Compact</button>
                </fieldset>
                <button type="button" className="button quiet" onClick={() => { setDisplayOpen(false); setView('shelves') }}>Reorder shelves</button>
            </div>
        </div>
    </div>

    if (shelvesError) return <main className="shell libraryPage"><h1>Library</h1><ErrorState error={shelvesError} onRetry={() => void loadShelves()} /></main>
    if (view === 'shelves' && !search) return <main className="shell libraryPage" data-density={display.density}>
        {header}
        {sectionTabs}
        {sourceFilter}
        {!shelves && <Skeleton label="Loading your shelves" />}
        {shelves && shelves.length === 0 && <EmptyState title="Nothing here yet.">{<p>Items appear once a library has synced.</p>}</EmptyState>}
        {shelfMessage && <p role="status">{shelfMessage}</p>}
        {shelves && shelves.map((shelf, index) => <ShelfRow key={shelf} shelf={shelf} index={index} count={shelves.length} source={source} onTotal={reportTotal} onMove={(at, by) => void move(at, by)} onViewAll={viewAll} onOpen={setOpen} />)}
        {open && <LibraryItemDialog item={open} session={session} onClose={() => setOpen(null)} onReported={() => undefined} />}
    </main>
    return <main className="shell libraryPage" data-density={display.density}>
        {header}
        {sectionTabs}
        {sourceFilter}
        {error && <p role="alert" className="error">{error}</p>}
        {!loading && !error && items.length === 0 && <EmptyState title={search || source ? 'Nothing matches that.' : 'Nothing here yet.'}>{!(search || source) && <p>Items appear once a library has synced.</p>}</EmptyState>}
        {display.view === 'list'
            ? <ul className="libraryList" aria-label={view === 'grid' ? labelOf(type) : 'Search results'} aria-busy={loading}>{items.map(item => <li key={item.id}><LibraryRow item={item} onOpen={setOpen} /></li>)}</ul>
            : <ul className="coverRail libraryGrid" aria-label={view === 'grid' ? labelOf(type) : 'Search results'} aria-busy={loading}>{items.map(item => <li key={item.id}><LibraryCard item={item} onOpen={setOpen} /></li>)}</ul>}
        {loading && items.length === 0 && <Skeleton label="Loading library" />}{loading && items.length > 0 && <p role="status">Loading…</p>}
        {next && !loading && <div className="draftActions"><Button variant="secondary" onClick={() => void load(next)}>Show more</Button></div>}
        {open && <LibraryItemDialog item={open} session={session} onClose={() => setOpen(null)} onReported={() => void load(null)} />}
    </main>
}
