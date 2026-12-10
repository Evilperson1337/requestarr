import { useState, type RefObject } from 'react'
import type { MoviePreviewState } from '../api'
import { LibraryTags } from './LibraryTags'

// The pieces every request preview shares (reference movie-v4 and the per-type screens), so
// all six media types read the same way: where the title stands, then its synopsis.

export function RequestState({ preview, success, successRef, viewer }: { preview: MoviePreviewState; success: string; successRef: RefObject<HTMLSpanElement | null>; viewer: boolean }) {
    const available = preview.availability === 'available'
    return <section className={`movieState${available ? ' isAvailable' : preview.request ? ' isRequested' : ''}`} aria-label="Request and Availability">
        <span className="movieStateIcon" aria-hidden="true">{available ? '✓' : preview.request ? '↗' : '＋'}</span>
        <div className="movieStateCopy">
            <div className="movieStateHeading"><h3>{preview.request ? 'Requested' : available ? 'Available' : 'Not requested'}</h3><LibraryTags preview={preview} /></div>
            <p>{success || (preview.request ? `This shared request is ${preview.request.status}.` : available ? 'This title is available in your connected library.' : 'Request it so everyone knows you want it.')}</p>
            {preview.request && <p className="movieSubscription" role="status">{preview.request.subscribed ? 'Notifications On' : 'You are not subscribed to this Request.'}</p>}
            {viewer && !preview.request && <p>Your viewer role cannot create Requests. Ask an administrator to make you a requester.</p>}
            {success && <span ref={successRef} tabIndex={-1} className="sr-only" role="status">{success}</span>}
        </div>
    </section>
}

export function Synopsis({ text }: { text: string }) {
    const [expanded, setExpanded] = useState(false)
    return <section className="movieSynopsis" aria-label="Synopsis"><h3>Synopsis</h3>
        <p id="preview-synopsis-text" className={expanded ? 'expanded' : ''}>{text}</p>
        {text.length > 160 && <button className="movieSynopsisToggle" aria-controls="preview-synopsis-text" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? 'Read Less' : 'Read More'}</button>}
    </section>
}
