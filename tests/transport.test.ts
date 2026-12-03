import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../server/app.js'
import type { Agent, Log, Project, TaskDetail, WireEvent } from '../shared/contracts.js'

interface Subscription {
  socket: WebSocket
  events: WireEvent[]
}

describe('production HTTP and WebSocket transport', () => {
  let directory: string
  let service: Awaited<ReturnType<typeof createApp>>
  let origin: string
  let subscriptions: Subscription[]

  async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
    const response = await fetch(origin + '/api' + path, {
      method,
      headers: body === undefined ? { origin } : { origin, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const result = await response.json()
    expect(response.ok, JSON.stringify(result)).toBe(true)
    return result as T
  }

  function subscribe(): Subscription {
    const socket = new WebSocket(origin.replace('http:', 'ws:') + '/ws')
    const events: WireEvent[] = []
    socket.addEventListener('message', (message) =>
      events.push(JSON.parse(String(message.data)) as WireEvent),
    )
    const subscription = { socket, events }
    subscriptions.push(subscription)
    return subscription
  }

  function received(subscription: Subscription, type: string, taskId?: string) {
    return expect
      .poll(
        () =>
          subscription.events.some(
            (event) => event.type === type && (!taskId || event.taskId === taskId),
          ),
        { interval: 20, timeout: 6000 },
      )
      .toBe(true)
  }

  async function disconnect(subscription: Subscription) {
    if (subscription.socket.readyState === WebSocket.CLOSED) return
    const closed = new Promise<void>((resolve) =>
      subscription.socket.addEventListener('close', () => resolve(), { once: true }),
    )
    subscription.socket.close()
    await closed
  }

  async function prepare() {
    await request('/settings', 'PATCH', { speed: 'fast' })
    return request<Project>('/projects', 'POST', { name: 'Transport fixture', path: directory })
  }
  function task(projectId: string, title: string) {
    return request<TaskDetail>('/tasks', 'POST', { projectId, title })
  }

  beforeEach(async () => {
    directory = mkdtempSync(join(tmpdir(), 'agentdock-transport-'))
    subscriptions = []
    service = await createApp(directory, join(directory, 'web'))
    origin = await service.app.listen({ host: '127.0.0.1', port: 0 })
  })
  afterEach(async () => {
    await Promise.all(subscriptions.map(disconnect))
    await service.app.close()
    rmSync(directory, { recursive: true, force: true })
  })

  it('pushes all specified event types and exposes the committed run and logs over REST', async () => {
    const live = subscribe()
    await received(live, 'system.status_changed')
    const project = await prepare()
    const completed = await task(project.id, 'Prepare a local mock delivery')
    await request('/tasks/' + completed.id + '/execute', 'POST')
    await received(live, 'task.waiting_approval', completed.id)
    await request('/tasks/' + completed.id + '/approve', 'POST')
    await received(live, 'task.completed', completed.id)
    const saved = await request<TaskDetail>('/tasks/' + completed.id)
    expect(saved.status).toBe('Completed')
    const run = saved.runs[0]
    expect(run.report).toContain('Outcome: Completed')
    const logs = await request<Log[]>('/tasks/' + saved.id + '/logs?runId=' + run.id)
    expect(logs.length).toBeGreaterThan(4)
    expect(logs.every((log) => log.runId === run.id)).toBe(true)
    for (const type of [
      'task.created',
      'task.started',
      'task.progress',
      'agent.status_changed',
      'agent.log',
    ]) {
      await received(live, type, completed.id)
    }
    const trace = live.events.filter((event) => event.taskId === completed.id)
    expect(
      trace.every(
        (event) => event.projectId === project.id && Number.isFinite(Date.parse(event.timestamp)),
      ),
    ).toBe(true)
    expect(trace.find((event) => event.type === 'agent.log' && event.agentId)).toBeDefined()

    const cancelled = await task(project.id, 'Cancel an active task')
    await request('/tasks/' + cancelled.id + '/execute', 'POST')
    await request('/tasks/' + cancelled.id + '/cancel', 'POST')
    await received(live, 'task.cancelled', cancelled.id)
    const planner = (await request<Agent[]>('/agents')).find(
      (agent) => agent.systemRole === 'planner',
    )!
    await request('/agents/' + planner.id, 'PATCH', { enabled: false })
    const failed = await task(project.id, 'Require a disabled planner')
    await request('/tasks/' + failed.id + '/execute', 'POST')
    await received(live, 'task.failed', failed.id)
    expect((await request<TaskDetail>('/tasks/' + failed.id)).runs[0].error).toBeTruthy()
  })

  it('lets a reconnected client retrieve changes missed while disconnected', async () => {
    const first = subscribe()
    await received(first, 'system.status_changed')
    const project = await prepare()
    const detached = await task(project.id, 'Continue when the browser disconnects')
    await request('/tasks/' + detached.id + '/execute', 'POST')
    await received(first, 'task.waiting_approval', detached.id)
    await disconnect(first)
    await request('/tasks/' + detached.id + '/approve', 'POST')
    await expect
      .poll(async () => (await request<TaskDetail>('/tasks/' + detached.id)).status, {
        interval: 30,
        timeout: 5000,
      })
      .toBe('Completed')
    expect(first.events.some((event) => event.type === 'task.completed')).toBe(false)

    const second = subscribe()
    await received(second, 'system.status_changed')
    const snapshot = await request<TaskDetail>('/tasks/' + detached.id)
    expect(snapshot.runs[0]).toMatchObject({ progress: 100, status: 'Completed' })
    expect(snapshot.runs[0].report).toBeTruthy()
    const next = await task(project.id, 'Notify the new connection')
    await received(second, 'task.created', next.id)
  })

  it('allows the local application origin and rejects foreign origins and hostnames', async () => {
    expect(await request('/health')).toMatchObject({ status: 'ok' })
    const rejected = await fetch(origin + '/api/settings', {
      method: 'PATCH',
      headers: { origin: 'https://example.invalid', 'content-type': 'application/json' },
      body: JSON.stringify({ appName: 'Unaccepted change' }),
    })
    expect(rejected.status).toBe(403)
    expect(await rejected.json()).toMatchObject({ error: { code: 'LOCAL_ONLY' } })
    expect(await request('/settings')).toMatchObject({ appName: 'AgentDock' })
    const foreignHost = await service.app.inject({
      url: '/api/health',
      headers: { host: 'example.invalid' },
    })
    expect(foreignHost.statusCode).toBe(403)
    expect(foreignHost.json()).toMatchObject({ error: { code: 'LOCAL_ONLY' } })
    const differentLocalOrigin = await fetch(origin + '/api/health', {
      headers: { origin: 'http://127.0.0.1' },
    })
    expect(differentLocalOrigin.status).toBe(403)
  })
})
