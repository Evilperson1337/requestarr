import { useId, type ReactNode } from 'react'

// One settings concern: its name and what it is on the left, its controls on the right.
// A wide section stacks its name above a panel that uses the full width, for work that needs room (the Matches split).
export function SettingsSection({ title, description, headingId, wide, children }: { title: string; description?: ReactNode; headingId?: string; wide?: boolean; children: ReactNode }) {
    const generated = useId()
    const id = headingId ?? generated
    return <section className={wide ? 'setting settingWide' : 'setting'} aria-labelledby={id}>
        <div className="settingLabel"><h2 id={id}>{title}</h2>{description && <p>{description}</p>}</div>
        <div className="settingPanel">{children}</div>
    </section>
}
