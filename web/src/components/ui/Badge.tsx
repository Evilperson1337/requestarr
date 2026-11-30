import type { HTMLAttributes } from 'react'

// A short status label. The tone is a colour cue only; the words carry the meaning.
export type BadgeTone = 'neutral' | 'positive' | 'warning' | 'negative' | 'info'

export function Badge({ tone = 'neutral', className = '', ...rest }: HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
    return <span className={`badge tone-${tone}${className ? ' ' + className : ''}`} {...rest} />
}
