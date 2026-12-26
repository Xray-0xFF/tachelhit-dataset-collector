import { AlertCircle, CheckCircle2, Info, LoaderCircle } from 'lucide-react'
import { createContext, useContext, useId, type ButtonHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes, type InputHTMLAttributes } from 'react'
import { Link, type LinkProps } from 'react-router'

type Look = 'primary' | 'ink' | 'secondary' | 'quiet' | 'danger' | 'light'
const looks: Record<Look, string> = {
  primary: 'bg-teal text-white hover:bg-teal-dark',
  ink: 'bg-ink text-white hover:bg-teal-dark',
  secondary: 'border border-field bg-white text-ink hover:border-ink hover:bg-mist',
  quiet: 'text-teal-dark underline-offset-4 hover:underline',
  light: 'text-white underline-offset-4 hover:underline',
  danger: 'border border-clay bg-white text-clay hover:bg-clay-soft',
}
const base = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 py-2 text-base font-semibold leading-snug transition-colors active:translate-y-px disabled:opacity-55'

export function Button({ look = 'primary', busy, className = '', children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { look?: Look; busy?: boolean }) {
  return (
    <button type="button" {...rest} disabled={rest.disabled || busy} className={`${base} ${looks[look]} ${className}`}>
      {busy && <LoaderCircle aria-hidden className="size-4 animate-spin" />}
      {children}
    </button>
  )
}
export function ButtonLink({ look = 'primary', className = '', ...rest }: LinkProps & { look?: Look }) {
  return <Link {...rest} className={`${base} ${looks[look]} ${className}`} />
}

export function Notice({ tone = 'info', children, action }: { tone?: 'info' | 'error' | 'success' | 'warning'; children: ReactNode; action?: ReactNode }) {
  const style = { info: 'border-ink bg-mist text-body', error: 'border-clay bg-clay-soft text-clay', success: 'border-teal bg-teal-soft text-teal-dark', warning: 'border-sun bg-sun-soft text-amber' }[tone]
  const Icon = { info: Info, error: AlertCircle, success: CheckCircle2, warning: AlertCircle }[tone]
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`flex flex-wrap items-center gap-x-3 gap-y-2 border-s-4 px-4 py-3 ${style}`}>
      <Icon aria-hidden className="size-5 shrink-0" />
      <div className="min-w-0 flex-1 basis-52">{children}</div>
      {action}
    </div>
  )
}

export function Loading({ label }: { label: string }) {
  return (
    <p role="status" className="flex items-center justify-center gap-2 py-16 text-muted">
      <LoaderCircle aria-hidden className="size-5 animate-spin" /> {label}
    </p>
  )
}

const FieldContext = createContext<{ id: string; describedBy?: string; invalid: boolean } | null>(null)

export function Field({ label, tag, help, error, hideLabel, children }: { label: ReactNode; hideLabel?: boolean; tag?: string; help?: ReactNode; error?: string | null; children: ReactNode }) {
  const id = useId()
  const described = [help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(' ') || undefined
  return (
    <div data-invalid={error ? '' : undefined}>
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'mb-1.5 block font-semibold text-ink'}>
        {label} {tag && <span className="text-sm font-normal text-muted">({tag})</span>}
      </label>
      {help && <p id={`${id}-help`} className="mb-2 text-sm text-muted">{help}</p>}
      <FieldContext.Provider value={{ id, describedBy: described, invalid: Boolean(error) }}>{children}</FieldContext.Provider>
      {error && <p id={`${id}-error`} className="mt-1.5 text-sm font-medium text-clay">{error}</p>}
    </div>
  )
}
function useField() {
  const f = useContext(FieldContext)
  return f ? { id: f.id, 'aria-describedby': f.describedBy, 'aria-invalid': f.invalid || undefined } : {}
}
export const Input = ({ className = '', ...p }: InputHTMLAttributes<HTMLInputElement>) => <input {...useField()} {...p} className={`field min-h-11 ${className}`} />
export const Select = ({ className = '', ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select {...useField()} {...p} className={`field min-h-11 ${className}`} />
export const TextArea = ({ className = '', ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={3} {...useField()} {...p} className={`field leading-loose ${className}`} />

/** Arabic catalog text, laid out right to left inside any interface language. */
export function Ar({ children, className = '', as: Tag = 'span' }: { children: ReactNode; className?: string; as?: 'span' | 'p' | 'h1' | 'h2' }) {
  return <Tag lang="ar" dir="rtl" className={className}>{children}</Tag>
}

export function Choice<V extends string>({ legend, name, value, options, onChange }: { legend: string; name: string; value: V; options: { value: V; label: ReactNode }[]; onChange: (v: V) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 font-semibold text-ink">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.value} className="flex min-h-11 items-center rounded-md border border-field bg-white px-3.5 py-1.5 text-ink transition-colors hover:border-ink has-checked:border-teal has-checked:bg-teal has-checked:font-medium has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-teal">
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="sr-only" />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
