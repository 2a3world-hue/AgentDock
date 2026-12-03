import type { FastifyInstance, FastifyRequest } from 'fastify'
import { readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import { AppError } from '../../shared/errors.js'
import type { AgentExecutor } from '../../shared/contracts.js'
import type { Store } from '../data/store.js'
import { dashboard } from '../data/dashboard.js'
import {
  saveProject,
  localPath,
  deleteProject,
  saveAgent,
  deleteAgent,
  saveTask,
  deleteTask,
  saveSettings,
} from '../data/resources.js'
import {
  parse,
  params,
  noQuery,
  logsQuery,
  activityQuery,
  projectBody,
  agentBody,
  taskBody,
  settingsBody,
  nonempty,
} from './validation.js'

const idOf = (req: FastifyRequest) => parse(params, req.params).id
type ExecutionControls = AgentExecutor & { approveTask(id: string): unknown; schedule(): void }
export async function registerRoutes(
  app: FastifyInstance,
  store: Store,
  engine: ExecutionControls,
) {
  await app.register(
    async (api) => {
      api.addHook('preValidation', async (req) => {
        if (
          !req.routeOptions.url?.endsWith('/activity') &&
          !req.routeOptions.url?.endsWith('/logs')
        )
          parse(noQuery, req.query)
        if (!['PATCH', 'POST'].includes(req.method) && req.body !== undefined)
          parse(noQuery, req.body)
      })
      api.get('/health', async () => ({
        status: 'ok',
        uptime: Math.floor(process.uptime()),
        version: '0.1.0',
      }))
      api.get('/dashboard', async () => dashboard(store))
      api.post('/directories', async (req) => {
        const input = parse(
          z.object({ path: z.string().trim().max(4096).optional() }).strict(),
          req.body,
        )
        const path = localPath(input.path || homedir())
        try {
          const entries = await readdir(path, { withFileTypes: true })
          const directories = entries
            .filter((entry) => entry.isDirectory())
            .map((entry) => ({ name: entry.name, path: join(path, entry.name) }))
            .sort((a, b) => a.name.localeCompare(b.name))
          return { path, parent: dirname(path) === path ? null : dirname(path), directories }
        } catch {
          throw new AppError(
            400,
            'DIRECTORY_UNAVAILABLE',
            'Cannot list this directory. Choose another local path.',
          )
        }
      })
      api.get('/projects', async () => store.projects())
      api.get('/projects/:id', async (req) => store.project(idOf(req)))
      api.post('/projects', async (req, reply) =>
        reply.code(201).send(saveProject(store, parse(projectBody, req.body))),
      )
      api.patch('/projects/:id', async (req) =>
        saveProject(store, nonempty(parse(projectBody.partial(), req.body)), idOf(req)),
      )
      api.delete('/projects/:id', async (req, reply) => {
        deleteProject(store, idOf(req))
        return reply.code(204).send()
      })
      api.get('/agents', async () => store.agents())
      api.get('/agents/:id', async (req) => store.agent(idOf(req)))
      api.post('/agents', async (req, reply) =>
        reply.code(201).send(saveAgent(store, parse(agentBody, req.body))),
      )
      api.patch('/agents/:id', async (req) => {
        const agent = saveAgent(store, nonempty(parse(agentBody.partial(), req.body)), idOf(req))
        engine.schedule()
        return agent
      })
      api.delete('/agents/:id', async (req, reply) => {
        deleteAgent(store, idOf(req))
        return reply.code(204).send()
      })
      api.get('/tasks', async () => store.tasks())
      api.get('/tasks/:id', async (req) => store.task(idOf(req)))
      api.post('/tasks', async (req, reply) =>
        reply.code(201).send(saveTask(store, parse(taskBody, req.body))),
      )
      api.patch('/tasks/:id', async (req) =>
        saveTask(store, nonempty(parse(taskBody.partial(), req.body)), idOf(req)),
      )
      api.delete('/tasks/:id', async (req, reply) => {
        deleteTask(store, idOf(req))
        return reply.code(204).send()
      })
      api.get('/tasks/:id/logs', async (req) =>
        store.logs(idOf(req), parse(logsQuery, req.query).runId),
      )
      const actions = {
        execute: 'executeTask',
        approve: 'approveTask',
        pause: 'pauseTask',
        cancel: 'cancelTask',
        retry: 'retryTask',
      } as const
      for (const [route, method] of Object.entries(actions)) {
        api.post('/tasks/:id/' + route, async (req) => {
          parse(noQuery, req.body ?? {})
          const id = idOf(req)
          await engine[method](id)
          return store.task(id)
        })
      }
      api.get('/activity', async (req) => store.activity(parse(activityQuery, req.query)))
      api.get('/settings', async () => store.settings())
      api.patch('/settings', async (req) => {
        const settings = saveSettings(store, nonempty(parse(settingsBody, req.body)))
        engine.schedule()
        return settings
      })
    },
    { prefix: '/api' },
  )
}
