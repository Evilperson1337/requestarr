import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type LibraryItem, type LibraryPage as Page, type Session } from '../api'
import { LibraryItemDialog } from '../components/LibraryItemDialog'
import { useRailColumns } from '../components/useRailColumns'
import { useRailPaging } from '../components/useRailPaging'
import { EmptyState, ErrorState, Skeleton } from '../components/states/StateViews'
import { Button } from '../components/ui/Button'
import { Dialog } from '../components/ui/Dialog'

// Ticket 05: the Library opens on shelves, one per enabled media type, in the order
// the person chose. "View all" opens the grid for one type, with its search and filter.
const tabs = [['movie', 'Movies'], ['tv', 'TV'], ['album', 'Music'], ['game', 'Games'], ['audiobook', 'Audiobooks']] as const
type Shelf = (typeof tabs)[number][0]
const defaultShelfOrder: Shelf[] = ['movie', 'tv', 'game', 'album', 'audiobook']
const labelOf = (shelf: string) => tabs.find(([key]) => key === shelf)?.[1] ?? shelf
const sources = [['', 'All libraries'], ['plex', 'Plex'], ['jellyfin', 'Jellyfin'], ['navidrome', 'Navidrome'], ['romm', 'RomM'], ['audiobookshelf', 'Audiobookshelf']] as const
const cover = (type: string) => ['album', 'audiobook'].includes(type) ? ' square' : type === 'game' ? ' game' : ''
const sourceNames = (item: LibraryItem) => [...new Set(item.copies?.map(copy => copy.source) ?? [item.source])].join(' · ')

function LibraryCard({ item, onOpen }: { item: LibraryItem; onOpen: (item: LibraryItem) => void }) {
    return <button type="button" className="railCard libraryCard" onClick={() => onOpen(item)}>
        <span className={`railCover${cover(item.mediaType)}`}>
            {item.artworkUrl ? <img src={item.artworkUrl} alt="" loading="lazy" /> : <span className="railBlank" aria-hidden="true">{labelOf(item.mediaType)}</span>}
            {item.openIssues > 0 && <span className="railStatus status-denied" aria-hidden="true">{item.openIssues}</span>}
        </span>
        <span className="railTitle">{item.title}</span>
        <span className="railKind">{[item.year || '', item.detail || '', sourceNames(item)].filter(Boolean).join(' · ')}</span>
        {item.openIssues > 0 && <span className="sr-only">{item.openIssues} open {item.openIssues === 1 ? 'issue' : 'issues'}</span>}
    </button>
}

function LibraryLoadingCards({ label, list = false }: { label: string; list?: boolean }) {
    return <div className={`libraryLoadingCards${list ? ' asList' : ''}`} role="status" aria-busy="true" aria-label={label}>
        {Array.from({ length: list ? 6 : 10 }, (_, index) => <div className="libraryLoadingCard" key={index} aria-hidden="true">
            <span className="libraryLoadingArt" />
            <span className="libraryLoadingText"><i /><i /></span>
        </div>)}
    </div>
}

// One shelf: the first page of one type, a horizontal rail with scroll arrows, and the controls to move it.
// A page that carries no count (an older or partial answer) reads as unknown: no number is shown, never "undefined items".
const knownTotal = (page: { total?: unknown }) => typeof page.total === 'number' && Number.isFinite(page.total) ? page.total : null

function ShelfRow({ shelf, index, count, source, issuesOnly, reordering, cardWidth, onTotal, onMove, onViewAll, onOpen }: { shelf: Shelf; index: number; count: number; source: string; issuesOnly: boolean; reordering: boolean; cardWidth: number; onTotal: (shelf: Shelf, total: number) => void; onMove: (index: number, by: number) => void; onViewAll: (shelf: Shelf) => void; onOpen: (item: LibraryItem) => void }) {
    const [items, setItems] = useState<LibraryItem[] | null>(null)
    const [total, setTotal] = useState<number | null>(null)
    const [failed, setFailed] = useState(false)
    const [attempt, setAttempt] = useState(0)
    const label = labelOf(shelf)
    // The rail pages like Home's: one row of covers per page, moved by the side arrows or a swipe.
    const { ref: rail, columns } = useRailColumns<HTMLUListElement>(cardWidth)
    const { page, pages, go, range, swipe } = useRailPaging(items?.length ?? 0, columns, `${shelf}|${source}|${issuesOnly}|${attempt}`)
    useEffect(() => {
        const controller = new AbortController()
        setFailed(false); setItems(null); setTotal(null)
        const query = new URLSearchParams({ type: shelf, limit: '24' })
        if (source) query.set('source', source)
        if (issuesOnly) query.set('issuesOnly', 'true')
        api<Page>(`/library/items?${query}`, { cache: 'no-store', signal: controller.signal })
            .then(page => { if (!controller.signal.aborted) { setItems(page.items); const known = knownTotal(page); setTotal(known); if (known !== null) onTotal(shelf, known) } })
            .catch(() => { if (!controller.signal.aborted) setFailed(true) })
        return () => controller.abort()
    }, [shelf, attempt, source, issuesOnly])
    const countText = total === null ? '' : `${total} ${total === 1 ? 'item' : 'items'}`
    return <section className="recent shelf" aria-labelledby={`shelf-${shelf}`}>
        <div className="recentHeader shelfHead">
            <div className="shelfTitle">
                <h2 id={`shelf-${shelf}`}>{label}</h2>
                {countText && <span className="shelfCount">{countText}</span>}
                <Button variant="quiet" onClick={() => onViewAll(shelf)}>View All {label} ›</Button>
            </div>
            <div className="shelfActions">
                {reordering && <><Button variant="quiet" aria-label={`Move ${label} earlier`} disabled={index === 0} onClick={() => onMove(index, -1)}>Earlier</Button>
                <Button variant="quiet" aria-label={`Move ${label} later`} disabled={index === count - 1} onClick={() => onMove(index, 1)}>Later</Button></>}
            </div>
        </div>
        {failed && <div className="stateNotice" role="alert">Could not load the {label} shelf. <Button variant="secondary" onClick={() => setAttempt(value => value + 1)}>Try Again</Button></div>}
        {!failed && items === null && <LibraryLoadingCards label={`Loading ${label}`} />}
        {!failed && items !== null && items.length === 0 && <EmptyState title={issuesOnly ? `No ${label} with open issues.` : source ? `No ${label} from ${source}.` : `Nothing in ${label} yet.`} compact />}
        {!failed && items !== null && items.length > 0 && <div className="railWrap" {...swipe}>
            {pages > 1 && <button type="button" className="railArrow prev" aria-label={`Newer ${label}`} disabled={page === 0} onClick={() => go(page - 1)}>‹</button>}
            <ul ref={rail} className="coverRail libraryGrid" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }} aria-label={`${label} shelf`}>{items.slice(...range).map(item => <li key={item.id}><LibraryCard item={item} onOpen={onOpen} /></li>)}</ul>
            {pages > 1 && <button type="button" className="railArrow next" aria-label={`Older ${label}`} disabled={page === pages - 1} onClick={() => go(page + 1)}>›</button>}
        </div>}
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
            <span className="railKind">{[item.year || '', item.detail || '', sourceNames(item)].filter(Boolean).join(' · ')}</span>
        </span>
        {item.openIssues > 0 && <span className="libraryRowIssues">{item.openIssues} open {item.openIssues === 1 ? 'issue' : 'issues'}</span>}
    </button>
}

export function LibraryPage({ session }: { session: Session }) {
    const [display, setDisplay] = useState<Display>(readDisplay)
    const [displayOpen, setDisplayOpen] = useState(false)
    const [customizeOpen, setCustomizeOpen] = useState(false)
    const [shelfSaving, setShelfSaving] = useState(false)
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
    const [issuesOnly, setIssuesOnly] = useState(false)
    // How a listing is ordered (the API's sort). Shelves keep their own order.
    const [sort, setSort] = useState<LibrarySort>('added')
    useEffect(() => { if (source || issuesOnly) setFiltersOpen(true) }, [source, issuesOnly])
    const [items, setItems] = useState<LibraryItem[]>([])
    const [total, setTotal] = useState<number | null>(null)
    const [next, setNext] = useState<string | null>(null)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<unknown>(null)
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
    async function saveShelfOrder(next: Shelf[], success: string) {
        if (!shelves || shelfSaving) return
        const previous = shelves
        setShelfSaving(true); setShelves(next); setShelfMessage('')
        try {
            const saved = await api<{ libraryShelves: Shelf[] }>('/account/preferences', { method: 'PUT', body: JSON.stringify({ libraryShelves: next }) }, session.csrfToken)
            setShelves(saved.libraryShelves)
            setShelfMessage(success)
        } catch (e) {
            setShelves(previous)
            setShelfMessage(e instanceof Error ? `Could not save the order: ${e.message}` : 'Could not save the order.')
        } finally { setShelfSaving(false) }
    }
    async function moveShelf(index: number, by: number) {
        if (!shelves) return
        const target = index + by
        if (target < 0 || target >= shelves.length) return
        const next = [...shelves]
        ;[next[index], next[target]] = [next[target], next[index]]
        await saveShelfOrder(next, `${labelOf(next[target])} moved.`)
    }
    async function resetShelfOrder() {
        if (!shelves) return
        const defaults = defaultShelfOrder.filter(key => shelves.includes(key))
        await saveShelfOrder(defaults, 'Shelf order reset to default.')
    }
    useEffect(() => { const t = setTimeout(() => setSearch(draft.trim()), 300); return () => clearTimeout(t) }, [draft])
    const load = useCallback(async (cursor: string | null) => {
        const mine = ++generation.current
        setLoading(true); setError(null)
        // On All Media a search covers every type; a media type's grid searches that type.
        const params = new URLSearchParams({ type: view === 'grid' ? type : 'all', limit: '48' })
        if (search) params.set('q', search)
        if (source) params.set('source', source)
        if (issuesOnly) params.set('issuesOnly', 'true')
        if (sort !== 'added') params.set('sort', sort)
        if (cursor) params.set('cursor', cursor)
        try {
            const page = await api<Page>(`/library/items?${params}`, { cache: 'no-store' })
            if (mine !== generation.current) return
            setItems(current => cursor ? [...current, ...page.items] : page.items); setNext(page.nextCursor); setTotal(knownTotal(page))
        } catch (e) { if (mine === generation.current) setError(e) }
        finally { if (mine === generation.current) setLoading(false) }
    }, [type, search, source, issuesOnly, sort, view])
    // A grid loads its type; the All Media shelves load only when a search is typed, and then show the results.
    useEffect(() => { if (view === 'grid' || search) { setItems([]); setNext(null); void load(null) } }, [load, view, search])
    // "View all" opens one type's grid with a clear search; the library source filter stays as chosen.
    function viewAll(shelf: Shelf) { setType(shelf); setSearch(''); setDraft(''); setView('grid') }
    // Shelf totals, reported as each shelf loads, sum to the count in the header.
    const [totals, setTotals] = useState<Record<string, number>>({})
    useEffect(() => { setTotals({}) }, [source, issuesOnly])
    const reportTotal = useCallback((shelf: Shelf, value: number) => setTotals(current => ({ ...current, [shelf]: value })), [])
    const allShelvesCounted = Array.isArray(shelves) && shelves.every(shelf => shelf in totals)
    const headerCount = view === 'grid' || search ? total : allShelvesCounted ? (shelves as Shelf[]).reduce((sum, shelf) => sum + totals[shelf], 0) : null
    const sectionTabs = <div className="settingsTabs libraryTabs" role="group" aria-label="Library Sections">
        <button type="button" className="settingsTab" aria-pressed={view === 'shelves'} onClick={() => setView('shelves')}>All Media</button>
        {tabs.map(([key, label]) => <button key={key} type="button" className="settingsTab" aria-pressed={view === 'grid' && type === key} onClick={() => { setType(key); setView('grid') }}>{label}</button>)}
    </div>
    const header = <div className="libraryHead"><h1>Library</h1>{headerCount !== null && <span className="libraryCount">{headerCount} {headerCount === 1 ? 'item' : 'items'}</span>}</div>
    const activeFilterCount = Number(!!source) + Number(issuesOnly)
    const sortSelect = (id: string) => <><label className="sr-only" htmlFor={id}>Sort</label><select id={id} aria-label="Sort" value={sort} onChange={event => setSort(event.target.value as LibrarySort)}>{sortOptions.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></>
    const sourceFilter = <div className="libraryFilters">
        <>
            <label className="sr-only" htmlFor="library-search">Search the Library</label>
            <input id="library-search" type="search" placeholder="Search your library…" value={draft} onChange={event => setDraft(event.target.value)} maxLength={100} />
        </>
        <button type="button" className="button secondary filtersToggle" aria-expanded={filtersOpen} aria-controls="library-filter-panel" onClick={() => setFiltersOpen(value => !value)}><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M2 4h12M2 8h12M2 12h12M5 2v4M11 6v4M6 10v4" /></svg>Filters{activeFilterCount > 0 && <span className="filterCount" aria-hidden="true">{activeFilterCount}</span>}</button>
        <div id="library-filter-panel" className="libraryFilterPanel" hidden={!filtersOpen}>
            <label className="sr-only" htmlFor="library-source">Library</label>
            <select id="library-source" value={source} onChange={event => setSource(event.target.value)}>{sources.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
            <label className="libraryIssueFilter"><input type="checkbox" checked={issuesOnly} onChange={event => setIssuesOnly(event.target.checked)} /> Open Issues</label>
            {(view === 'grid' || search) && <div className="libraryMobileSort">{sortSelect('library-sort-mobile')}</div>}
            {activeFilterCount > 0 && <button type="button" className="button quiet" onClick={() => { setSource(''); setIssuesOnly(false) }}>Clear Filters</button>}
        </div>
        <div className="libraryToolbarEnd">
        {(view === 'grid' || search) && <div className="libraryDesktopSort">{sortSelect('library-sort')}</div>}
        <div className="displayMenuWrap" ref={displayWrap} onKeyDown={event => { if (event.key === 'Escape' && displayOpen) { event.stopPropagation(); setDisplayOpen(false) } }}>
            <button type="button" className="button secondary" aria-expanded={displayOpen} aria-controls="library-display" onClick={() => setDisplayOpen(value => !value)}>Display <span aria-hidden="true">▾</span></button>
            <div id="library-display" className="displayMenu" hidden={!displayOpen}>
                <fieldset><legend>View</legend>
                    <button type="button" className="settingsTab" aria-pressed={display.view === 'grid'} onClick={() => setDisplay(current => ({ ...current, view: 'grid' }))}>Grid</button>
                    <button type="button" className="settingsTab" aria-pressed={display.view === 'list'} onClick={() => setDisplay(current => ({ ...current, view: 'list' }))}>List</button>
                </fieldset>
                <fieldset><legend>Artwork Density</legend>
                    <button type="button" className="settingsTab" aria-pressed={display.density === 'standard'} onClick={() => setDisplay(current => ({ ...current, density: 'standard' }))}>Standard</button>
                    <button type="button" className="settingsTab" aria-pressed={display.density === 'compact'} onClick={() => setDisplay(current => ({ ...current, density: 'compact' }))}>Compact</button>
                </fieldset>
        <button type="button" className="button quiet" onClick={() => { setDisplayOpen(false); setView('shelves'); setSearch(''); setDraft(''); setCustomizeOpen(true) }}>Customize Layout</button>
            </div>
        </div>
        </div>
    </div>

    if (shelvesError) return <main className="shell libraryPage"><h1>Library</h1><ErrorState error={shelvesError} onRetry={() => void loadShelves()} /></main>
    if (view === 'shelves' && !search) return <main className="shell libraryPage" data-density={display.density}>
        {header}
        {sectionTabs}
        {sourceFilter}
        {!shelves && <Skeleton label="Loading your shelves" />}
        {shelves && shelves.length === 0 && <EmptyState title="Nothing Here Yet.">{<p>Items appear once a library has synced.</p>}</EmptyState>}
        {shelfMessage && <p role="status">{shelfMessage}</p>}
        {shelves && shelves.map((shelf, index) => <ShelfRow key={shelf} shelf={shelf} index={index} count={shelves.length} source={source} issuesOnly={issuesOnly} reordering={false} cardWidth={display.density === 'compact' ? 128 : 168}onTotal={reportTotal} onMove={(at, by) => void moveShelf(at, by)} onViewAll={viewAll} onOpen={setOpen} />)}
        {customizeOpen && shelves && <Dialog labelledBy="library-layout-title" onClose={() => setCustomizeOpen(false)} className="libraryCustomize">
            <h2 id="library-layout-title">Customize Library Layout</h2>
            <p className="libraryCustomizeIntro">Move shelves into the order you want. Your changes are saved to your account.</p>
            <ol className="libraryCustomizeList" aria-label="Shelf Order">
                {shelves.map((shelf, index) => <li key={shelf}>
                    <span className="libraryCustomizeGrip" aria-hidden="true">⠿</span>
                    <span className="libraryCustomizeName"><strong>{labelOf(shelf)}</strong><small>{shelf in totals ? `${totals[shelf]} ${totals[shelf] === 1 ? 'item' : 'items'}` : 'Item count loading'}</small></span>
                    <div className="libraryCustomizeMoves">
                        <button className="button secondary" type="button" aria-label={`Move ${labelOf(shelf)} earlier`} disabled={shelfSaving || index === 0} onClick={() => void moveShelf(index, -1)}>↑</button>
                        <button className="button secondary" type="button" aria-label={`Move ${labelOf(shelf)} later`} disabled={shelfSaving || index === shelves.length - 1} onClick={() => void moveShelf(index, 1)}>↓</button>
                    </div>
                </li>)}
            </ol>
            {shelfMessage && <p className="libraryCustomizeStatus" role="status">{shelfMessage}</p>}
            <div className="libraryCustomizeFooter"><button className="button secondary" type="button" disabled={shelfSaving} onClick={() => void resetShelfOrder()}>Reset to Default</button><button className="button" type="button" onClick={() => setCustomizeOpen(false)}>Done</button></div>
        </Dialog>}
        {open && <LibraryItemDialog item={open} session={session} onClose={() => setOpen(null)} onReported={() => undefined} />}
    </main>
    return <main className="shell libraryPage" data-density={display.density}>
        {header}
        {sectionTabs}
        {sourceFilter}
        {error !== null && <ErrorState error={error} onRetry={() => void load(null)} what="Library items" />}
        {!loading && !error && items.length === 0 && <EmptyState title={search ? `No titles match “${search}”.` : activeFilterCount ? 'Nothing matches these filters.' : 'Nothing here yet.'}>
            {search || activeFilterCount ? <div className="libraryEmptyActions">{search && <p>Try a different title or clear the search.</p>}{activeFilterCount > 0 && <button type="button" className="button secondary" onClick={() => { setSource(''); setIssuesOnly(false) }}>Clear Filters</button>}{search && <button type="button" className="button quiet" onClick={() => { setDraft(''); setSearch('') }}>Clear Search</button>}</div> : <p>Items appear once a library has synced.</p>}
        </EmptyState>}
        {display.view === 'list'
            ? <ul className="libraryList" aria-label={view === 'grid' ? labelOf(type) : 'Search Results'} aria-busy={loading}>{items.map(item => <li key={item.id}><LibraryRow item={item} onOpen={setOpen} /></li>)}</ul>
            : <ul className="coverRail libraryGrid" aria-label={view === 'grid' ? labelOf(type) : 'Search Results'} aria-busy={loading}>{items.map(item => <li key={item.id}><LibraryCard item={item} onOpen={setOpen} /></li>)}</ul>}
        {loading && items.length === 0 && <LibraryLoadingCards label="Loading library" list={display.view === 'list'} />}{loading && items.length > 0 && <p role="status">Loading more titles…</p>}
        {next && !loading && <div className="draftActions"><Button variant="secondary" onClick={() => void load(next)}>Show More</Button></div>}
        {open && <LibraryItemDialog item={open} session={session} onClose={() => setOpen(null)} onReported={() => void load(null)} />}
    </main>
}
