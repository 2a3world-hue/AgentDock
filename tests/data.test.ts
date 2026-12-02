import { mkdtempSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Fastify, { type FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Agent, Project, TaskDetail } from '../shared/contracts.js'
import { AppError } from '../shared/errors.js'
import { registerRoutes } from '../server/api/routes.js'
import { Store } from '../server/data/store.js'
import { redact } from '../server/data/redact.js'

let base: string, projectDir: string, store: Store, app: FastifyInstance
const notCalled = (): never => {
  throw new Error('Unexpected execution call in resource test.')
}
beforeEach(async () => {
  base = mkdtempSync(join(tmpdir(), 'agentdock-resources-'))
  projectDir = join(base, 'workspace')
  mkdirSync(projectDir)
  store = new Store(join(base, 'data'))
  app = Fastify()
  app.setErrorHandler((error, _req, reply) => {
    if (error instanceof AppError)
      return reply.code(error.status).send({ error: { code: error.code, message: error.message } })
    return reply.code(500).send({ error: { message: String(error) } })
  })
  await registerRoutes(app, store, {
    executeTask: notCalled,
    pauseTask: notCalled,
    cancelTask: notCalled,
    retryTask: notCalled,
    getTaskStatus: notCalled,
    approveTask: notCalled,
    schedule: () => {},
  })
})
afterEach(async () => {
  await app.close()
  store.close()
  rmSync(base, { recursive: true, force: true })
})
const post = (url: string, payload: object) =>
  app.inject({ method: 'POST', url: '/api/' + url, payload })
const patch = (url: string, payload: object) =>
  app.inject({ method: 'PATCH', url: '/api/' + url, payload })
const del = (url: string) => app.inject({ method: 'DELETE', url: '/api/' + url })
async function project() {
  const r = await post('projects', { name: 'Workbench', path: projectDir })
  expect(r.statusCode).toBe(201)
  return r.json<Project>()
}
async function task(projectId: string, title = 'Prepare docs', dependencies: string[] = []) {
  const r = await post('tasks', { projectId, title, dependencies })
  expect(r.statusCode).toBe(201)
  return r.json<TaskDetail>()
}

describe('workspace database and resource APIs', () => {
  it('seeds five roles once, migrates old schema versions and preserves changes across restart', async () => {
    const roles = store.agents().map((a) => a.systemRole)
    expect(roles).toEqual(['planner', 'developer', 'designer', 'tester', 'reviewer'])
    expect(store.settings().telemetry).toBe(false)
    const p = await project()
    expect((await patch('settings', { appName: 'Build lab', speed: 'fast' })).statusCode).toBe(200)
    store.db.exec(
      'DROP INDEX tasks_project; DROP INDEX tasks_status; DROP INDEX deps_target; DROP INDEX runs_task; DROP INDEX runs_finished; DROP INDEX logs_run; DROP INDEX logs_task; DROP INDEX activity_recent; DROP INDEX activity_project; DELETE FROM schema_migrations WHERE version=2',
    )
    store.close()
    store = new Store(join(base, 'data'))
    expect(store.db.prepare('SELECT COUNT(*) AS n FROM schema_migrations').get()?.n).toBe(2)
    expect(store.agents()).toHaveLength(5)
    expect(store.project(p.id).name).toBe('Workbench')
    expect(store.settings().appName).toBe('Build lab')
    expect(store.db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  })
  it('validates local directories and duplicate paths, edits metadata and preserves user files on removal', async () => {
    expect(
      (await post('projects', { name: 'Missing', path: join(base, 'missing') })).json().error.code,
    ).toBe('INVALID_PATH')
    expect((await post('projects', { name: 'Relative', path: '.' })).statusCode).toBe(400)
    const sentinel = join(projectDir, 'source.txt')
    writeFileSync(sentinel, 'project content')
    expect((await post('projects', { name: 'File', path: sentinel })).statusCode).toBe(400)
    const p = await project()
    expect((await post('projects', { name: 'Repeat', path: projectDir })).statusCode).toBe(409)
    await task(p.id)
    expect(store.project(p.id).taskCount).toBe(1)
    expect(
      (await patch('projects/' + p.id, { description: 'Local code' })).json().description,
    ).toBe('Local code')
    expect((await del('projects/' + p.id)).statusCode).toBe(204)
    expect(existsSync(sentinel)).toBe(true)
    expect(store.tasks()).toEqual([])
    expect(store.activity({ type: 'project.deleted' })[0]?.description).toContain(p.name)
  })
  it('supports custom agents, edits, disablement, protected default roles and historical foreign keys', async () => {
    const created = await post('agents', {
      name: 'Writer',
      role: 'Technical writer',
      capabilities: ['Docs', 'Docs'],
    })
    expect(created.statusCode).toBe(201)
    const a = created.json<Agent>()
    expect(a.capabilities).toEqual(['Docs'])
    const p = await project()
    const job = (
      await post('tasks', { projectId: p.id, title: 'Write guide', assigneeId: a.id })
    ).json<TaskDetail>()
    expect((await patch('agents/' + a.id, { enabled: false, role: 'Editor' })).json().enabled).toBe(
      false,
    )
    expect(
      (await post('tasks', { projectId: p.id, title: 'Assign', assigneeId: a.id })).statusCode,
    ).toBe(409)
    expect((await del('agents/' + store.agents()[0].id)).statusCode).toBe(409)
    expect((await del('agents/' + a.id)).statusCode).toBe(204)
    expect(store.task(job.id).assigneeId).toBeNull()
    expect(store.activity({ type: 'agent.created' })).toHaveLength(6)
  })
  it('preserves task dependency integrity and rejects cycles, illegal edits and cross-project links', async () => {
    const p = await project(),
      a = await task(p.id, 'First'),
      b = await task(p.id, 'Second', [a.id]),
      c = await task(p.id, 'Third', [b.id])
    expect((await patch('tasks/' + a.id, { dependencies: [c.id] })).json().error.code).toBe(
      'DEPENDENCY_CYCLE',
    )
    expect((await del('tasks/' + a.id)).statusCode).toBe(409)
    mkdirSync(join(base, 'second'))
    const other = (
      await post('projects', { name: 'Second', path: join(base, 'second') })
    ).json<Project>()
    expect(
      (await post('tasks', { title: 'Cross-project', projectId: other.id, dependencies: [c.id] }))
        .statusCode,
    ).toBe(400)
    const updated = await patch('tasks/' + a.id, {
      priority: 'Critical',
      dueAt: '2026-12-01T01:30:00+01:00',
    })
    expect(updated.json().dueAt).toBe('2026-12-01T00:30:00.000Z')
    expect((await patch('tasks/' + a.id, { status: 'Completed' })).statusCode).toBe(400)
    expect((await del('tasks/' + c.id)).statusCode).toBe(204)
    expect((await patch('projects/' + p.id, { status: 'Archived' })).statusCode).toBe(200)
    expect((await post('tasks', { title: 'Archived', projectId: p.id })).statusCode).toBe(409)
  })
  it('publishes events only after commit and redacts secrets from persisted activity', () => {
    const emitted: string[] = []
    store.bus.subscribe((e) => emitted.push(e.type))
    expect(() =>
      store.transaction(() => {
        store.event('system.error', 'token=example')
        throw Error('rollback')
      }),
    ).toThrow()
    expect(store.activity({ type: 'system.error' })).toEqual([])
    expect(emitted).toEqual([])
    store.transaction(() => {
      store.event('system.error', 'API_KEY=topsecret and Bearer cred')
      expect(emitted).toEqual([])
    })
    expect(emitted).toEqual(['system.error'])
    expect(store.activity({ type: 'system.error' })[0].description).toBe(
      'API_KEY=[REDACTED] and Bearer [REDACTED]',
    )
    expect(redact('ghp_abcdefghijklmnop')).toBe('[REDACTED]')
  })
  it('uses persisted metrics, zero-fills UTC dates and reports actual run outcomes', async () => {
    const first = (await app.inject('/api/dashboard')).json()
    expect(first).toMatchObject({
      projectCount: 0,
      agentCount: 5,
      runningCount: 0,
      completedCount: 0,
      failedCount: 0,
    })
    expect(first.trend).toHaveLength(7)
    const p = await project(),
      job = await task(p.id),
      now = new Date().toISOString(),
      old = '2000-01-01T00:00:00.000Z'
    store.db.prepare("UPDATE tasks SET status='Completed' WHERE id=?").run(job.id)
    store.db
      .prepare(
        "INSERT INTO task_runs (id,task_id,status,stage,progress,started_at,finished_at,created_at,updated_at) VALUES ('one',?,'Completed','complete',100,?,?,?,?)",
      )
      .run(job.id, now, now, now, now)
    store.db
      .prepare(
        "INSERT INTO task_logs (id,task_id,run_id,level,message,created_at,updated_at) VALUES ('log',?,'one','info','A message',?,?)",
      )
      .run(job.id, old, old)
    expect((await app.inject('/api/tasks/' + job.id + '/logs?runId=one')).json()).toHaveLength(1)
    await patch('settings', { retentionDays: 2 })
    expect(store.logs(job.id)).toHaveLength(0)
    const latest = (await app.inject('/api/dashboard')).json()
    expect(latest.completedCount).toBe(1)
    expect(latest.trend.at(-1)).toMatchObject({ date: now.slice(0, 10), completed: 1, failed: 0 })
    expect(
      (await app.inject('/api/activity?type=project.created&limit=1')).json()[0].projectId,
    ).toBe(p.id)
    expect((await app.inject('/api/tasks/' + job.id + '/logs?runId=missing')).statusCode).toBe(404)
  })
  it('rejects unknown fields, invalid dates and unbounded settings', async () => {
    expect((await patch('settings', { retryLimit: -1 })).statusCode).toBe(400)
    expect((await patch('settings', { maxConcurrency: 999 })).statusCode).toBe(400)
    expect((await patch('settings', { dataDir: 'elsewhere' })).statusCode).toBe(400)
    expect((await patch('settings', {})).statusCode).toBe(400)
    expect((await app.inject('/api/tasks?unexpected=key')).statusCode).toBe(400)
    const p = await project()
    expect(
      (await post('tasks', { title: 'Deadline', projectId: p.id, dueAt: 'tomorrow' })).statusCode,
    ).toBe(400)
  })
})
