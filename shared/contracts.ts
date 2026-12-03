export const agentStates = [
  'Idle',
  'Planning',
  'Running',
  'Waiting',
  'Completed',
  'Failed',
] as const
export const taskStates = [
  'Pending',
  'Planning',
  'Ready',
  'Running',
  'WaitingApproval',
  'Completed',
  'Failed',
  'Cancelled',
] as const
export const priorities = ['Low', 'Medium', 'High', 'Critical'] as const
export const agentIcons = ['workflow', 'code', 'palette', 'flask', 'scan', 'bot'] as const
export type AgentStatus = (typeof agentStates)[number]
export type TaskStatus = (typeof taskStates)[number]
export type Priority = (typeof priorities)[number]
export type AgentIcon = (typeof agentIcons)[number]
export interface Entity {
  id: string
  createdAt: string
  updatedAt: string
}
export interface Project extends Entity {
  name: string
  description: string
  path: string
  status: 'Active' | 'Archived'
  lastActiveAt: string
  taskCount: number
}
export interface Agent extends Entity {
  name: string
  role: string
  description: string
  icon: AgentIcon
  status: AgentStatus
  capabilities: string[]
  enabled: boolean
  lastActiveAt: string | null
  systemRole: string | null
}
export interface Task extends Entity {
  projectId: string
  title: string
  description: string
  assigneeId: string | null
  priority: Priority
  dueAt: string | null
  status: TaskStatus
  dependencies: string[]
}
export interface Run extends Entity {
  taskId: string
  status: TaskStatus
  progress: number
  stage: string
  agentId: string | null
  plan: string[]
  report: string | null
  error: string | null
  startedAt: string
  finishedAt: string | null
}
export interface Log extends Entity {
  taskId: string
  runId: string
  agentId: string | null
  level: 'info' | 'error' | 'warn'
  message: string
}
export interface ActivityEvent extends Entity {
  type: string
  projectId: string | null
  taskId: string | null
  agentId: string | null
  description: string
}
export interface Settings {
  appName: string
  theme: 'dark' | 'light' | 'system'
  language: string
  dataDir: string
  maxConcurrency: number
  speed: 'slow' | 'normal' | 'fast'
  retryLimit: number
  telemetry: boolean
  retentionDays: number
}
export interface Health {
  status: 'ok'
  uptime: number
  version: string
}
export interface TaskDetail extends Task {
  runs: Run[]
}
export interface Dashboard {
  projectCount: number
  agentCount: number
  runningCount: number
  completedCount: number
  failedCount: number
  trend: { date: string; completed: number; failed: number }[]
}
export interface Snapshot {
  projects: Project[]
  agents: Agent[]
  tasks: Task[]
  activity: ActivityEvent[]
  settings: Settings
  dashboard: Dashboard
  health: Health
}
export interface ProjectInput {
  name: string
  description?: string
  path: string
  status?: Project['status']
}
export interface AgentInput {
  name: string
  role: string
  description?: string
  icon?: AgentIcon
  capabilities?: string[]
  enabled?: boolean
}
export interface TaskInput {
  projectId: string
  title: string
  description?: string
  assigneeId?: string | null
  priority?: Priority
  dueAt?: string | null
  dependencies?: string[]
}
export interface WireEvent {
  type: string
  timestamp: string
  taskId?: string | null
  projectId?: string | null
  agentId?: string | null
}
export interface AgentProvider {
  initialize(): Promise<void>
  execute(stage: string, signal: AbortSignal): Promise<string>
  cancel(): void
  getStatus(): string
  dispose(): Promise<void>
}
export interface AgentExecutor {
  executeTask(id: string): unknown
  pauseTask(id: string): unknown
  cancelTask(id: string): unknown
  retryTask(id: string): unknown
  getTaskStatus(id: string): TaskStatus
}
export interface TaskScheduler {
  enqueue(id: string): void
  dequeue(id: string): void
  schedule(): void
  getQueueStatus(): string[]
}
export interface EventBus {
  publish(event: WireEvent): void
  subscribe(listener: (event: WireEvent) => void): () => void
}
