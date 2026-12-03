import { useState } from 'react'
import {
  Activity as Pulse,
  ArrowDownLeft,
  Bot,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  FolderKanban,
  Radio,
  Search,
} from 'lucide-react'
import type { WorkspaceProps } from './workspace'
import { date, Empty, time } from './ui'
export function Activity({ data, query, navigate }: WorkspaceProps) {
  const [type, setType] = useState('')
  const [project, setProject] = useState('')
  const [filter, setFilter] = useState('')
  const [opened, setOpened] = useState<string | null>(query.get('event'))
  const types = [...new Set(data.activity.map((e) => e.type))].sort()
  const events = data.activity.filter(
    (e) =>
      (!type || e.type === type) &&
      (!project || project === e.projectId) &&
      (!filter || (e.description + ' ' + e.type).toLowerCase().includes(filter.toLowerCase())),
  )
  return (
    <div className="page">
      <header className="page-heading">
        <div>
          <div className="eyebrow">
            <span className="tiny-rule" /> OBSERVABILITY
          </div>
          <h1>Activity</h1>
          <p>Inspect the events recorded by your local workspace.</p>
        </div>
      </header>
      <div className="filter-bar">
        <div className="filter-search">
          <Search size={15} />
          <input
            aria-label="Search events"
            placeholder="Search events…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>
        <select aria-label="Event type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">All event types</option>
          {types.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <select
          aria-label="Project filter"
          value={project}
          onChange={(e) => setProject(e.target.value)}
        >
          <option value="">All projects</option>
          {data.projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
      <section className="panel events-panel">
        <div className="panel-head">
          <h2>
            <Radio /> Event log
          </h2>
          <small className="muted">{events.length} events</small>
        </div>
        {events.length === 0 ? (
          <Empty title="No matching events">Recorded events appear here as you work.</Empty>
        ) : (
          events.map((e) => {
            const Icon = e.type.startsWith('agent.')
              ? Bot
              : e.type.startsWith('project.')
                ? FolderKanban
                : e.type.startsWith('task.')
                  ? ClipboardList
                  : Pulse
            const isOpen = opened === e.id
            return (
              <div key={e.id} className="event-item">
                <button
                  className="event-summary"
                  aria-expanded={isOpen}
                  onClick={() => setOpened(isOpen ? null : e.id)}
                >
                  <span className="metric-icon violet">
                    <Icon size={16} />
                  </span>
                  <span className="event-copy">
                    <b>{e.description}</b>
                    <code>{e.type}</code>
                  </span>
                  <small>
                    {date(e.createdAt)} · {time(e.createdAt)}
                  </small>
                  {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                </button>
                {isOpen && (
                  <dl className="event-detail">
                    <dt>Event ID</dt>
                    <dd>{e.id}</dd>
                    <dt>Timestamp</dt>
                    <dd>{e.createdAt}</dd>
                    {(['project', 'task', 'agent'] as const).map((k) => {
                      const id = e[(k + 'Id') as 'projectId' | 'taskId' | 'agentId']
                      const page = k === 'project' ? 'projects' : k === 'agent' ? 'agents' : 'tasks'
                      return (
                        <div key={k}>
                          <dt>{k}</dt>
                          <dd>
                            {id ? (
                              <button
                                className="text-link"
                                onClick={() => navigate(page, { [k]: id })}
                              >
                                {id}
                                <ArrowDownLeft size={12} />
                              </button>
                            ) : (
                              '—'
                            )}
                          </dd>
                        </div>
                      )
                    })}
                  </dl>
                )}
              </div>
            )
          })
        )}
      </section>
    </div>
  )
}
