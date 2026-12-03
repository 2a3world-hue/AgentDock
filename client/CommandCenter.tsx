import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Activity,
  Check,
  ChevronRight,
  Circle,
  CircleCheck,
  Clock3,
  FileText,
  FolderKanban,
  Layers,
  ListChecks,
  Play,
  Radio,
  RotateCw,
  Send,
  Square,
  Terminal,
} from 'lucide-react'
import type { Log, TaskDetail } from '../shared/contracts'
import type { WorkspaceProps } from './workspace'
import { api } from './api'
import { AgentMark, Empty, ErrorBox, Loading, duration, time } from './ui'
import { Button } from './components/Button'
const stages = [
  { id: 'planning', name: 'Plan', role: 'planner' },
  { id: 'approval', name: 'Approve', role: null },
  { id: 'development', name: 'Develop', role: 'developer' },
  { id: 'testing', name: 'Test', role: 'tester' },
  { id: 'review', name: 'Review', role: 'reviewer' },
]
export function CommandCenter({
  data,
  query,
  navigate,
  refresh,
  notify,
  connected,
}: { connected: boolean } & WorkspaceProps) {
  const selectedTask = data.tasks.find((t) => t.id === query.get('task'))
  const [initialProject] = useState(() => data.projects.find((p) => p.status === 'Active')?.id)
  const projectId =
    selectedTask?.projectId ||
    (data.projects.find((p) => p.id === (query.get('project') ?? initialProject))?.id ??
      data.projects[0]?.id ??
      '')
  const canSubmit = data.projects.some((p) => p.id === projectId && p.status === 'Active')
  const tasks = data.tasks.filter((t) => t.projectId === projectId)
  const taskId = selectedTask?.id ?? tasks[0]?.id ?? ''
  const active = data.tasks.find((t) => t.id === taskId)
  const [detail, setDetail] = useState<TaskDetail | null>(null)
  const [logs, setLogs] = useState<Log[]>([])
  const [showEvents, setShowEvents] = useState(false)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [prompt, setPrompt] = useState('')
  const [busy, setBusy] = useState(false)
  const [detailVersion, setDetailVersion] = useState(0)
  const [clock, setClock] = useState(Date.now())
  const consoleEnd = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    let current = true
    if (!taskId) {
      setDetail(null)
      setLogs([])
      setLoadError('')
      return
    }
    Promise.all([api<TaskDetail>('/tasks/' + taskId), api<Log[]>('/tasks/' + taskId + '/logs')])
      .then(([d, l]) => {
        if (current) {
          setDetail(d)
          setLogs(l)
          setLoadError('')
        }
      })
      .catch((e) => {
        if (current) setLoadError(e.message)
      })
    return () => {
      current = false
    }
  }, [taskId, data, detailVersion])
  const task = detail?.id === taskId ? detail : null
  const run = task?.runs[0]
  const logRows = logs.filter((l) => l.runId === run?.id)
  const taskEvents = data.activity.filter((e) => e.taskId === taskId)
  const currentAgent = data.agents.find((a) => a.id === run?.agentId)
  function stageAgent(role: string | null) {
    if (!role) return 'User approval'
    if (role === 'developer' && task?.assigneeId)
      return data.agents.find((a) => a.id === task.assigneeId)?.name ?? 'Unassigned'
    return data.agents.find((a) => a.systemRole === role)?.name ?? role
  }
  useEffect(() => {
    const el = consoleEnd.current
    if (el) el.scrollTop = showEvents ? 0 : el.scrollHeight
  }, [logRows.length, taskId, showEvents])
  const act = useCallback(
    async (action: () => Promise<void>) => {
      setError('')
      setBusy(true)
      try {
        await action()
        await refresh()
        setDetailVersion((x) => x + 1)
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Action failed.')
      } finally {
        setBusy(false)
      }
    },
    [refresh],
  )
  const control = (name: string) =>
    void act(async () => {
      await api('/tasks/' + taskId + '/' + name, 'POST')
      notify(name === 'approve' ? 'Execution plan approved.' : 'Task updated.')
    })
  const create = () =>
    void act(async () => {
      const input = prompt.trim()
      if (!input || !canSubmit) return
      const t = await api<TaskDetail>('/tasks', 'POST', {
        projectId,
        title: input.slice(0, 120),
        description: input,
      })
      navigate('command', { project: projectId, task: t.id })
      setPrompt('')
      await api('/tasks/' + t.id + '/execute', 'POST')
      notify('Task submitted to the planner.')
    })
  const runStatus = task?.status ?? active?.status
  const inFlight =
    runStatus && ['Planning', 'Running', 'WaitingApproval', 'Ready'].includes(runStatus)
  const step =
    run?.stage === 'complete' || runStatus === 'Completed'
      ? stages.length
      : stages.findIndex((s) => s.id === run?.stage?.replace('paused:', ''))
  return (
    <div className="page command-page">
      <header className="page-heading">
        <div>
          <div className="eyebrow">
            <span className="tiny-rule" /> ORCHESTRATION
          </div>
          <h1>Command Center</h1>
          <p>Plan, approve, and observe a local agent run.</p>
        </div>
        <span className="mock-chip">
          <span className="key-dot violet-bg" /> Mock provider
        </span>
      </header>
      {error && <ErrorBox error={error} />}
      <div className="command-layout">
        <aside className="panel command-side">
          <div className="panel-head">
            <h2>
              <Layers /> Workspace
            </h2>
          </div>
          <div className="command-project">
            <label className="small-label" htmlFor="command-project">
              CURRENT PROJECT
            </label>
            {data.projects.length ? (
              <select
                id="command-project"
                value={projectId}
                onChange={(e) => navigate('command', { project: e.target.value })}
              >
                {data.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            ) : (
              <Button onClick={() => navigate('projects', { new: '1' })}>
                <FolderKanban size={14} /> Create project
              </Button>
            )}
          </div>
          <div className="small-label list-label">
            AGENTS <span>{data.agents.length}</span>
          </div>
          <div className="command-agents">
            {data.agents.map((a) => (
              <button
                className={run?.agentId === a.id ? 'on' : ''}
                key={a.id}
                onClick={() => navigate('agents', { agent: a.id })}
              >
                <AgentMark icon={a.icon} />
                <span>
                  <b>{a.name}</b>
                  <small>{a.enabled ? a.status : 'Disabled'}</small>
                </span>
              </button>
            ))}
          </div>
        </aside>
        <div className="command-main">
          <section className="panel composer">
            <div className="panel-head">
              <h2>
                <Terminal /> New instruction
              </h2>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                create()
              }}
            >
              <label className="sr-only" htmlFor="instruction">
                Task instruction
              </label>
              <textarea
                id="instruction"
                maxLength={4000}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Describe what you want the agents to build…"
                rows={3}
              />
              <div className="composer-actions">
                <small>
                  {canSubmit
                    ? 'Runs locally with Mock Provider'
                    : 'Choose or create an active project.'}
                </small>
                <Button variant="primary" disabled={busy || !prompt.trim() || !canSubmit}>
                  <Send size={14} /> Execute
                </Button>
              </div>
            </form>
          </section>
          <section className="panel exec-panel">
            <div className="panel-head">
              <h2>
                <ListChecks /> Execution flow
              </h2>
              {tasks.length > 0 && (
                <select
                  aria-label="Select execution"
                  value={taskId}
                  onChange={(e) =>
                    navigate('command', { project: projectId, task: e.target.value })
                  }
                >
                  {tasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {loadError ? (
              <ErrorBox error={loadError} retry={() => setDetailVersion((x) => x + 1)} />
            ) : taskId && !task ? (
              <Loading />
            ) : !task ? (
              <Empty title="Awaiting your first instruction" icon="bot">
                The planner will prepare a plan for your approval.
              </Empty>
            ) : (
              <div className="execution">
                <div className="execution-title">
                  <h3>{task.title}</h3>
                  <span className="badge">
                    {task.status === 'WaitingApproval' ? 'Awaiting approval' : task.status}
                  </span>
                </div>
                <div className="progress-label">
                  <small>
                    {run?.stage ?? 'Pending execution'} {currentAgent && ' · ' + currentAgent.name}
                  </small>
                  <b>{run?.progress ?? 0}%</b>
                </div>
                <progress max={100} value={run?.progress ?? 0} />
                <ol className="pipeline">
                  {stages.map((s, i) => (
                    <li key={s.id} className={i < step ? 'done' : i === step ? 'current' : ''}>
                      {i < step ? (
                        <CircleCheck size={16} />
                      ) : i === step ? (
                        <Radio size={16} />
                      ) : (
                        <Circle size={15} />
                      )}
                      <div>
                        <b>{s.name}</b>
                        <small>{stageAgent(s.role)}</small>
                      </div>
                    </li>
                  ))}
                </ol>
                {!!run?.plan.length && (
                  <div className="plan-box">
                    <h4>Execution plan</h4>
                    <ol>
                      {run.plan.map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ol>
                  </div>
                )}
                {run?.error && <ErrorBox error={run.error} />}
                {run?.report && (
                  <div className="report-box">
                    <h4>
                      <FileText size={15} /> Final report
                    </h4>
                    <pre>{run.report}</pre>
                  </div>
                )}
                <div className="run-actions">
                  {task.status === 'WaitingApproval' && (
                    <Button variant="primary" disabled={busy} onClick={() => control('approve')}>
                      <Check size={15} />{' '}
                      {run?.stage.startsWith('paused:') ? 'Resume task' : 'Approve plan'}
                    </Button>
                  )}
                  {task.status === 'Pending' && (
                    <Button disabled={busy} onClick={() => control('execute')}>
                      <Play size={13} /> Execute task
                    </Button>
                  )}
                  {task.status === 'Failed' && (
                    <Button disabled={busy} onClick={() => control('retry')}>
                      <RotateCw size={14} /> Retry task
                    </Button>
                  )}
                  {(inFlight || task.status === 'Pending') && (
                    <Button disabled={busy} onClick={() => control('cancel')}>
                      <Square size={12} /> Cancel task
                    </Button>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
        <aside className="panel log-panel">
          <div className="panel-head">
            <h2>
              <Terminal /> Run console
            </h2>
            <i className={'signal ' + (connected ? 'up' : '')} />
          </div>
          <div className="console-tabs">
            <button aria-pressed={!showEvents} onClick={() => setShowEvents(false)}>
              Run logs
            </button>
            <button aria-pressed={showEvents} onClick={() => setShowEvents(true)}>
              Task events
            </button>
          </div>
          <div className="console-body" ref={consoleEnd}>
            {showEvents ? (
              taskEvents.length ? (
                taskEvents.map((e) => (
                  <div className="log-line" key={e.id}>
                    <small>
                      {time(e.createdAt)} · {e.type}
                    </small>
                    <p>{e.description}</p>
                  </div>
                ))
              ) : (
                <small>No task events yet.</small>
              )
            ) : logRows.length ? (
              logRows.map((l) => (
                <div key={l.id} className={'log-line ' + l.level}>
                  <small>
                    {time(l.createdAt)} ·{' '}
                    {data.agents.find((a) => a.id === l.agentId)?.name ?? 'Engine'}
                  </small>
                  <p>
                    <ChevronRight size={12} />
                    {l.message}
                  </p>
                </div>
              ))
            ) : (
              <div className="console-idle">
                <Terminal size={18} />
                <p>
                  Waiting for run output<span className="cursor">_</span>
                </p>
              </div>
            )}
          </div>
        </aside>
      </div>
      <div className="exec-strip">
        <span>
          <i className={'signal ' + (connected ? 'up' : '')} />
          {connected ? 'Socket connected' : 'Reconnecting'}
        </span>
        <span>
          <Activity size={13} />
          {runStatus ?? 'Idle'}
        </span>
        <span>
          <Clock3 size={13} />
          {duration(
            run
              ? (Date.parse(run.finishedAt ?? new Date(clock).toISOString()) -
                  Date.parse(run.startedAt)) /
                  1000
              : 0,
          )}
        </span>
        <span>
          {tasks.length} project {tasks.length === 1 ? 'task' : 'tasks'}
        </span>
      </div>
    </div>
  )
}
