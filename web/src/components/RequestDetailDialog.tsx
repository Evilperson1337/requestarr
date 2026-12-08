import { useEffect, useRef, useState } from 'react'
import type { RequestItem } from '../api'
import { Dialog } from './ui/Dialog'
import { RequestCover } from './RequestCover'

const mediaNames: Record<string, string> = { movie: 'Movie', tv: 'TV', album: 'Album', song: 'Song', game: 'Game', audiobook: 'Audiobook' }
const statusLabels: Record<RequestItem['Status'], string> = { requested: 'Requested', approved: 'Approved', available: 'Available', denied: 'Denied', cancelled: 'Cancelled' }

export function RequestDetailDialog({ request, busy, error, canManage, onClose, onSubscription, onTransition }: { request: RequestItem; busy: boolean; error: string; canManage: boolean; onClose: () => void; onSubscription: () => void; onTransition: (status: 'approved' | 'denied' | 'cancelled') => void }) {
    const [pendingStatus, setPendingStatus] = useState<'approved' | 'denied' | 'cancelled' | null>(null)
    const confirmButton = useRef<HTMLButtonElement>(null)
    const actionTrigger = useRef<HTMLButtonElement | null>(null)
    useEffect(() => { if (pendingStatus) confirmButton.current?.focus() }, [pendingStatus])
    const selection = request.selection
    const parts = [
        ...(selection?.seasons ?? []).map(season => season === 0 ? 'Specials' : `Season ${season}`),
        ...(selection?.episodes ?? []).map(episode => `Season ${episode.season}, episode ${episode.episode}`),
        ...(selection?.tracks ?? []).map(track => track.title),
    ]
    const availability = request.availability === 'available' ? 'Available' : request.availability === 'missing' ? 'Not Yet Available' : 'Unknown'
    const canFollow = request.Status === 'requested' || request.Status === 'approved'
    const canManageRequest = canManage && canFollow
    return <Dialog labelledBy="request-detail-title" size="media" className="requestDetail" onClose={onClose}>
        <header className="requestDetailHeader"><div className="requestDetailCover"><RequestCover req={request} /></div><div>
            <p className="requestDetailEyebrow">Request Details / {mediaNames[request.MediaType] ?? request.MediaType}</p>
            <h2 id="request-detail-title">{request.Title}</h2>
            <p>{mediaNames[request.MediaType] ?? request.MediaType} · Shared Request</p>
            <p>Requested {new Date(request.CreatedAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}</p>
        </div></header>
        <div className="requestDetailFacts"><div>Request Status<span className={`badge status-${request.Status}`}>{statusLabels[request.Status]}</span></div><div>Library Availability<strong className={`requestDetailAvailability ${request.availability}`}>{availability}</strong></div><div>Notifications<strong className="requestDetailNotifications"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15zM10 21h4" /></svg>{request.subscribed ? 'Subscribed' : 'Not Subscribed'}</strong></div></div>
        <div className="requestDetailBody"><section><h3>Requested Content</h3>
            {parts.length ? <ul className="requestDetailParts">{parts.map((part, index) => <li key={`${part}-${index}`}>{part}</li>)}</ul> : <p>Entire {request.MediaType === 'tv' ? 'series' : mediaNames[request.MediaType]?.toLowerCase() ?? 'item'}</p>}
            {request.MediaType === 'game' && <p>Platforms: {request.Platforms?.any ? 'Any' : request.Platforms?.platformKeys?.map(key => request.CatalogPlatforms?.find(platform => platform.key === key)?.name ?? key).join(', ') || 'Not specified'}</p>}
            {request.Note && <><h3>Request Note</h3><p>{request.Note}</p></>}
        </section><section><h3>Availability Details</h3><p>{request.availability === 'available' ? 'The requested selection is confirmed in the library.' : request.availability === 'missing' ? 'The full requested selection has not been confirmed in the library.' : 'Library Availability has not been confirmed.'}</p><h3>Notifications</h3><p>{request.subscribed ? 'You will receive updates when the requested content becomes available.' : 'Follow this request to receive availability updates.'}</p>
            {canManageRequest && <div className="requestDetailManage"><h3>Manage Request</h3>{request.Status === 'requested' && <><button className="button secondary" type="button" disabled={busy} onClick={event => { actionTrigger.current = event.currentTarget; setPendingStatus('approved') }}>Approve</button><button className="button secondary" type="button" disabled={busy} onClick={event => { actionTrigger.current = event.currentTarget; setPendingStatus('denied') }}>Deny</button></>}<button className="button secondary" type="button" disabled={busy} onClick={event => { actionTrigger.current = event.currentTarget; setPendingStatus('cancelled') }}>Cancel Request</button></div>}
        </section></div>
        {pendingStatus && <div className="requestDetailConfirm" role="group" aria-label="Confirm Request Status Change"><strong>Change Request Status to {statusLabels[pendingStatus]}?</strong><div><button ref={confirmButton} className="button" type="button" disabled={busy} onClick={() => { const status = pendingStatus; setPendingStatus(null); onTransition(status) }}>Confirm</button><button className="button secondary" type="button" disabled={busy} onClick={() => { setPendingStatus(null); requestAnimationFrame(() => actionTrigger.current?.focus()) }}>Go Back</button></div></div>}
        {error && <p role="alert" className="error">{error}</p>}
        <footer className="requestDetailFooter"><span className="requestDetailFooterNote">Shared Request</span>{(request.subscribed || canFollow) && <button className="button secondary" type="button" disabled={busy} onClick={onSubscription}>{request.subscribed ? 'Leave Request' : 'Notify Me'}</button>}<button className="button" type="button" onClick={onClose}>Done</button></footer>
    </Dialog>
}
