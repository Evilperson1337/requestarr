import type { ReactNode } from 'react'

// A message that stays on the page. The caller decides the live-region role: an
// error that someone must act on is role="alert"; a status that changed is role="status".
// A notice with no role is plain text.
export type NoticeTone = 'info' | 'success' | 'warning' | 'error'

export function Notice({ tone = 'info', role, title, children }: { tone?: NoticeTone; role?: 'alert' | 'status'; title?: ReactNode; children: ReactNode }) {
    return <div className={`notice tone-${tone}`} role={role}>
        {title && <p className="noticeTitle">{title}</p>}
        <div className="noticeBody">{children}</div>
    </div>
}
