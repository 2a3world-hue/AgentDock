import {
  Activity,
  AlertCircle,
  Bot,
  Code2,
  FlaskConical,
  FolderKanban,
  LoaderCircle,
  Palette,
  ScanLine,
  Workflow,
} from 'lucide-react'
import type { AgentIcon } from '../shared/contracts'
import type { ReactNode } from 'react'
export const agentGlyph = {
  workflow: Workflow,
  code: Code2,
  palette: Palette,
  flask: FlaskConical,
  scan: ScanLine,
  bot: Bot,
}
export function AgentMark({ icon }: { icon: AgentIcon }) {
  const Icon = agentGlyph[icon] ?? Bot
  return (
    <span className={'agent-mark ' + icon}>
      <Icon size={17} />
    </span>
  )
}
export function Empty({
  title,
  children,
  icon = 'activity',
}: {
  title: string
  children?: ReactNode
  icon?: 'activity' | 'project' | 'bot'
}) {
  const Icon = icon === 'project' ? FolderKanban : icon === 'bot' ? Bot : Activity
  return (
    <div className="empty">
      <span className="empty-mark">
        <Icon size={19} />
      </span>
      <strong>{title}</strong>
      {children && <div>{children}</div>}
    </div>
  )
}
export function Loading() {
  return (
    <div className="load-state" role="status">
      <LoaderCircle className="spin" size={21} /> Loading workspace…
    </div>
  )
}
export function ErrorBox({ error, retry }: { error: string; retry?: () => void }) {
  return (
    <div className="error-box" role="alert">
      <AlertCircle size={16} />
      <span>{error}</span>
      {retry && <button onClick={retry}>Try again</button>}
    </div>
  )
}
export const time = (date: string) =>
  new Date(date).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
export const date = (value: string) =>
  new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
export function duration(seconds: number) {
  const s = Math.max(0, Math.floor(seconds))
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
}
