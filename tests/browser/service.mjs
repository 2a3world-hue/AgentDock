// Launch compiled server code with a fresh local database and an OS-assigned port.
import { createApp } from '../../dist/node/server/app.js'
const { app } = await createApp(process.argv[2])
const url = await app.listen({ host: '127.0.0.1', port: 0 })
process.send?.(url)
process.on('disconnect', () => {
  void app.close()
})
