import { count, gte, sql } from 'drizzle-orm'
import { QueryBuilder, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import type { SQLInputValue } from 'node:sqlite'
import type { Dashboard } from '../../shared/contracts.js'
import type { Store } from './store.js'

// These Drizzle projections describe only the columns the read-only analytics queries need.
const projects = sqliteTable('projects', { id: text('id').primaryKey() })
const agents = sqliteTable('agents', { id: text('id').primaryKey() })
const tasks = sqliteTable('tasks', { status: text('status').notNull() })
const runs = sqliteTable('task_runs', {
  status: text('status').notNull(),
  finishedAt: text('finished_at'),
})
const qb = new QueryBuilder()

export function dashboard(store: Store): Dashboard {
  // Drizzle emits SQLite scalar binds here (the only filter is a UTC date).
  const read = <T>(query: { sql: string; params: unknown[] }) =>
    store.all<T>(query.sql, ...(query.params as SQLInputValue[]))
  const total = (table: typeof projects | typeof agents) => {
    const query = qb
      .select({ total: count().as('total') })
      .from(table)
      .toSQL()
    return read<{ total: number }>(query)[0].total
  }
  const grouped = qb
    .select({ status: tasks.status, total: count().as('total') })
    .from(tasks)
    .groupBy(tasks.status)
    .toSQL()
  const counts = Object.fromEntries(
    read<{ status: string; total: number }>(grouped).map((row) => [row.status, row.total]),
  )
  const today = new Date()
  today.setUTCHours(0, 0, 0, 0)
  const trend = Array.from({ length: 7 }, (_, i) => ({
    date: new Date(today.getTime() - (6 - i) * 86400000).toISOString().slice(0, 10),
    completed: 0,
    failed: 0,
  }))
  const day = sql<string>`date(${runs.finishedAt})`
  const groupedRuns = qb
    .select({ date: day.as('date'), status: runs.status, total: count().as('total') })
    .from(runs)
    .where(gte(runs.finishedAt, trend[0].date + 'T00:00:00.000Z'))
    .groupBy(day, runs.status)
    .toSQL()
  for (const row of read<{ date: string; status: string; total: number }>(groupedRuns)) {
    const point = trend.find((item) => item.date === row.date)
    if (point && row.status === 'Completed') point.completed = row.total
    if (point && row.status === 'Failed') point.failed = row.total
  }
  return {
    projectCount: total(projects),
    agentCount: total(agents),
    runningCount: (counts.Planning ?? 0) + (counts.Running ?? 0),
    completedCount: counts.Completed ?? 0,
    failedCount: counts.Failed ?? 0,
    trend,
  }
}
