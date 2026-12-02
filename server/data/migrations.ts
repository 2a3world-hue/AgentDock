import type { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'

const statusValues =
  "'Pending','Planning','Ready','Running','WaitingApproval','Completed','Failed','Cancelled'"
const migrations = [
  `CREATE TABLE projects(
    id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
    path TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active','Archived')),
    last_active_at TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE agents(
    id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
    icon TEXT NOT NULL DEFAULT 'bot', status TEXT NOT NULL DEFAULT 'Idle' CHECK(status IN ('Idle','Planning','Running','Waiting','Completed','Failed')),
    capabilities TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(capabilities)), enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN(0,1)),
    system_role TEXT UNIQUE, last_active_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE tasks(
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', assignee_id TEXT REFERENCES agents(id) ON DELETE SET NULL,
    priority TEXT NOT NULL DEFAULT 'Medium' CHECK(priority IN('Low','Medium','High','Critical')), due_at TEXT,
    status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN(${statusValues})), created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE task_dependencies(
    task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, depends_on_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(task_id,depends_on_id), CHECK(task_id != depends_on_id)
  ) STRICT;
  CREATE TABLE task_runs(
    id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK(status IN(${statusValues})), stage TEXT NOT NULL, progress INTEGER NOT NULL DEFAULT 0 CHECK(progress BETWEEN 0 AND 100),
    agent_id TEXT REFERENCES agents(id) ON DELETE SET NULL, plan TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(plan)),
    report TEXT, error TEXT, started_at TEXT NOT NULL, finished_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE task_logs(
    id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    run_id TEXT NOT NULL REFERENCES task_runs(id) ON DELETE CASCADE, agent_id TEXT REFERENCES agents(id) ON DELETE SET NULL,
    level TEXT NOT NULL CHECK(level IN('info','warn','error')), message TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE activity_events(
    id TEXT PRIMARY KEY, type TEXT NOT NULL, description TEXT NOT NULL,
    project_id TEXT REFERENCES projects(id) ON DELETE SET NULL, task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
    agent_id TEXT REFERENCES agents(id) ON DELETE SET NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE settings(
    id TEXT PRIMARY KEY CHECK(id='workspace'), app_name TEXT NOT NULL, theme TEXT NOT NULL, language TEXT NOT NULL,
    max_concurrency INTEGER NOT NULL, speed TEXT NOT NULL, retry_limit INTEGER NOT NULL, telemetry INTEGER NOT NULL,
    retention_days INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  ) STRICT;`,
  `CREATE INDEX tasks_project ON tasks(project_id);
   CREATE INDEX tasks_status ON tasks(status);
   CREATE INDEX deps_target ON task_dependencies(depends_on_id);
   CREATE INDEX runs_task ON task_runs(task_id,created_at DESC);
   CREATE INDEX runs_finished ON task_runs(finished_at);
   CREATE INDEX logs_run ON task_logs(run_id,created_at);
   CREATE INDEX logs_task ON task_logs(task_id,created_at);
   CREATE INDEX activity_recent ON activity_events(created_at DESC);
   CREATE INDEX activity_project ON activity_events(project_id,created_at DESC);`,
]

const roster = [
  [
    'planner',
    'Planner',
    'Project manager',
    'Breaks down requirements into an actionable execution plan.',
    'workflow',
    ['Requirements', 'Planning', 'Task breakdown'],
  ],
  [
    'developer',
    'Developer',
    'Software engineer',
    'Implements features and turns the approved plan into working changes.',
    'code',
    ['Implementation', 'Refactoring', 'Debugging'],
  ],
  [
    'designer',
    'Designer',
    'Product designer',
    'Designs interfaces and improves the user experience.',
    'palette',
    ['UI design', 'UX', 'Accessibility'],
  ],
  [
    'tester',
    'Tester',
    'QA engineer',
    'Validates expected behavior and records test outcomes.',
    'flask',
    ['Testing', 'Validation', 'Regression'],
  ],
  [
    'reviewer',
    'Reviewer',
    'Code reviewer',
    'Reviews the architecture and evaluates delivery quality.',
    'scan',
    ['Code review', 'Architecture', 'Quality'],
  ],
] as const

export function migrate(db: DatabaseSync) {
  db.exec('BEGIN IMMEDIATE')
  try {
    db.exec(
      'CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL) STRICT',
    )
    const rows = db.prepare('SELECT version FROM schema_migrations ORDER BY version').all()
    if (rows.some((r, i) => r.version !== i + 1) || rows.length > migrations.length)
      throw new Error('This database requires a compatible AgentDock version.')
    const now = new Date().toISOString()
    for (let i = rows.length; i < migrations.length; i++) {
      db.exec(migrations[i]!)
      if (i === 0) {
        db.prepare(
          "INSERT INTO settings VALUES('workspace','AgentDock','dark','en',2,'normal',2,0,30,?,?)",
        ).run(now, now)
        for (const [key, name, role, description, icon, tags] of roster) {
          const id = randomUUID()
          db.prepare(
            'INSERT INTO agents(id,system_role,name,role,description,icon,capabilities,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',
          ).run(id, key, name, role, description, icon, JSON.stringify(tags), now, now)
          db.prepare(
            "INSERT INTO activity_events(id,type,description,agent_id,created_at,updated_at) VALUES(?,'agent.created',?,?,?,?)",
          ).run(randomUUID(), name + ' joined the workspace.', id, now, now)
        }
      }
      db.prepare('INSERT INTO schema_migrations VALUES(?,?)').run(i + 1, now)
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
