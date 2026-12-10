import type { RecentLibraryItem, RequestItem } from '../api'
import { followLink } from '../navigation'
import { useRailColumns } from './useRailColumns'
import { useRailPaging } from './useRailPaging'

const kinds: Record<string, string> = { movie: 'Movie', tv: 'TV', game: 'Game', album: 'Album', song: 'Song', audiobook: 'Audiobook' }
const statusLabels: Record<RequestItem['Status'], string> = { requested: 'Requested', approved: 'Approved', available: 'Available', denied: 'Denied', cancelled: 'Cancelled' }

// A row of request covers: artwork, the status on its corner, the media type on the other, then title.
export function RequestRail({ items }: { items: RequestItem[] }) {
    const { ref, columns } = useRailColumns<HTMLUListElement>()
    return <ul ref={ref} className="coverRail" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>{items.slice(0, columns).map(req => <li key={req.ID}>
        <a className="railCard" href={`/requests?requestId=${encodeURIComponent(req.ID)}`} onClick={followLink}>
            <span className={`railCover${req.ArtworkKind === 'square' ? ' square' : ''}`}>
                {req.ArtworkURL ? <img src={req.ArtworkURL} alt={`Artwork for ${req.Title}`} loading="lazy" /> : <span className="railBlank" aria-hidden="true">{kinds[req.MediaType] ?? req.MediaType}</span>}
                <span className={`railStatus status-${req.Status}`}>{statusLabels[req.Status]}</span>
                <span className="railOpen" aria-hidden="true">View Request</span>
            </span>
            <span className="railTitle">{req.Title}</span>
            <span className="railKind">{kinds[req.MediaType] ?? req.MediaType}</span>
        </a>
    </li>)}</ul>
}

// Your latest requests as compact cards (reference v5): small cover, title, type and status.
export function RecentRequests({ items }: { items: RequestItem[] }) {
    return <ul className="recentCards">{items.slice(0, 3).map(req => <li key={req.ID}>
        <a href={`/requests?requestId=${encodeURIComponent(req.ID)}`} onClick={followLink}>
            {req.ArtworkURL ? <img src={req.ArtworkURL} alt={`Artwork for ${req.Title}`} loading="lazy" /> : <span className="recentBlank" aria-hidden="true" />}
            <span><strong>{req.Title}</strong><span>{kinds[req.MediaType] ?? req.MediaType}</span><span className={`recentStatus ${req.Status}`}>{statusLabels[req.Status]}</span></span>
        </a>
    </li>)}</ul>
}

// What the libraries recently gained: covers from the library itself, each opening that item as in the Library.
export function LibraryRail({ items, label, onOpen }: { items: RecentLibraryItem[]; label: string; onOpen: (item: RecentLibraryItem) => void }) {
    const { ref, columns } = useRailColumns<HTMLUListElement>()
    const { page, pages, go, range, swipe } = useRailPaging(items.length, columns, '')
    return <div className="railWrap" {...swipe}>
        {pages > 1 && <button type="button" className="railArrow prev" aria-label={`Newer ${label}`} disabled={page === 0} onClick={() => go(page - 1)}>‹</button>}
        <ul ref={ref} className="coverRail" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>{items.slice(...range).map(item => <li key={item.id}>
            <button type="button" className="railCard libraryCard" onClick={() => onOpen(item)}>
                <span className={`railCover${item.mediaType === 'album' || item.mediaType === 'audiobook' ? ' square' : item.mediaType === 'game' ? ' game' : ''}`}>
                    {item.artworkUrl ? <img src={item.artworkUrl} alt={`Cover for ${item.title}`} loading="lazy" /> : <span className="railBlank" aria-hidden="true">{kinds[item.mediaType] ?? item.mediaType}</span>}
                </span>
                <span className="railTitle">{item.title}</span>
                <span className="railKind">{[kinds[item.mediaType] ?? item.mediaType, item.year || '', item.detail || '', item.source].filter(Boolean).join(' · ')}</span>
            </button>
        </li>)}</ul>
        {pages > 1 && <button type="button" className="railArrow next" aria-label={`Older ${label}`} disabled={page === pages - 1} onClick={() => go(page + 1)}>›</button>}
    </div>
}
