import { useEffect, useState } from 'react'
import { CircleAlert, ClipboardList, History, LoaderCircle, ScrollText } from 'lucide-react'
import { api } from '../api'
import type { Agent, Log, Run, TaskDetail } from '../../shared/contracts'
import { dateLabel, EmptyPanel, ErrorLine, Status } from './components'

function RunDetails({ run, logs, agents }: { run: Run; logs: Log[]; agents: Agent[] }) {
  const output = logs.filter((l) => l.runId === run.id)
  return (
    <div className="mg-run">
      <div className="mg-run-lead">
        <div>
          <span className="mg-key">CURRENT STAGE</span>
          <h3>{run.stage}</h3>
        </div>
        <strong className="mg-mono">{run.progress}%</strong>
      </div>
      <progress max={100} value={run.progress} aria-label="Run progress" />
      {run.plan.length > 0 && (
        <div className="mg-run-block">
          <h3>
            <ClipboardList size={15} />
            Execution plan
          </h3>
          <ol>
            {run.plan.map((step, index) => (
              <li key={index}>{step}</li>
            ))}
          </ol>
        </div>
      )}
      {run.error && (
        <div className="mg-run-block">
          <h3>
            <CircleAlert size={15} />
            Execution error
          </h3>
          <ErrorLine message={run.error} />
        </div>
      )}
      {run.report && (
        <div className="mg-run-block">
          <h3>
            <ScrollText size={15} />
            Final report
          </h3>
          <pre className="mg-report">{run.report}</pre>
        </div>
      )}
      <div className="mg-run-block">
        <h3>
          <ScrollText size={15} />
          Execution log
        </h3>
        {output.length ? (
          <ol className="mg-log">
            {output.map((l) => (
              <li key={l.id}>
                <time dateTime={l.createdAt}>
                  {new Date(l.createdAt).toLocaleTimeString('en-GB', { hour12: false })}
                </time>
                <span className={'mg-log-level mg-level-' + l.level}>{l.level}</span>
                <div>
                  {l.agentId && (
                    <strong>{agents.find((a) => a.id === l.agentId)?.name ?? 'Agent'} · </strong>
                  )}
                  {l.message}
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mg-subtle">No log entries for this run.</p>
        )}
      </div>
    </div>
  )
}
export function TaskHistory({
  id,
  revision,
  agents,
}: {
  id: string
  revision: string
  agents: Agent[]
}) {
  const [payload, setPayload] = useState<{ detail: TaskDetail; logs: Log[] } | null>(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [selected, setSelected] = useState('')
  useEffect(() => {
    let active = true
    Promise.all([api<TaskDetail>('/tasks/' + id), api<Log[]>('/tasks/' + id + '/logs')])
      .then(([detail, logs]) => {
        if (active) {
          setPayload({ detail, logs })
          setError('')
        }
      })
      .catch((err: unknown) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Could not load execution history.')
      })
    return () => {
      active = false
    }
  }, [id, revision, reload])
  const run = payload?.detail.runs.find((r) => r.id === selected) || payload?.detail.runs[0]
  return (
    <section className="mg-panel" aria-label="Execution history">
      <div className="mg-section">
        <h2>
          <History size={17} />
          Execution history
        </h2>
        {payload && (
          <span className="mg-count">
            {payload.detail.runs.length} {payload.detail.runs.length === 1 ? 'run' : 'runs'}
          </span>
        )}
      </div>
      {error && (
        <div className="mg-retry">
          <ErrorLine message={error} />
          <button className="btn" onClick={() => setReload((r) => r + 1)}>
            Try again
          </button>
        </div>
      )}
      {!payload && !error && (
        <div className="mg-load" role="status">
          <LoaderCircle size={17} className="mg-spin" />
          Loading run history…
        </div>
      )}
      {payload &&
        (run ? (
          <>
            <div className="mg-run-select">
              <label>
                Run{' '}
                <select
                  aria-label="Select run"
                  value={run.id}
                  onChange={(e) => setSelected(e.target.value)}
                >
                  {payload.detail.runs.map((r, index) => (
                    <option key={r.id} value={r.id}>
                      #{payload.detail.runs.length - index} · {dateLabel(r.startedAt, true)}
                    </option>
                  ))}
                </select>
              </label>
              <Status value={run.status} />
            </div>
            <RunDetails run={run} logs={payload.logs} agents={agents} />
          </>
        ) : (
          <EmptyPanel
            icon={History}
            title="No execution history"
            body="Execute this task to create its first run and follow the logs here."
          />
        ))}
    </section>
  )
}
