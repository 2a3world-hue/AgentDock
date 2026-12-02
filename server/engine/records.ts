import { randomUUID } from 'node:crypto'
import type { AgentStatus, Log, Run, Task, TaskStatus } from '../../shared/contracts.js'
import type { Store } from '../data/store.js'
import { redact } from '../data/redact.js'

type RunChange = Partial<
  Pick<Run, 'progress' | 'stage' | 'agentId' | 'plan' | 'report' | 'error' | 'finishedAt'>
>
const columns = {
  progress: 'progress',
  stage: 'stage',
  agentId: 'agent_id',
  plan: 'plan',
  report: 'report',
  error: 'error',
  finishedAt: 'finished_at',
} as const

// The engine calls these writes within a Store transaction. Events become visible
// only after the corresponding run, log and task records commit together.
export class RunRecords {
  constructor(private readonly store: Store) {}

  create(task: Task) {
    const id = randomUUID()
    const now = new Date().toISOString()
    this.store.db
      .prepare(
        `INSERT INTO task_runs
      (id,task_id,status,progress,stage,agent_id,plan,report,error,started_at,finished_at,created_at,updated_at)
      VALUES (?,?,'Ready',0,'queued',NULL,'[]',NULL,NULL,?,NULL,?,?)`,
      )
      .run(id, task.id, now, now, now)
    return id
  }

  update(task: Task, runId: string | null, status: TaskStatus, change: RunChange = {}) {
    const now = new Date().toISOString()
    if (runId) {
      const fields = ['status = ?', 'updated_at = ?']
      const values: (string | number | null)[] = [status, now]
      for (const key of Object.keys(change) as (keyof RunChange)[]) {
        const value = change[key]
        if (value === undefined) continue
        fields.push(`${columns[key]} = ?`)
        values.push(Array.isArray(value) ? JSON.stringify(value) : value)
      }
      this.store.db
        .prepare(`UPDATE task_runs SET ${fields.join(', ')} WHERE id = ?`)
        .run(...values, runId)
    }
    this.store.db
      .prepare('UPDATE tasks SET status = ?, updated_at = ? WHERE id = ?')
      .run(status, now, task.id)
    this.store.db
      .prepare('UPDATE projects SET last_active_at = ?, updated_at = ? WHERE id = ?')
      .run(now, now, task.projectId)
  }

  event(task: Task, type: string, description: string, agentId: string | null = null) {
    this.store.event(type, redact(description), {
      projectId: task.projectId,
      taskId: task.id,
      agentId,
    })
  }

  log(
    task: Task,
    runId: string,
    agentId: string | null,
    message: string,
    level: Log['level'] = 'info',
  ) {
    const now = new Date().toISOString()
    const safe = redact(message)
    this.store.db
      .prepare(
        `INSERT INTO task_logs
      (id,task_id,run_id,agent_id,level,message,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)`,
      )
      .run(randomUUID(), task.id, runId, agentId, level, safe, now, now)
    this.event(task, 'agent.log', safe, agentId)
  }

  agent(task: Task, id: string, status: AgentStatus) {
    const now = new Date().toISOString()
    const result = this.store.db
      .prepare(
        'UPDATE agents SET status = ?, updated_at = ?, last_active_at = ? WHERE id = ? AND status <> ?',
      )
      .run(status, now, now, id, status)
    if (result.changes)
      this.event(task, 'agent.status_changed', `Agent status changed to ${status}.`, id)
  }
}
