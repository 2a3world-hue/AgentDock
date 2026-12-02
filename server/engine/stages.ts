import type { Task } from '../../shared/contracts.js'
import { redact } from '../data/redact.js'

export type Stage = 'planning' | 'development' | 'testing' | 'review'

interface StageDefinition {
  role: string
  start: number
  steps: readonly { progress: number; message: string }[]
}

export const stages: Record<Stage, StageDefinition> = {
  planning: {
    role: 'planner',
    start: 4,
    steps: [
      { progress: 10, message: 'Parsed the task brief and identified the requested outcome.' },
      { progress: 19, message: 'Prepared implementation, verification and review steps.' },
    ],
  },
  development: {
    role: 'developer',
    start: 30,
    steps: [
      { progress: 39, message: 'Loaded the approved plan into the mock development workspace.' },
      { progress: 51, message: 'Produced a simulated implementation handoff.' },
    ],
  },
  testing: {
    role: 'tester',
    start: 60,
    steps: [
      { progress: 67, message: 'Built a mock verification checklist from the approved plan.' },
      { progress: 75, message: 'Completed the simulated verification checklist.' },
    ],
  },
  review: {
    role: 'reviewer',
    start: 82,
    steps: [
      { progress: 89, message: 'Compared the simulated handoff with the approved scope.' },
      { progress: 96, message: 'Assembled the mock execution report.' },
    ],
  },
}

export function nextStage(checkpoint: string): Stage {
  switch (checkpoint) {
    case 'queued':
    case 'planning':
      return 'planning'
    case 'approved':
    case 'development':
      return 'development'
    case 'testing':
    case 'review':
      return checkpoint
    default:
      throw new Error('Unrecognized run checkpoint')
  }
}

export function makePlan(task: Task): string[] {
  const brief = redact(task.description.trim() || task.title)
    .replace(/\s+/g, ' ')
    .slice(0, 360)
  return [
    `Implement a simulated solution for “${brief}”.`,
    'Verify the simulated result against the task brief and record the checks.',
    'Review the handoff and publish the execution report.',
  ]
}

export function makeReport(task: Task, plan: string[]): string {
  return [
    `Execution report · ${redact(task.title)}`,
    '',
    'Provider: Local Mock',
    'Outcome: Completed',
    '',
    'Approved plan',
    ...plan.map((line, index) => `${index + 1}. ${line}`),
    '',
    'Development delivered the simulated implementation handoff.',
    'Testing completed the mock verification checklist.',
    'Review confirmed the simulated handoff and finalized this report.',
    '',
    'All stages ran locally in simulation. The project directory was untouched.',
  ].join('\n')
}
