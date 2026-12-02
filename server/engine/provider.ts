import { setTimeout as delay } from 'node:timers/promises'
import type { AgentProvider, Settings } from '../../shared/contracts.js'
import { stages, type Stage } from './stages.js'

export interface ProviderContext {
  speed: Settings['speed']
  progress: number
  onCheckpoint: (progress: number, message: string) => void
}
export type ProviderFactory = (context: ProviderContext) => AgentProvider

export class MockProvider implements AgentProvider {
  private state = 'Idle'
  private readonly controller = new AbortController()

  constructor(private readonly context: ProviderContext) {}

  async initialize() {
    this.state = 'Ready'
  }

  async execute(stage: string, signal: AbortSignal): Promise<string> {
    if (!Object.hasOwn(stages, stage)) throw new Error('Unknown mock stage')
    const combined = AbortSignal.any([signal, this.controller.signal])
    combined.throwIfAborted()
    this.state = 'Running'
    const interval = { fast: 140, normal: 1150, slow: 2300 }[this.context.speed]
    for (const step of stages[stage as Stage].steps) {
      // A restart may resume between two durable checkpoints.
      if (step.progress <= this.context.progress) continue
      await delay(interval, undefined, { signal: combined })
      combined.throwIfAborted()
      this.context.onCheckpoint(step.progress, step.message)
    }
    this.state = 'Completed'
    return `Mock ${stage} stage completed.`
  }

  cancel() {
    this.controller.abort()
    this.state = 'Cancelled'
  }

  getStatus() {
    return this.state
  }

  async dispose() {
    this.controller.abort()
    this.state = 'Disposed'
  }
}
