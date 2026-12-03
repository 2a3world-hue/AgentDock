import { test as base, expect } from '@playwright/test'
import { fork, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
interface Instance {
  url: string
  projectDir: string
  restart: () => Promise<void>
}
export const test = base.extend<{ instance: Instance }>({
  instance: async ({ baseURL: _baseURL }, use) => {
    const root = await mkdtemp(join(tmpdir(), 'agentdock-browser-'))
    const projectDir = join(root, 'project')
    await mkdir(projectDir)
    let child: ChildProcess | undefined
    const instance = {
      url: '',
      projectDir,
      restart: async () => {
        await stop()
        await start()
      },
    }
    async function start() {
      child = fork(resolve('tests/browser/service.mjs'), [join(root, 'data')], {
        stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
        execArgv: [],
      })
      const ready = await Promise.race([
        once(child, 'message'),
        once(child, 'exit').then(([code]) => {
          throw new Error('Test service exited before ready: ' + code)
        }),
      ])
      instance.url = String(ready[0])
    }
    async function stop() {
      if (child && child.exitCode === null && child.signalCode === null) {
        const exited = once(child, 'exit')
        child.kill()
        await exited
      }
    }
    try {
      await start()
      await use(instance)
    } finally {
      await stop()
      await rm(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 150 })
    }
  },
})
export { expect }
