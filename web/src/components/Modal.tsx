import type { ReactNode } from 'react'
import { Dialog } from './ui/Dialog'

// The library item dialog at the compact 640px size. Focus, Escape and scroll lock come from Dialog.
export function Modal({ labelledBy, onClose, className = '', children }: { labelledBy: string; onClose: () => void; className?: string; children: ReactNode }) {
    return <Dialog labelledBy={labelledBy} size="compact" className={`libModal ${className}`} onClose={onClose}>{children}</Dialog>
}
