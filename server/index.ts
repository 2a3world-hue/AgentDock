import { resolve } from 'node:path'
import { createApp } from './app.js'
const dataDir = resolve(process.env.AGENTDOCK_DATA_DIR || '.agentdock')
const port = Number(process.env.AGENTDOCK_PORT || '4317')
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error('AGENTDOCK_PORT must be a valid port.')
const { app } = await createApp(dataDir)
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => {
    void app.close()
  })
try {
  const url = await app.listen({ host: '127.0.0.1', port })
  console.log('AgentDock listening at ' + url)
} catch (error) {
  await app.close()
  throw error
}
