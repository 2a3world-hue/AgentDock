import { z } from 'zod'
import { agentIcons, priorities } from '../../shared/contracts.js'
import { AppError } from '../../shared/errors.js'

const name = z.string().trim().min(1).max(100)
const description = z.string().trim().max(8000)
const id = z.string().trim().min(1).max(128)
export const params = z.object({ id }).strict()
export const noQuery = z.object({}).strict()
export const logsQuery = z.object({ runId: id.optional() }).strict()
export const activityQuery = z
  .object({
    type: z.string().min(1).max(100).optional(),
    projectId: id.optional(),
    taskId: id.optional(),
    agentId: id.optional(),
    limit: z.coerce.number().int().min(1).max(1000).optional(),
  })
  .strict()
export const projectBody = z
  .object({
    name,
    description: description.optional(),
    path: z.string().trim().min(1).max(4096),
    status: z.enum(['Active', 'Archived']).optional(),
  })
  .strict()
export const agentBody = z
  .object({
    name,
    role: z.string().trim().min(1).max(120),
    description: description.optional(),
    icon: z.enum(agentIcons).optional(),
    capabilities: z.array(z.string().trim().min(1).max(50)).max(20).optional(),
    enabled: z.boolean().optional(),
  })
  .strict()
export const taskBody = z
  .object({
    projectId: id,
    title: z.string().trim().min(1).max(200),
    description: description.optional(),
    priority: z.enum(priorities).optional(),
    assigneeId: id.nullable().optional(),
    dueAt: z
      .string()
      .datetime({ offset: true })
      .transform((s) => new Date(s).toISOString())
      .nullable()
      .optional(),
    dependencies: z.array(id).max(100).optional(),
  })
  .strict()
export const settingsBody = z
  .object({
    appName: name,
    theme: z.enum(['dark', 'light', 'system']),
    language: z.literal('en'),
    maxConcurrency: z.number().int().min(1).max(8),
    speed: z.enum(['slow', 'normal', 'fast']),
    retryLimit: z.number().int().min(0).max(5),
    telemetry: z.boolean(),
    retentionDays: z.number().int().min(1).max(365),
  })
  .strict()
  .partial()
export function parse<T extends z.ZodTypeAny>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value)
  if (!result.success) {
    const issue = result.error.issues[0]
    const field = issue.path.join('.') || 'Request'
    throw new AppError(400, 'INVALID_INPUT', field + ': ' + issue.message)
  }
  return result.data
}
export function nonempty<T extends object>(value: T): T {
  if (!Object.keys(value).length)
    throw new AppError(400, 'EMPTY_PATCH', 'Include at least one field to update.')
  return value
}
