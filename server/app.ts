import Fastify from 'fastify'
import websocket from '@fastify/websocket'
import assets from '@fastify/static'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { Store } from './data/store.js'
import { Engine } from './engine/index.js'
import { registerRoutes } from './api/routes.js'
import { AppError } from '../shared/errors.js'

const localNames = new Set(['127.0.0.1', 'localhost', '[::1]'])
export async function createApp(dataDir: string, webDir = resolve('dist/web')) {
  const app = Fastify({ logger: false, bodyLimit: 65536 })
  const store = new Store(dataDir)
  const engine = new Engine(store)
  app.addHook('onRequest', async (req) => {
    const host = req.headers.host ?? 'localhost'
    let valid = false
    try {
      const target = new URL('http://' + host)
      const origin = req.headers.origin && new URL(req.headers.origin)
      valid =
        localNames.has(target.hostname) &&
        (!origin ||
          (origin.protocol === 'http:' && localNames.has(origin.hostname) && origin.host === host))
    } catch {
      /* Invalid Host and Origin values follow the same error path. */
    }
    if (!valid)
      throw new AppError(403, 'LOCAL_ONLY', 'Access this workspace from its local address.')
  })
  app.setErrorHandler((err, req, reply) => {
    if (err instanceof AppError)
      return reply.code(err.status).send({ error: { code: err.code, message: err.message } })
    const statusCode =
      err && typeof err === 'object' && 'statusCode' in err ? Number(err.statusCode) : 0
    if (statusCode >= 400 && statusCode < 500)
      return reply.code(statusCode).send({
        error: {
          code: 'INVALID_REQUEST',
          message: 'The request could not be processed. Check the input and try again.',
        },
      })
    store.event(
      'system.error',
      'An unexpected error occurred while handling ' +
        req.method +
        ' ' +
        (req.routeOptions.url ?? 'a request') +
        '.',
    )
    return reply.code(500).send({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'The local service encountered an error. Review the activity log.',
      },
    })
  })
  await app.register(websocket, { options: { maxPayload: 4096 } })
  app.get('/ws', { websocket: true }, (socket) => {
    const unsubscribe = store.bus.subscribe((event) => {
      if (socket.readyState === 1) socket.send(JSON.stringify(event))
    })
    socket.on('close', unsubscribe)
    socket.on('error', unsubscribe)
    socket.send(
      JSON.stringify({ type: 'system.status_changed', timestamp: new Date().toISOString() }),
    )
  })
  await registerRoutes(app, store, engine)
  if (existsSync(resolve(webDir, 'index.html'))) await app.register(assets, { root: webDir })
  app.setNotFoundHandler((_req, reply) =>
    reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Resource not found.' } }),
  )
  app.addHook('onClose', async () => {
    await engine.close()
    store.close()
  })
  try {
    engine.start()
    await app.ready()
  } catch (error) {
    await app.close()
    throw error
  }
  return { app, store, engine }
}
