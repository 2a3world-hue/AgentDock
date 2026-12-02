import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Store } from '../server/data/store.js'
import { Engine } from '../server/engine/index.js'
import { MockProvider } from '../server/engine/provider.js'
import type { TaskStatus, WireEvent } from '../shared/contracts.js'

describe('durable orchestration', () => {
  let directory: string
  let store: Store
  let engine: Engine
  let events: WireEvent[]
  let projectId: string

  function boot() {
    store = new Store(directory)
    const settings = store.settings()
    vi.spyOn(store, 'settings').mockReturnValue({
      ...settings,
      retryLimit: 1,
      speed: 'fast',
      maxConcurrency: 2,
    })
    store.bus.subscribe((event) => events.push(event))
    engine = new Engine(store)
    engine.start()
  }

  function createTask(title = 'Build an interactive game website') {
    const id = randomUUID()
    const time = new Date().toISOString()
    store.db
      .prepare(
        `INSERT INTO tasks
      (id, project_id, title, description, assignee_id, priority, due_at, status, created_at, updated_at)
      VALUES (?, ?, ?, '', NULL, 'Medium', NULL, 'Pending', ?, ?)`,
      )
      .run(id, projectId, title, time, time)
    return id
  }

  function run(id: string) {
    return store.task(id).runs[0]
  }
  function waitFor(id: string, status: TaskStatus) {
    return expect.poll(() => engine.getTaskStatus(id), { timeout: 5000, interval: 20 }).toBe(status)
  }

  beforeEach(() => {
    events = []
    directory = mkdtempSync(join(tmpdir(), 'agentdock-engine-'))
    boot()
    projectId = randomUUID()
    const time = new Date().toISOString()
    store.db
      .prepare(
        `INSERT INTO projects
      (id, name, description, path, status, created_at, updated_at, last_active_at)
      VALUES (?, 'Fixture', '', ?, 'Active', ?, ?, ?)`,
      )
      .run(projectId, directory, time, time, time)
  })

  afterEach(async () => {
    await engine.close()
    store.close()
    rmSync(directory, { recursive: true, force: true })
  })

  it('prevents a second process from dispatching the same SQLite workspace', async () => {
    const id = createTask()
    engine.executeTask(id)
    const otherStore = new Store(directory)
    const other = new Engine(otherStore)
    try {
      expect(() => other.start()).toThrow('already running this workspace')
      expect(run(id).status).toBe('Planning')
    } finally {
      await other.close()
      otherStore.close()
    }
    await waitFor(id, 'WaitingApproval')
  })

  it('requires human approval and persists the report, staged logs, progress and agent events', async () => {
    const id = createTask()
    engine.executeTask(id)
    expect(() => engine.executeTask(id)).toThrow()
    expect(() => engine.approveTask(id)).toThrow()
    await waitFor(id, 'WaitingApproval')
    expect(run(id).plan[0]).toContain('interactive game website')
    expect(run(id).progress).toBe(25)
    await delay(180)
    expect(engine.getTaskStatus(id)).toBe('WaitingApproval')
    engine.approveTask(id)
    await waitFor(id, 'Completed')
    expect(run(id)).toMatchObject({ progress: 100, stage: 'complete' })
    expect(run(id).report).toContain('Outcome: Completed')
    const logRows = store.db
      .prepare('SELECT message FROM task_logs WHERE run_id = ? ORDER BY rowid')
      .all(run(id).id)
    const messages = logRows.map((row) => row.message)
    for (const stage of ['planning', 'development', 'testing', 'review']) {
      expect(messages).toContain(`Started mock ${stage}.`)
    }
    expect(events.map((event) => event.type)).toEqual(
      expect.arrayContaining([
        'task.started',
        'task.progress',
        'task.waiting_approval',
        'task.approved',
        'agent.log',
        'agent.status_changed',
        'task.completed',
      ]),
    )
    expect(
      store.db
        .prepare("SELECT COUNT(*) AS n FROM agents WHERE status IN ('Running','Planning')")
        .get()?.n,
    ).toBe(0)
  })

  it('keeps a user approval gate across restarts and resumes an interrupted stage at its durable checkpoint', async () => {
    const id = createTask()
    engine.executeTask(id)
    await waitFor(id, 'WaitingApproval')
    const originalRunId = run(id).id
    await engine.close()
    store.close()
    boot()
    expect(run(id)).toMatchObject({
      id: originalRunId,
      status: 'WaitingApproval',
      stage: 'approval',
    })
    engine.approveTask(id)
    await expect.poll(() => run(id).progress, { interval: 10, timeout: 3000 }).toBe(39)
    await engine.close()
    store.close()
    boot()
    await waitFor(id, 'Completed')
    expect(store.task(id).runs).toHaveLength(1)
    expect(run(id).id).toBe(originalRunId)
    expect(
      store.db
        .prepare(
          "SELECT COUNT(*) AS n FROM task_logs WHERE run_id=? AND message LIKE 'Loaded the approved plan%'",
        )
        .get(originalRunId)?.n,
    ).toBe(1)
    expect(events.some((event) => event.type === 'task.recovered')).toBe(true)
  })

  it('aborts work on cancellation and guards against late progress writes', async () => {
    const id = createTask()
    engine.enqueue(id)
    expect(engine.getTaskStatus(id)).toBe('Planning')
    engine.cancelTask(id)
    const checkpoint = run(id).progress
    await delay(340)
    expect(run(id)).toMatchObject({ status: 'Cancelled', progress: checkpoint, report: null })
    expect(() => engine.approveTask(id)).toThrow()
    expect(() => engine.retryTask(id)).toThrow()
    expect(events.filter((event) => event.type === 'task.cancelled')).toHaveLength(1)
  })

  it('can pause planning and resume without bypassing the plan gate', async () => {
    const id = createTask()
    engine.executeTask(id)
    engine.pauseTask(id)
    expect(run(id).stage).toBe('paused:planning')
    engine.approveTask(id)
    await waitFor(id, 'WaitingApproval')
    expect(run(id).stage).toBe('approval')
    expect(run(id).plan.length).toBeGreaterThan(0)
    expect(events.some((event) => event.type === 'task.approved')).toBe(false)
  })

  it('reserves each agent exclusively and waits for prerequisite completion', async () => {
    const first = createTask('First')
    const second = createTask('Second')
    const dependent = createTask('Dependent')
    const time = new Date().toISOString()
    store.db
      .prepare(
        `INSERT INTO task_dependencies
      (task_id, depends_on_id, created_at, updated_at) VALUES (?,?,?,?)`,
      )
      .run(dependent, first, time, time)
    engine.executeTask(first)
    engine.executeTask(second)
    engine.executeTask(dependent)
    expect(engine.getQueueStatus()).toEqual(expect.arrayContaining([second, dependent]))
    await waitFor(first, 'WaitingApproval')
    expect(engine.getTaskStatus(dependent)).toBe('Ready')
    engine.approveTask(first)
    await waitFor(first, 'Completed')
    await waitFor(dependent, 'WaitingApproval')
    expect(engine.getTaskStatus(second)).toBe('WaitingApproval')
  })

  it('logs unavailable-agent failures and enforces the configured retry ceiling', async () => {
    store.db.prepare("UPDATE agents SET enabled=0 WHERE system_role='tester'").run()
    const id = createTask()
    engine.executeTask(id)
    await waitFor(id, 'WaitingApproval')
    engine.approveTask(id)
    await waitFor(id, 'Failed')
    const firstRun = run(id)
    expect(firstRun.error).toContain('testing')
    expect(
      store.db
        .prepare("SELECT COUNT(*) AS n FROM task_logs WHERE run_id=? AND level='error'")
        .get(firstRun.id)?.n,
    ).toBe(1)
    engine.retryTask(id)
    await waitFor(id, 'WaitingApproval')
    engine.approveTask(id)
    await waitFor(id, 'Failed')
    expect(run(id).id).not.toBe(firstRun.id)
    expect(store.task(id).runs).toHaveLength(2)
    expect(() => engine.retryTask(id)).toThrow('retry limit')
    expect(events.filter((event) => event.type === 'task.failed')).toHaveLength(2)
  })

  it('implements provider cancellation, status and disposal without external execution', async () => {
    const checkpoint = vi.fn()
    const provider = new MockProvider({ speed: 'normal', progress: 0, onCheckpoint: checkpoint })
    await provider.initialize()
    expect(provider.getStatus()).toBe('Ready')
    const pending = provider.execute('planning', new AbortController().signal)
    provider.cancel()
    await expect(pending).rejects.toThrow()
    expect(checkpoint).not.toHaveBeenCalled()
    await provider.dispose()
    expect(provider.getStatus()).toBe('Disposed')
  })

  it('recovers a failed run with an enabled custom assignee and redacts execution artifacts', async () => {
    const assignee = randomUUID()
    const time = new Date().toISOString()
    store.db
      .prepare(
        `INSERT INTO agents (id,name,role,enabled,created_at,updated_at)
      VALUES (?,'Build specialist','Developer',0,?,?)`,
      )
      .run(assignee, time, time)
    const secret = 'sk-private-test-fixture'
    const id = createTask('Prepare integration with api_key=' + secret)
    store.db.prepare('UPDATE tasks SET assignee_id=? WHERE id=?').run(assignee, id)
    engine.executeTask(id)
    await waitFor(id, 'WaitingApproval')
    engine.approveTask(id)
    await waitFor(id, 'Failed')
    const failed = run(id).id
    store.db.prepare('UPDATE agents SET enabled=1 WHERE id=?').run(assignee)
    engine.retryTask(id)
    await waitFor(id, 'WaitingApproval')
    engine.approveTask(id)
    await waitFor(id, 'Completed')
    const latest = run(id)
    expect(latest.id).not.toBe(failed)
    expect(store.logs(id, latest.id).some((log) => log.agentId === assignee)).toBe(true)
    expect(store.task(id).runs[1].status).toBe('Failed')
    expect(
      JSON.stringify([latest.report, latest.plan, store.logs(id), store.activity({ taskId: id })]),
    ).not.toContain(secret)
  })
})
