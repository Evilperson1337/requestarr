import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, type Session } from '../api'
import { EmptyState, Skeleton } from '../components/states/StateViews'
import { Button } from '../components/ui/Button'

type Category = 'availability' | 'requests' | 'issues' | 'other'
type InboxItem = { id: string; title: string; body: string; link?: string | null; category: Category; artwork?: { url: string; kind: 'poster' | 'square' } | null; createdAt: string; readAt?: string | null }
type Filter = 'all' | 'unread'
// The category chips (reference notifications-v3). '' is every category.
const categories: [Category | '', string][] = [['', 'All activity'], ['availability', 'Availability'], ['requests', 'Requests'], ['issues', 'Issues'], ['other', 'Other']]
// What the link says it opens (reference notifications-v3): a request, an issue, a settings page, or the item.
const ctaLabel = (link: string) => link.startsWith('/requests') ? 'View Request' : link.startsWith('/issues') ? 'View Issue' : link.startsWith('/settings') ? 'View Settings' : 'View Item'
const categoryName = (category: Category) => categories.find(([key]) => key === category)?.[1] ?? 'Other'
type DateGroup = 'Today' | 'Yesterday' | 'Earlier'
const groupOrder: DateGroup[] = ['Today', 'Yesterday', 'Earlier']

// What the empty list says: the chosen category and view, in words.
const emptyTitle = (category: Category | '', filter: Filter) => {
    const qualifier = [category ? categoryName(category).toLowerCase() : '', filter === 'unread' ? 'unread' : ''].filter(Boolean)
    return qualifier.length > 0 ? `No ${qualifier.join(' ')} notifications.` : 'No notifications.'
}

// When a notice arrived, in the words a reader uses: "12 minutes ago", "3 hours ago" on the same day,
// then the date. The exact time is in the tooltip. A time in the future (a clock that is ahead) reads as just now.
export function relativeTime(iso: string, now: Date): string {
    const then = new Date(iso)
    const seconds = Math.floor((now.getTime() - then.getTime()) / 1000)
    if (seconds < 60) return 'Just now'
    const minutes = Math.floor(seconds / 60)
    if (minutes < 60) return minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`
    const hours = Math.floor(minutes / 60)
    if (dayKey(then) === dayKey(now)) return hours === 1 ? '1 hour ago' : `${hours} hours ago`
    return then.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: then.getFullYear() === now.getFullYear() ? undefined : 'numeric' })
}

// Local calendar day of an instant, as a comparable key.
const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`

// Today, Yesterday or Earlier, by the reader's local calendar day.
export function dateGroup(iso: string, now: Date): DateGroup {
    const yesterday = new Date(now)
    yesterday.setDate(yesterday.getDate() - 1)
    const day = dayKey(new Date(iso))
    if (day === dayKey(now)) return 'Today'
    if (day === dayKey(yesterday)) return 'Yesterday'
    return 'Earlier'
}

// Ticket 09: the inbox, newest first, with All and Unread views. The unread view is
// the server's full unread list, not just the newest page. Links open only inside the app.
export function NotificationsPage({ session, onChanged }: { session: Session; onChanged?: () => void }) {
    const [filter, setFilter] = useState<Filter>('all')
    const [category, setCategory] = useState<Category | ''>('')
    const [items, setItems] = useState<InboxItem[] | null>(null)
    const [error, setError] = useState('')
    const [notice, setNotice] = useState('')
    const [busy, setBusy] = useState(false)
    // The exact unread count across the whole inbox, not just the entries listed here.
    const [unread, setUnread] = useState<number | null>(null)
    // The server time of the latest listing. Mark All Read is bounded by it, so an entry that arrives
    // after the list was shown stays unread.
    const listedAt = useRef<string | null>(null)
    const load = useCallback((which: Filter) => {
        setItems(null); setError('')
        return api<{ items: InboxItem[]; asOf: string }>(`/notifications?filter=${which}`, { cache: 'no-store' })
            .then(result => { listedAt.current = result.asOf; setItems(result.items) })
            .catch(() => { setItems([]); setError('Could not load notifications') })
    }, [])
    const countUnread = useCallback(() => {
        api<{ unread: number }>('/notifications/summary', { cache: 'no-store' }).then(result => setUnread(Number(result.unread) || 0)).catch(() => undefined)
    }, [])
    useEffect(() => { void load(filter) }, [filter, load])
    useEffect(() => { countUnread() }, [countUnread])
    // Entries of the chosen category, grouped by the day they arrived, newest first within each group.
    // The chips filter the loaded list; the unread count and Mark All Read still cover the whole inbox.
    const shown = useMemo(() => (items ?? []).filter(item => !category || item.category === category), [items, category])
    const groups = useMemo(() => {
        const now = new Date()
        const byGroup = new Map<DateGroup, InboxItem[]>()
        for (const item of shown) {
            const group = dateGroup(item.createdAt, now)
            byGroup.set(group, [...(byGroup.get(group) ?? []), item])
        }
        return groupOrder.filter(group => byGroup.has(group)).map(group => [group, byGroup.get(group)!] as const)
    }, [shown])
    const unreadShown = !!items?.some(item => !item.readAt)
    async function markRead(id: string) {
        try {
            await api<void>(`/notifications/${id}/read`, { method: 'POST' }, session.csrfToken)
            // In the unread view a read entry leaves the list; in All it stays, marked read.
            setItems(current => current && (filter === 'unread' ? current.filter(item => item.id !== id) : current.map(item => item.id === id ? { ...item, readAt: new Date().toISOString() } : item)))
            countUnread()
            onChanged?.()
        } catch { setError('Could not update notification') }
    }
    async function markAll() {
        setBusy(true); setError(''); setNotice('')
        try {
            const result = await api<{ marked: number }>('/notifications/read-all', { method: 'POST', body: JSON.stringify(listedAt.current ? { asOf: listedAt.current } : {}) }, session.csrfToken)
            setNotice(result.marked === 0 ? 'Nothing was unread.' : `${result.marked} marked read.`)
            setItems(current => current && (filter === 'unread' ? [] : current.map(item => ({ ...item, readAt: item.readAt ?? new Date().toISOString() }))))
            countUnread()
            onChanged?.()
        } catch { setError('Could not mark notifications read') }
        finally { setBusy(false) }
    }
    return <main className="shell"><section className="feed">
        <h1>Notifications</h1>
        <p className="fieldHelp">Updates on your requests, library and reported issues.</p>
        <div className="row" role="group" aria-label="Show">
            <Button variant={filter === 'all' ? 'primary' : 'secondary'} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All Notifications</Button>
            <Button variant={filter === 'unread' ? 'primary' : 'secondary'} aria-pressed={filter === 'unread'} onClick={() => setFilter('unread')}>{unread === null ? 'Unread' : `Unread (${unread})`}</Button>
            <Button variant="secondary" onClick={() => void markAll()} disabled={busy || items === null || !unreadShown}>Mark All Read</Button>
        </div>
        <div className="row" role="group" aria-label="Category">
            {categories.map(([key, label]) => <Button key={key || 'all'} variant={category === key ? 'primary' : 'secondary'} aria-pressed={category === key} onClick={() => setCategory(key)}>{label}</Button>)}
        </div>
        {error && <p role="alert" className="error">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {items === null && <Skeleton label="Loading notifications" />}
        {items !== null && items.length === 0 && !error && (filter === 'unread' ? <EmptyState title="No unread notifications." /> : <EmptyState title="No notifications yet." />)}
        {items !== null && items.length > 0 && shown.length === 0 && <EmptyState title={emptyTitle(category, filter)} />}
        {items !== null && groups.map(([group, list]) => <section key={group} className="feedGroup" aria-labelledby={`feed-${group.toLowerCase()}`}>
            <h2 id={`feed-${group.toLowerCase()}`} className="feedGroupTitle">{group}</h2>
            <ul className="feedList">{list.map(item => <li key={item.id} className={item.readAt ? 'read' : 'unread'}>
                <div className="feedArt">{item.artwork
                    ? <img src={item.artwork.url} alt="" loading="lazy" className={item.artwork.kind === 'square' ? 'square' : 'poster'} />
                    : <span className="feedArtBlank" aria-hidden="true" />}</div>
                <div className="feedBody">
                    <span className="feedCategory">{categoryName(item.category)}</span>
                    <strong>{item.title}</strong>
                    <p>{item.body}</p>
                </div>
                {!item.readAt && <Button variant="secondary" onClick={() => void markRead(item.id)}>Mark Read</Button>}
                {/* The link and the time sit in their own column on the right (reference notifications-v3). */}
                <div className="feedAside">
                    {item.link && item.link.startsWith('/') && !item.link.startsWith('//') && <a href={item.link} aria-label={`${ctaLabel(item.link)}: ${item.title}`}>{ctaLabel(item.link)} ›</a>}
                    <time dateTime={item.createdAt} title={new Date(item.createdAt).toLocaleString()}>{relativeTime(item.createdAt, new Date())}</time>
                </div>
            </li>)}</ul>
        </section>)}
    </section></main>
}
