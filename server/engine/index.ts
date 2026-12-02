import type {
  AgentExecutor,
  AgentProvider,
  Run,
  TaskDetail,
  TaskScheduler,
} from '../../shared/contracts.js'
import { AppError } from '../../shared/errors.js'
import type { Store } from '../data/store.js'
import { claimWorkspace } from './lease.js'
import { MockProvider, type ProviderFactory } from './provider.js'
import { RunRecords } from './records.js'
import { makePlan, makeReport, nextStage, stages, type Stage } from './stages.js'

interface Job {
  agentId: string
  abort: AbortController
  provider: AgentProvider
  finished: Promise<void>
}

function conflict(message: string): never {
  throw new AppError(409, 'INVALID_TRANSITION', message)
}

export class Engine implements AgentExecutor, TaskScheduler {
  private readonly records: RunRecords
  private readonly jobs = new Map<string, Job>()
  private readonly settling = new Set<Promise<void>>()
  private online = false
  private scheduling = false
  private lease?: ReturnType<typeof claimWorkspace>

  constructor(
    private readonly store: Store,
    private readonly factory: ProviderFactory = (context) => new MockProvider(context),
  ) {
    this.records = new RunRecords(store)
  }

  start() {
    if (this.online) return
    this.lease = claimWorkspace(this.store.settings().dataDir)
    try {
      this.recover()
      this.online = true
      this.schedule()
    } catch (error) {
      this.online = false
      this.lease.close()
      this.lease = undefined
      throw error
    }
  }

  private recover() {
    this.store.transaction(() => {
      // In-memory leases no longer exist after a process restart. The durable
      // stage and percentage identify the first work item still outstanding.
      const interrupted = this.store.db
        .prepare("SELECT id FROM tasks WHERE status IN ('Planning','Running')")
        .all()
      for (const row of interrupted) {
        const task = this.store.task(String(row.id))
        const run = task.runs[0]
        if (!run) continue
        if (run.agentId) this.records.agent(task, run.agentId, 'Idle')
        this.records.update(task, run.id, run.status, { agentId: null })
        this.records.log(
          task,
          run.id,
          null,
          'Server restarted; resuming from the last stored checkpoint.',
        )
        this.records.event(task, 'task.recovered', 'Recovered the durable execution checkpoint.')
      }
      this.store.event('system.status_changed', 'Local orchestration engine is online.')
    })
  }

  async close() {
    this.online = false
    for (const id of this.jobs.keys()) this.release(id)
    await Promise.allSettled(this.settling)
    this.lease?.close()
    this.lease = undefined
  }

  getTaskStatus(id: string) {
    return this.store.task(id).status
  }

  executeTask(id: string) {
    const task = this.store.task(id)
    if (task.status !== 'Pending') conflict('Only pending tasks can be executed.')
    this.queue(task, false)
  }

  retryTask(id: string) {
    const task = this.store.task(id)
    if (task.status !== 'Failed') conflict('Only failed tasks can be retried.')
    if (task.runs.length - 1 >= this.store.settings().retryLimit) {
      throw new AppError(409, 'RETRY_LIMIT', 'The configured retry limit has been reached.')
    }
    this.queue(task, true)
  }

  private queue(task: TaskDetail, retry: boolean) {
    const project = this.store.db
      .prepare('SELECT status FROM projects WHERE id = ?')
      .get(task.projectId)
    if (project?.status !== 'Active') conflict('Activate the project before starting a run.')
    this.store.transaction(() => {
      const runId = this.records.create(task)
      this.records.update(task, runId, 'Ready')
      const blocked = this.hasOpenDependencies(task.id)
      this.records.log(
        task,
        runId,
        null,
        blocked
          ? 'Queued; waiting for prerequisite tasks to complete.'
          : 'Run accepted by the local scheduler.',
      )
      this.records.event(
        task,
        retry ? 'task.retried' : 'task.queued',
        retry ? 'Created a fresh execution attempt.' : 'Task entered the execution queue.',
      )
    })
    this.schedule()
  }

  approveTask(id: string) {
    const task = this.store.task(id)
    const run = task.runs[0]
    if (!run || task.status !== 'WaitingApproval')
      conflict('This task is not waiting for approval.')
    const resuming = run.stage.startsWith('paused:')
    if (!resuming && (run.stage !== 'approval' || !run.plan.length))
      conflict('A generated plan is required before approval.')
    const stage = resuming ? run.stage.slice('paused:'.length) : 'approved'
    const status =
      stage === 'planning'
        ? 'Planning'
        : ['testing', 'review', 'development'].includes(stage)
          ? 'Running'
          : 'Ready'
    this.store.transaction(() => {
      this.records.update(task, run.id, status, { stage, agentId: null })
      const message = resuming
        ? 'User resumed the paused stage.'
        : 'User approved the execution plan.'
      this.records.log(task, run.id, null, message)
      this.records.event(task, resuming ? 'task.resumed' : 'task.approved', message)
    })
    this.schedule()
  }

  pauseTask(id: string) {
    const task = this.store.task(id)
    const run = task.runs[0]
    if (!run || !['Ready', 'Planning', 'Running'].includes(task.status))
      conflict('Only queued or active runs can be paused.')
    this.store.transaction(() => {
      this.records.update(task, run.id, 'WaitingApproval', {
        stage: 'paused:' + run.stage,
        agentId: null,
      })
      if (run.agentId) this.records.agent(task, run.agentId, 'Idle')
      this.records.log(task, run.id, null, 'Execution paused at the last completed checkpoint.')
      this.records.event(task, 'task.paused', 'User paused the execution.')
    })
    this.release(id)
    this.schedule()
  }

  cancelTask(id: string) {
    const task = this.store.task(id)
    if (['Completed', 'Failed', 'Cancelled'].includes(task.status))
      conflict('The task has already finished.')
    const run = task.runs[0]
    this.store.transaction(() => {
      this.records.update(task, run?.id ?? null, 'Cancelled', {
        stage: 'cancelled',
        agentId: null,
        finishedAt: new Date().toISOString(),
      })
      if (run) {
        if (run.agentId) this.records.agent(task, run.agentId, 'Idle')
        this.records.log(task, run.id, null, 'User cancelled this run.', 'warn')
      }
      this.records.event(task, 'task.cancelled', 'Task cancelled by user.')
    })
    this.release(id)
    this.schedule()
  }

  enqueue(id: string) {
    this.executeTask(id)
  }

  dequeue(id: string) {
    if (this.getTaskStatus(id) !== 'Ready')
      conflict('Only queued tasks can be removed from the queue.')
    this.cancelTask(id)
  }

  getQueueStatus() {
    const rows = this.store.db
      .prepare(
        `SELECT id FROM tasks
      WHERE status IN ('Ready','Planning','Running')
      ORDER BY CASE priority WHEN 'Critical' THEN 0 WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END,
      created_at, rowid`,
      )
      .all()
    return rows.map((row) => String(row.id)).filter((id) => !this.jobs.has(id))
  }

  schedule() {
    if (!this.online || this.scheduling) return
    this.scheduling = true
    try {
      const limit = this.store.settings().maxConcurrency
      for (const id of this.getQueueStatus()) {
        if (this.jobs.size >= limit) break
        if (this.hasOpenDependencies(id)) continue
        const task = this.store.task(id)
        const run = task.runs[0]
        if (!run) continue
        const stage = nextStage(run.stage)
        const role = stages[stage].role
        const assignee =
          stage === 'development' && task.assigneeId
            ? this.store.db
                .prepare('SELECT id,enabled FROM agents WHERE id = ?')
                .get(task.assigneeId)
            : this.store.db.prepare('SELECT id,enabled FROM agents WHERE system_role = ?').get(role)
        if (!assignee?.enabled) {
          this.fail(
            task,
            run,
            null,
            `No enabled agent is available for ${stage}. Enable the assigned agent and retry.`,
          )
          continue
        }
        const agentId = String(assignee.id)
        if ([...this.jobs.values()].some((job) => job.agentId === agentId)) continue
        this.launch(task, run, stage, agentId)
      }
    } finally {
      this.scheduling = false
    }
  }

  private hasOpenDependencies(id: string) {
    return !!this.store.db
      .prepare(
        `SELECT 1 FROM task_dependencies d JOIN tasks t ON t.id = d.depends_on_id
      WHERE d.task_id = ? AND t.status <> 'Completed' LIMIT 1`,
      )
      .get(id)
  }

  private release(id: string) {
    const job = this.jobs.get(id)
    if (!job) return
    this.jobs.delete(id)
    job.abort.abort()
    job.provider.cancel()
  }

  private launch(task: TaskDetail, run: Run, stage: Stage, agentId: string) {
    const progress = Math.max(run.progress, stages[stage].start)
    const status = stage === 'planning' ? 'Planning' : 'Running'
    const abort = new AbortController()
    const provider = this.factory({
      speed: this.store.settings().speed,
      progress,
      onCheckpoint: (percent, message) => {
        if (abort.signal.aborted) return
        this.store.transaction(() => {
          this.records.update(task, run.id, status, { progress: percent })
          this.records.log(task, run.id, agentId, message)
          this.records.event(
            task,
            'task.progress',
            `${stage} checkpoint completed (${percent}%).`,
            agentId,
          )
        })
      },
    })
    this.store.transaction(() => {
      this.records.update(task, run.id, status, { stage, progress, agentId })
      this.records.agent(task, agentId, status)
      this.records.log(task, run.id, agentId, `Started mock ${stage}.`)
      this.records.event(
        task,
        stage === 'planning' && run.stage === 'queued' ? 'task.started' : 'task.progress',
        `Entered ${stage}.`,
        agentId,
      )
    })
    const job: Job = { agentId, abort, provider, finished: Promise.resolve() }
    this.jobs.set(task.id, job)
    job.finished = this.work(task, run, stage, job)
    this.settling.add(job.finished)
    void job.finished.then(
      () => this.settling.delete(job.finished),
      () => this.settling.delete(job.finished),
    )
  }

  private async work(task: TaskDetail, run: Run, stage: Stage, job: Job) {
    try {
      await job.provider.initialize()
      job.abort.signal.throwIfAborted()
      const output = await job.provider.execute(stage, job.abort.signal)
      if (!job.abort.signal.aborted) this.advance(task, run, stage, job.agentId, output)
    } catch {
      if (!job.abort.signal.aborted) {
        this.fail(
          task,
          run,
          job.agentId,
          `The local provider failed during ${stage}. Review the run and retry.`,
        )
      }
    } finally {
      try {
        await job.provider.dispose()
      } finally {
        if (this.jobs.get(task.id) === job) this.jobs.delete(task.id)
        this.schedule()
      }
    }
  }

  private advance(task: TaskDetail, run: Run, stage: Stage, agentId: string, output: string) {
    this.store.transaction(() => {
      this.records.log(task, run.id, agentId, output)
      this.records.agent(task, agentId, 'Completed')
      if (stage === 'planning') {
        this.records.update(task, run.id, 'WaitingApproval', {
          stage: 'approval',
          progress: 25,
          agentId: null,
          plan: makePlan(task),
        })
        this.records.event(
          task,
          'task.waiting_approval',
          'Plan prepared. User approval is required before development.',
          agentId,
        )
      } else if (stage === 'review') {
        this.records.update(task, run.id, 'Completed', {
          stage: 'complete',
          progress: 100,
          agentId,
          report: makeReport(task, run.plan),
          finishedAt: new Date().toISOString(),
        })
        this.records.event(
          task,
          'task.completed',
          'Review complete. The mock execution report is available.',
          agentId,
        )
      } else {
        const next = stage === 'development' ? 'testing' : 'review'
        this.records.update(task, run.id, 'Running', {
          stage: next,
          progress: stages[next].start,
          agentId: null,
        })
        this.records.event(task, 'task.progress', `Completed ${stage}. Queued ${next}.`, agentId)
      }
    })
  }

  private fail(task: TaskDetail, run: Run, agentId: string | null, error: string) {
    this.store.transaction(() => {
      this.records.update(task, run.id, 'Failed', {
        error,
        stage: 'failed',
        agentId,
        finishedAt: new Date().toISOString(),
      })
      if (agentId) this.records.agent(task, agentId, 'Failed')
      this.records.log(task, run.id, agentId, error, 'error')
      this.records.event(task, 'task.failed', error, agentId)
    })
  }
}
