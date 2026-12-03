import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
const require = createRequire(import.meta.url)
const vite = resolve(dirname(require.resolve('vite/package.json')), 'bin/vite.js')
const children = [
  spawn(process.execPath, ['--watch', '--import', 'tsx', 'server/index.ts'], { stdio: 'inherit' }),
  spawn(process.execPath, [vite], { stdio: 'inherit' }),
]
let closing = false
function stop(code = 0) {
  if (closing) return
  closing = true
  for (const child of children) child.kill()
  process.exitCode = code
}
children.forEach((child) => child.on('exit', (code) => stop(code ?? 0)))
process.on('SIGINT', () => stop())
process.on('SIGTERM', () => stop())
