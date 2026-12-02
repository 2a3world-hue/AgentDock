import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { AppError } from '../../shared/errors.js'

// A separate SQLite file holds the OS-backed lease. If the process dies the OS
// releases it, allowing another engine to recover runs without a stale PID file.
export function claimWorkspace(directory: string) {
  const lease = new DatabaseSync(join(directory, 'engine-lock.sqlite'))
  try {
    lease.exec('BEGIN EXCLUSIVE')
    return lease
  } catch (error) {
    lease.close()
    if (
      error instanceof Error &&
      'errcode' in error &&
      (error.errcode === 5 || error.errcode === 6)
    ) {
      throw new AppError(
        409,
        'WORKSPACE_BUSY',
        'Another AgentDock process is already running this workspace.',
      )
    }
    throw error
  }
}
