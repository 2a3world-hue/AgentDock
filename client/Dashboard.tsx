import {
  Activity,
  ArrowRight,
  Bot,
  CheckCheck,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Cpu,
  Folder,
  FolderKanban,
  Network,
  Plus,
  Radio,
  Terminal,
  Timer,
  TrendingUp,
} from 'lucide-react'
import type { WorkspaceProps } from './workspace'
import { AgentMark, date, Empty, time } from './ui'
import { Topology } from './components/Topology'
import { Button } from './components/Button'
import type { Dashboard as DashboardData } from '../shared/contracts'
function Trend({ rows }: { rows: DashboardData['trend'] }) {
  const max = Math.max(3, ...rows.flatMap((r) => [r.completed, r.failed]))
  const scale = Math.ceil(max / 3)
  const x = (i: number) => 38 + i * (530 / Math.max(rows.length - 1, 1))
  const y = (value: number) => 106 - (value / (scale * 3)) * 84
  function line(key: 'completed' | 'failed') {
    return rows.map((r, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(r[key])).join(' ')
  }
  return (
    <svg
      className="trend-plot"
      viewBox="0 0 593 136"
      role="img"
      aria-label={
        'Daily completions and failures. ' +
        rows
          .map((r) => r.date + ' ' + r.completed + ' completed, ' + r.failed + ' failed')
          .join('. ')
      }
    >
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <line
            x1="38"
            x2="568"
            y1={y(i * scale)}
            y2={y(i * scale)}
            stroke="var(--border)"
            strokeDasharray="3 5"
          />
          <text x="14" y={y(i * scale) + 3}>
            {i * scale}
          </text>
        </g>
      ))}
      <path d={line('completed')} stroke="var(--success)" fill="none" strokeWidth="2" />
      <path
        d={line('failed')}
        stroke="var(--danger)"
        fill="none"
        strokeWidth="1.6"
        strokeDasharray="3 7"
      />
      {rows.map((r, i) => (
        <g key={r.date}>
          <circle cx={x(i)} cy={y(r.completed)} r="2.6" fill="var(--success)">
            <title>
              {r.date} · {r.completed} completed · {r.failed} failed
            </title>
          </circle>
          <text x={x(i)} y="129" textAnchor="middle">
            {new Date(r.date.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
              timeZone: 'UTC',
            })}
          </text>
        </g>
      ))}
    </svg>
  )
}
export function Dashboard({ data, navigate, online }: WorkspaceProps & { online?: boolean }) {
  const d = data.dashboard
  const metrics = [
    {
      name: 'Projects',
      value: d.projectCount,
      Icon: FolderKanban,
      color: 'violet',
      page: 'projects',
    },
    { name: 'Total agents', value: d.agentCount, Icon: Bot, color: 'blue', page: 'agents' },
    { name: 'Running tasks', value: d.runningCount, Icon: Activity, color: 'amber', page: 'tasks' },
    {
      name: 'Completed',
      value: d.completedCount,
      Icon: CircleCheck,
      color: 'green',
      page: 'tasks',
    },
    { name: 'Failed', value: d.failedCount, Icon: CircleAlert, color: 'rose', page: 'tasks' },
  ]
  return (
    <div className="page overview">
      <header className="page-heading">
        <div>
          <div className="eyebrow">
            <span className="tiny-rule" /> WORKSPACE
          </div>
          <h1>Dashboard</h1>
          <p>A live overview of your development workspace.</p>
        </div>
        <Button onClick={() => navigate('projects', { new: '1' })}>
          <Plus size={15} /> New project
        </Button>
      </header>
      <section className="hero">
        <div className="hero-content">
          <div className="engine-chip">
            <span className={'signal ' + (online ? 'up' : '')} />{' '}
            {online ? 'ENGINE ONLINE' : 'CHECKING CONNECTION'}
          </div>
          <h2>Command Center</h2>
          <p>Orchestrate your agents and follow every execution.</p>
          <Button variant="primary" onClick={() => navigate('command')}>
            <Terminal size={15} /> Open command center <ArrowRight size={14} />
          </Button>
        </div>
        <div className="hero-schematic">
          <Topology agents={data.agents} />
          <span className="diagram-note">
            <Network size={11} /> LOCAL TOPOLOGY
          </span>
        </div>
      </section>
      <div className="metrics">
        {metrics.map(({ name, value, Icon, color, page }) => (
          <button
            key={name}
            className="metric"
            onClick={() =>
              navigate(
                page,
                name === 'Completed' || name === 'Failed'
                  ? { status: name }
                  : name === 'Running tasks'
                    ? { status: 'Executing' }
                    : undefined,
              )
            }
          >
            <div>
              <span className={'metric-icon ' + color}>
                <Icon size={15} />
              </span>
              <span>{name}</span>
            </div>
            <strong>{value.toLocaleString()}</strong>
          </button>
        ))}
      </div>
      <div className="dashboard-grid">
        <section className="panel trend-panel">
          <div className="panel-head">
            <h2>
              <TrendingUp /> Execution trend
            </h2>
            <span className="range-label">
              <Timer size={12} /> Last {d.trend.length} days
            </span>
          </div>
          <div className="trend-total">
            <strong>{d.trend.reduce((n, r) => n + r.completed + r.failed, 0)}</strong>
            <span>finished runs</span>
          </div>
          <Trend rows={d.trend} />
          <div className="chart-key">
            <span>
              <i className="key-dot green-bg" /> Completed
            </span>
            <span>
              <i className="key-dot rose-bg" /> Failed
            </span>
          </div>
        </section>
        <section className="panel fleet-panel">
          <div className="panel-head">
            <h2>
              <Cpu /> Agent fleet
            </h2>
            <button className="text-link" onClick={() => navigate('agents')}>
              View all <ChevronRight size={13} />
            </button>
          </div>
          <div className="fleet">
            {data.agents.length === 0 ? (
              <Empty title="No agents" icon="bot" />
            ) : (
              data.agents.slice(0, 5).map((a) => (
                <button key={a.id} onClick={() => navigate('agents', { agent: a.id })}>
                  <AgentMark icon={a.icon} />
                  <span>{a.name}</span>
                  <span className={'fleet-state ' + (a.enabled ? '' : 'off')}>
                    <i />
                    {a.enabled ? a.status : 'Disabled'}
                  </span>
                </button>
              ))
            )}
          </div>
        </section>
        <section className="panel">
          <div className="panel-head">
            <h2>
              <Folder /> Recent projects
            </h2>
            <button className="text-link" onClick={() => navigate('projects')}>
              View all <ChevronRight size={13} />
            </button>
          </div>
          {data.projects.length ? (
            <div className="short-list">
              {data.projects.slice(0, 4).map((p) => (
                <button key={p.id} onClick={() => navigate('projects', { project: p.id })}>
                  <FolderKanban size={16} />
                  <b>{p.name}</b>
                  <small>
                    {p.taskCount} {p.taskCount === 1 ? 'task' : 'tasks'}
                  </small>
                </button>
              ))}
            </div>
          ) : (
            <Empty title="Create your first project" icon="project">
              Connect a local directory to start tracking work.
            </Empty>
          )}
        </section>
        <section className="panel">
          <div className="panel-head">
            <h2>
              <Radio /> Recent activity
            </h2>
            <button className="text-link" onClick={() => navigate('activity')}>
              View all <ChevronRight size={13} />
            </button>
          </div>
          {data.activity.length ? (
            <div className="short-list">
              {data.activity.slice(0, 4).map((a) => (
                <button key={a.id} onClick={() => navigate('activity', { event: a.id })}>
                  <CheckCheck size={14} />
                  <b>{a.description}</b>
                  <small title={date(a.createdAt)}>{time(a.createdAt)}</small>
                </button>
              ))}
            </div>
          ) : (
            <Empty title="Activity will appear here">
              Workspace events are recorded as you work.
            </Empty>
          )}
        </section>
      </div>
    </div>
  )
}
