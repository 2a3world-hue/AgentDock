import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import type {
  ActivityEvent,
  Agent,
  Log,
  Project,
  Run,
  Settings,
  Task,
  TaskDetail,
  WireEvent,
} from '../../shared/contracts.js'
import { LocalBus } from '../../shared/bus.js'
import { AppError } from '../../shared/errors.js'
import { migrate } from './migrations.js'
import { redact } from './redact.js'

const timestamps = 'id, created_at AS createdAt, updated_at AS updatedAt'
type StoredAgent = Omit<Agent, 'capabilities' | 'enabled'> & {
  capabilities: string
  enabled: number
}
type StoredRun = Omit<Run, 'plan'> & { plan: string }
type TaskRow = Omit<Task, 'dependencies'> & { dependencies: string }
type Refs = { projectId?: string | null; taskId?: string | null; agentId?: string | null }
const projectQuery = `SELECT ${timestamps}, name,description,path,status,last_active_at AS lastActiveAt,
  (SELECT count(*) FROM tasks WHERE project_id=projects.id) AS taskCount FROM projects`
const agentQuery = `SELECT ${timestamps},name,role,description,icon,status,capabilities,enabled,last_active_at AS lastActiveAt,system_role AS systemRole FROM agents`
const taskQuery = `SELECT ${timestamps},project_id AS projectId,title,description,assignee_id AS assigneeId,priority,due_at AS dueAt,status,
  (SELECT json_group_array(depends_on_id) FROM task_dependencies WHERE task_id=tasks.id) AS dependencies FROM tasks`
const runQuery = `SELECT ${timestamps},task_id AS taskId,status,progress,stage,agent_id AS agentId,plan,report,error,started_at AS startedAt,finished_at AS finishedAt FROM task_runs`

export function missing(resource: string): never {
  throw new AppError(404, 'NOT_FOUND', resource + ' was not found.')
}
function agentRow(row: StoredAgent): Agent {
  return { ...row, enabled: !!row.enabled, capabilities: JSON.parse(row.capabilities) as string[] }
}
function taskRow(row: TaskRow): Task {
  return { ...row, dependencies: JSON.parse(row.dependencies) as string[] }
}

export class Store {
  readonly db: DatabaseSync
  readonly dataDir: string
  readonly bus = new LocalBus()
  private pending: WireEvent[] | null = null
  private nextPrune = 0

  constructor(dataDir: string) {
    this.dataDir = resolve(dataDir)
    mkdirSync(this.dataDir, { recursive: true })
    this.db = new DatabaseSync(join(this.dataDir, 'agentdock.sqlite'))
    try {
      this.db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;')
      migrate(this.db)
      this.pruneLogs()
    } catch (error) {
      this.db.close()
      throw error
    }
  }
  close() {
    this.db.close()
  }
  transaction<T>(action: () => T): T {
    // Nested callers share the synchronous outer transaction and its post-commit event queue.
    if (this.pending) return action()
    this.db.exec('BEGIN IMMEDIATE')
    const events: WireEvent[] = []
    this.pending = events
    let result: T
    try {
      result = action()
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    } finally {
      this.pending = null
    }
    for (const event of events) this.bus.publish(event)
    return result
  }
  event(type: string, description: string, refs: Refs = {}) {
    this.transaction(() => {
      const timestamp = new Date().toISOString()
      const { projectId = null, taskId = null, agentId = null } = refs
      this.db
        .prepare(
          'INSERT INTO activity_events(id,type,description,project_id,task_id,agent_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)',
        )
        .run(
          randomUUID(),
          type,
          redact(description),
          projectId,
          taskId,
          agentId,
          timestamp,
          timestamp,
        )
      if (projectId)
        this.db.prepare('UPDATE projects SET last_active_at=? WHERE id=?').run(timestamp, projectId)
      this.pending!.push({ type, timestamp, projectId, taskId, agentId })
      if (Date.now() >= this.nextPrune) this.pruneLogs()
    })
  }
  pruneLogs() {
    const days = this.settings().retentionDays
    const cutoff = new Date(Date.now() - days * 86400000).toISOString()
    this.db.prepare('DELETE FROM task_logs WHERE created_at < ?').run(cutoff)
    this.nextPrune = Date.now() + 3600000
  }
  /** All queries below are repository-owned SQL with bound request parameters. */
  all<T>(sql: string, ...params: SQLInputValue[]): T[] {
    return this.db.prepare(sql).all(...params) as unknown as T[]
  }
  project(id: string): Project {
    return this.all<Project>(projectQuery + ' WHERE id=?', id)[0] ?? missing('Project')
  }
  projects(): Project[] {
    return this.all<Project>(projectQuery + ' ORDER BY last_active_at DESC, rowid DESC')
  }
  agent(id: string): Agent {
    return agentRow(this.all<StoredAgent>(agentQuery + ' WHERE id=?', id)[0] ?? missing('Agent'))
  }
  agents(): Agent[] {
    return this.all<StoredAgent>(agentQuery + ' ORDER BY created_at, rowid').map(agentRow)
  }
  tasks(): Task[] {
    return this.all<TaskRow>(taskQuery + ' ORDER BY updated_at DESC,rowid DESC').map(taskRow)
  }
  task(id: string): TaskDetail {
    const row = this.all<TaskRow>(taskQuery + ' WHERE id=?', id)[0] ?? missing('Task')
    return {
      ...taskRow(row),
      runs: this.all<StoredRun>(
        runQuery + ' WHERE task_id=? ORDER BY created_at DESC,rowid DESC',
        id,
      ).map((run) => ({ ...run, plan: JSON.parse(run.plan) as string[] })),
    }
  }
  logs(id: string, runId?: string): Log[] {
    if (!this.db.prepare('SELECT id FROM tasks WHERE id=?').get(id)) missing('Task')
    if (
      runId &&
      !this.db.prepare('SELECT id FROM task_runs WHERE task_id=? AND id=?').get(id, runId)
    )
      missing('Run')
    const clause = runId ? ' AND run_id=?' : ''
    return this.all<Log>(
      `SELECT ${timestamps},task_id AS taskId,run_id AS runId,agent_id AS agentId,level,message
      FROM task_logs WHERE task_id=?${clause} ORDER BY created_at,rowid`,
      id,
      ...(runId ? [runId] : []),
    )
  }
  activity(
    filter: {
      type?: string
      projectId?: string
      taskId?: string
      agentId?: string
      limit?: number
    } = {},
  ): ActivityEvent[] {
    const where: string[] = [],
      values: SQLInputValue[] = []
    for (const [key, column] of Object.entries({
      type: 'type',
      projectId: 'project_id',
      taskId: 'task_id',
      agentId: 'agent_id',
    }) as [keyof Refs | 'type', string][]) {
      if (filter[key]) {
        where.push(column + '=?')
        values.push(filter[key]!)
      }
    }
    return this.all<ActivityEvent>(
      `SELECT ${timestamps},type,description,project_id AS projectId,task_id AS taskId,agent_id AS agentId
      FROM activity_events ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY created_at DESC,rowid DESC${filter.limit ? ' LIMIT ?' : ''}`,
      ...values,
      ...(filter.limit ? [filter.limit] : []),
    )
  }
  settings(): Settings {
    const row = this.db
      .prepare(
        `SELECT app_name AS appName,theme,language,max_concurrency AS maxConcurrency,speed,
      retry_limit AS retryLimit,telemetry,retention_days AS retentionDays FROM settings WHERE id='workspace'`,
      )
      .get()!
    return { ...row, telemetry: !!row.telemetry, dataDir: this.dataDir } as Settings
  }
}
