import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  Bot,
  Code2,
  FlaskConical,
  FolderOpen,
  LoaderCircle,
  Palette,
  ScanLine,
  Search,
  Workflow,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { AgentIcon } from '../../shared/contracts'
import type { WorkspaceProps } from '../workspace'
import './manage.css'

export const agentGlyphs: Record<AgentIcon, LucideIcon> = {
  workflow: Workflow,
  code: Code2,
  palette: Palette,
  flask: FlaskConical,
  scan: ScanLine,
  bot: Bot,
}
const readableDate = new Intl.DateTimeFormat('en', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})
const readableTime = new Intl.DateTimeFormat('en', {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})
export function dateLabel(value: string | null, time = false) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isFinite(+date) ? (time ? readableTime : readableDate).format(date) : '—'
}
export function stateLabel(value: string) {
  return value === 'WaitingApproval' ? 'Awaiting approval' : value
}
export function Status({ value }: { value: string }) {
  return (
    <span className={'mg-status mg-state-' + value.toLowerCase()}>
      <i />
      {stateLabel(value)}
    </span>
  )
}
export function AgentGlyph({ icon }: { icon: AgentIcon }) {
  const Icon = agentGlyphs[icon] || Bot
  return (
    <span className={'mg-glyph mg-glyph-' + icon}>
      <Icon size={21} strokeWidth={1.6} />
    </span>
  )
}
export function ErrorLine({ message }: { message: string }) {
  return message ? (
    <div role="alert" className="mg-error">
      <AlertCircle size={16} />
      <span>{message}</span>
    </div>
  ) : null
}
function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'The operation failed. Please try again.'
}
export function useMutation({ refresh, notify }: Pick<WorkspaceProps, 'refresh' | 'notify'>) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)
  async function run(request: () => Promise<unknown>, message: string, success?: () => void) {
    if (pending.current) return
    pending.current = true
    setError('')
    setBusy(true)
    try {
      await request()
      await refresh()
      notify(message)
      success?.()
    } catch (err) {
      setError(errorText(err))
    } finally {
      pending.current = false
      setBusy(false)
    }
  }
  return { busy, error, clear: () => setError(''), run }
}
export function PageHead({
  title,
  body,
  action,
}: {
  title: string
  body?: string
  action?: ReactNode
}) {
  return (
    <header className="mg-head">
      <div>
        <h1>{title}</h1>
        {body && <p>{body}</p>}
      </div>
      {action}
    </header>
  )
}
export function EmptyPanel({
  title,
  body,
  action,
  icon: Icon = FolderOpen,
}: {
  title: string
  body: string
  action?: ReactNode
  icon?: LucideIcon
}) {
  return (
    <section className="mg-empty">
      <span className="mg-empty-icon">
        <Icon size={25} strokeWidth={1.45} />
      </span>
      <h3>{title}</h3>
      <p>{body}</p>
      {action}
    </section>
  )
}
export function SearchBox({
  value,
  onChange,
  label,
}: {
  value: string
  onChange: (value: string) => void
  label: string
}) {
  return (
    <label className="mg-search">
      <Search size={15} />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}
export function BackLink({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="mg-back" onClick={onClick}>
      <ArrowLeft size={14} />
      {children}
    </button>
  )
}
export function Metadata({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="mg-meta">
      {items.map(({ label, value }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
export function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: ReactNode
}) {
  return (
    <label className="mg-field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  )
}
export function Modal({
  title,
  onClose,
  busy = false,
  children,
}: {
  title: string
  onClose: () => void
  busy?: boolean
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const headingId = useId()
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => {
      dialog?.close()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={headingId}
      className="mg-modal"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) onClose()
      }}
    >
      <div className="mg-modal-head">
        <h2 id={headingId}>{title}</h2>
        <button
          type="button"
          aria-label="Close dialog"
          className="mg-icon-btn"
          disabled={busy}
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export function FormActions({
  onCancel,
  busy,
  submit = 'Save changes',
  danger = false,
}: {
  onCancel: () => void
  busy: boolean
  submit?: string
  danger?: boolean
}) {
  return (
    <footer className="mg-form-actions">
      <button className="btn" type="button" disabled={busy} onClick={onCancel}>
        Cancel
      </button>
      <button className={danger ? 'btn mg-danger' : 'btn primary'} type="submit" disabled={busy}>
        {busy && <LoaderCircle size={14} className="mg-spin" />}
        {submit}
      </button>
    </footer>
  )
}
export function Confirm({
  title,
  body,
  label,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  title: string
  body: string
  label: string
  busy: boolean
  error: string
  onCancel: () => void
  onConfirm: () => void
}) {
  return (
    <Modal title={title} busy={busy} onClose={onCancel}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          onConfirm()
        }}
      >
        <div className="mg-form-body">
          <p className="mg-confirm-text">{body}</p>
          <ErrorLine message={error} />
        </div>
        <FormActions busy={busy} danger submit={label} onCancel={onCancel} />
      </form>
    </Modal>
  )
}
export function formValues(event: FormEvent<HTMLFormElement>) {
  event.preventDefault()
  return new FormData(event.currentTarget)
}
export function value(form: FormData, key: string) {
  return String(form.get(key) ?? '').trim()
}
