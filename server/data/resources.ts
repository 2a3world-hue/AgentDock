import { randomUUID } from 'node:crypto'
import { realpathSync, statSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import type { AgentInput, ProjectInput, Settings, TaskInput } from '../../shared/contracts.js'
import { AppError } from '../../shared/errors.js'
import type { Store } from './store.js'

function conflict(code: string, message: string): never {
  throw new AppError(409, code, message)
}
export function localPath(value: string): string {
  if (
    !isAbsolute(value) ||
    value.includes('\0') ||
    (process.platform === 'win32' && /^[/\\\\]{2}/.test(value))
  )
    throw new AppError(400, 'INVALID_PATH', 'Enter an absolute local directory path.')
  try {
    const actual = realpathSync.native(value)
    if (statSync(actual).isDirectory()) return actual
  } catch {
    /* The client only needs a path validation error. */
  }
  throw new AppError(
    400,
    'INVALID_PATH',
    'Project path must point to an existing, accessible directory.',
  )
}
export function saveProject(store: Store, input: Partial<ProjectInput>, id?: string) {
  const previous = id ? store.project(id) : null
  const now = new Date().toISOString()
  const key = id ?? randomUUID()
  const name = input.name ?? previous!.name
  const path = input.path === undefined ? previous!.path : localPath(input.path)
  const status = input.status ?? previous?.status ?? 'Active'
  return store.transaction(() => {
    const collation = process.platform === 'win32' ? ' COLLATE NOCASE' : ''
    if (
      store.db
        .prepare('SELECT id FROM projects WHERE path=?' + collation + ' AND id<>?')
        .get(path, key)
    )
      conflict('DUPLICATE_PATH', 'A project already uses this directory.')
    if (status === 'Archived' && previous?.status === 'Active') assertProjectInactive(store, key)
    if (previous) {
      store.db
        .prepare('UPDATE projects SET name=?,description=?,path=?,status=?,updated_at=? WHERE id=?')
        .run(name, input.description ?? previous.description, path, status, now, key)
    } else {
      store.db
        .prepare(
          'INSERT INTO projects(id,name,description,path,status,last_active_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)',
        )
        .run(key, name, input.description ?? '', path, status, now, now, now)
    }
    store.event(
      previous ? 'project.updated' : 'project.created',
      name + (previous ? ' was updated.' : ' was added to the workspace.'),
      { projectId: key },
    )
    return store.project(key)
  })
}
function assertProjectInactive(store: Store, id: string) {
  const active = store.db
    .prepare(
      'SELECT 1 FROM task_runs r JOIN tasks t ON r.task_id=t.id WHERE project_id=? AND finished_at IS NULL LIMIT 1',
    )
    .get(id)
  if (active) conflict('PROJECT_BUSY', 'Cancel or finish active runs before changing this project.')
}
export function deleteProject(store: Store, id: string) {
  store.transaction(() => {
    const project = store.project(id)
    assertProjectInactive(store, id)
    store.event('project.deleted', project.name + ' was removed from the workspace.', {
      projectId: id,
    })
    store.db.prepare('DELETE FROM projects WHERE id=?').run(id)
  })
}
export function saveAgent(store: Store, input: Partial<AgentInput>, id?: string) {
  const previous = id ? store.agent(id) : null
  const key = id ?? randomUUID(),
    now = new Date().toISOString()
  const name = input.name ?? previous!.name,
    role = input.role ?? previous!.role,
    description = input.description ?? previous?.description ?? ''
  const tags = JSON.stringify([...new Set(input.capabilities ?? previous?.capabilities ?? [])])
  const icon = input.icon ?? previous?.icon ?? 'bot',
    enabled = Number(input.enabled ?? previous?.enabled ?? true)
  return store.transaction(() => {
    if (previous) {
      if (!enabled && previous.enabled) assertAgentInactive(store, key)
      store.db
        .prepare(
          'UPDATE agents SET name=?,role=?,description=?,icon=?,capabilities=?,enabled=?,updated_at=? WHERE id=?',
        )
        .run(name, role, description, icon, tags, enabled, now, key)
    } else {
      store.db
        .prepare(
          'INSERT INTO agents(id,name,role,description,icon,capabilities,enabled,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',
        )
        .run(key, name, role, description, icon, tags, enabled, now, now)
    }
    store.event(
      previous ? 'agent.updated' : 'agent.created',
      name + (previous ? ' was updated.' : ' joined the workspace.'),
      { agentId: key },
    )
    return store.agent(key)
  })
}
function assertAgentInactive(store: Store, id: string) {
  if (store.db.prepare('SELECT id FROM task_runs WHERE agent_id=? AND finished_at IS NULL').get(id))
    conflict(
      'AGENT_BUSY',
      'Cancel or finish the active run before disabling or removing this agent.',
    )
}
export function deleteAgent(store: Store, id: string) {
  store.transaction(() => {
    const agent = store.agent(id)
    if (agent.systemRole)
      conflict('BUILTIN_AGENT', 'Built-in agents can be disabled in the agent editor.')
    assertAgentInactive(store, id)
    if (
      store.db
        .prepare(
          'SELECT t.id FROM tasks t JOIN task_runs r ON t.id=r.task_id WHERE t.assignee_id=? AND r.finished_at IS NULL LIMIT 1',
        )
        .get(id)
    )
      conflict('AGENT_BUSY', 'Cancel or finish runs assigned to this agent first.')
    store.event('agent.deleted', agent.name + ' was removed.', { agentId: id })
    store.db.prepare('DELETE FROM agents WHERE id=?').run(id)
  })
}
function validateDependencies(store: Store, id: string, projectId: string, ids: string[]) {
  if (ids.length !== new Set(ids).size || ids.includes(id))
    throw new AppError(
      400,
      'INVALID_DEPENDENCY',
      'Dependencies must be unique and cannot include the task itself.',
    )
  for (const target of ids) {
    const row = store.db.prepare('SELECT project_id FROM tasks WHERE id=?').get(target)
    if (!row || row.project_id !== projectId)
      throw new AppError(400, 'INVALID_DEPENDENCY', 'Choose dependencies from the same project.')
    // Walk backward from the proposed prerequisite; reaching this task would close a cycle.
    const cycle = store.db
      .prepare(
        `WITH RECURSIVE ancestors(id) AS (
      SELECT depends_on_id FROM task_dependencies WHERE task_id=?
      UNION SELECT d.depends_on_id FROM task_dependencies d JOIN ancestors a ON d.task_id=a.id
    ) SELECT id FROM ancestors WHERE id=? LIMIT 1`,
      )
      .get(target, id)
    if (cycle) throw new AppError(400, 'DEPENDENCY_CYCLE', 'This dependency would create a cycle.')
  }
}
export function saveTask(store: Store, input: Partial<TaskInput>, id?: string) {
  const key = id ?? randomUUID(),
    now = new Date().toISOString()
  return store.transaction(() => {
    const old = id ? store.task(key) : null
    if (old && (old.status !== 'Pending' || old.runs.length))
      conflict('TASK_LOCKED', 'Only pending tasks without an execution history can be edited.')
    const projectId = input.projectId ?? old!.projectId
    const project = store.project(projectId)
    if (project.status === 'Archived')
      conflict('PROJECT_ARCHIVED', 'Activate this project before adding or editing tasks.')
    if (
      old &&
      projectId !== old.projectId &&
      store.db.prepare('SELECT 1 FROM task_dependencies WHERE depends_on_id=?').get(key)
    )
      conflict('DEPENDENTS_EXIST', 'Remove dependent task links before moving this task.')
    const assignee = input.assigneeId === undefined ? (old?.assigneeId ?? null) : input.assigneeId
    if (assignee && !store.agent(assignee).enabled)
      conflict('AGENT_DISABLED', 'Choose an enabled agent.')
    const dependencies = input.dependencies ?? old?.dependencies ?? []
    validateDependencies(store, key, projectId, dependencies)
    const title = input.title ?? old!.title,
      description = input.description ?? old?.description ?? '',
      priority = input.priority ?? old?.priority ?? 'Medium'
    const due = input.dueAt === undefined ? (old?.dueAt ?? null) : input.dueAt
    if (old) {
      store.db
        .prepare(
          'UPDATE tasks SET project_id=?,title=?,description=?,assignee_id=?,priority=?,due_at=?,updated_at=? WHERE id=?',
        )
        .run(projectId, title, description, assignee, priority, due, now, key)
    } else {
      store.db
        .prepare(
          'INSERT INTO tasks(id,project_id,title,description,assignee_id,priority,due_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',
        )
        .run(key, projectId, title, description, assignee, priority, due, now, now)
    }
    store.db.prepare('DELETE FROM task_dependencies WHERE task_id=?').run(key)
    const insert = store.db.prepare(
      'INSERT INTO task_dependencies(task_id,depends_on_id,created_at,updated_at) VALUES(?,?,?,?)',
    )
    for (const target of dependencies) insert.run(key, target, now, now)
    store.event(
      old ? 'task.updated' : 'task.created',
      title + (old ? ' was updated.' : ' was created.'),
      { projectId, taskId: key, agentId: assignee },
    )
    return store.task(key)
  })
}
export function deleteTask(store: Store, id: string) {
  store.transaction(() => {
    const task = store.task(id)
    if (task.runs.some((run) => !run.finishedAt))
      conflict('TASK_BUSY', 'Cancel or finish the active run before deleting this task.')
    if (store.db.prepare('SELECT 1 FROM task_dependencies WHERE depends_on_id=?').get(id))
      conflict('DEPENDENTS_EXIST', 'Remove this task from other tasks’ dependencies first.')
    store.event('task.deleted', task.title + ' was deleted.', {
      projectId: task.projectId,
      taskId: id,
    })
    store.db.prepare('DELETE FROM tasks WHERE id=?').run(id)
  })
}
export function saveSettings(store: Store, patch: Partial<Omit<Settings, 'dataDir'>>) {
  return store.transaction(() => {
    const s = { ...store.settings(), ...patch }
    store.db
      .prepare(
        `UPDATE settings SET app_name=?,theme=?,language=?,max_concurrency=?,speed=?,retry_limit=?,telemetry=?,retention_days=?,updated_at=? WHERE id='workspace'`,
      )
      .run(
        s.appName,
        s.theme,
        s.language,
        s.maxConcurrency,
        s.speed,
        s.retryLimit,
        Number(s.telemetry),
        s.retentionDays,
        new Date().toISOString(),
      )
    if (patch.retentionDays !== undefined) store.pruneLogs()
    store.event('settings.updated', 'Workspace settings were updated.')
    return store.settings()
  })
}
