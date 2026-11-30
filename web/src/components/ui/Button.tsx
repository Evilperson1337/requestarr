import { forwardRef, type ButtonHTMLAttributes } from 'react'

// The one button. Primary is the champagne action; secondary and quiet are the
// neutral and text-only alternatives. A button defaults to type="button" so it never
// submits a form by accident.
export type ButtonVariant = 'primary' | 'secondary' | 'quiet'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }

export const Button = forwardRef<HTMLButtonElement, Props>(function Button({ variant = 'primary', className = '', type = 'button', ...rest }, ref) {
    const classes = ['button', variant === 'primary' ? '' : variant, className].filter(Boolean).join(' ')
    return <button ref={ref} type={type} className={classes} {...rest} />
})
