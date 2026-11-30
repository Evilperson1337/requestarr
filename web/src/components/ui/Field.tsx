import { useId, type ReactNode } from 'react'

// A labelled control with optional help and error text. The control receives the
// ids it needs through the render prop, so the label, help and error are always
// associated with it.
export type FieldControl = { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true }

export function Field({ label, help, error, children }: { label: ReactNode; help?: ReactNode; error?: ReactNode; children: (control: FieldControl) => ReactNode }) {
    const id = useId()
    const helpId = `${id}-help`
    const errorId = `${id}-error`
    const describedBy = [help ? helpId : '', error ? errorId : ''].filter(Boolean).join(' ') || undefined
    return <div className="field">
        <label htmlFor={id}>{label}</label>
        {children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })}
        {help && <p id={helpId} className="fieldHelp">{help}</p>}
        {error && <p id={errorId} className="error">{error}</p>}
    </div>
}
