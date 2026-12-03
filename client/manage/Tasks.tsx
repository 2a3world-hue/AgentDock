import { useState } from 'react'
import {
  ArrowUpRight,
  Check,
  CircleX,
  ClipboardList,
  Flag,
  ListTodo,
  Pencil,
  Play,
  Plus,
  RotateCw,
  Trash2,
} from 'lucide-react'
import { taskStates } from '../../shared/contracts'
import type { Task, TaskInput, TaskStatus } from '../../shared/contracts'
import { api } from '../api'
import type { WorkspaceProps } from '../workspace'
import {
  BackLink,
  Confirm,
  dateLabel,
  EmptyPanel,
  ErrorLine,
  Metadata,
  PageHead,
  SearchBox,
  stateLabel,
  Status,
  useMutation,
} from './components'
import { TaskForm } from './TaskForm'
import { TaskHistory } from './TaskHistory'

const activeStatuses: TaskStatus[] = ['Pending', 'Planning', 'Ready', 'Running', 'WaitingApproval']
function PriorityMark({ priority }: { priority: string }) {
  return (
    <span className={'mg-priority mg-priority-' + priority.toLowerCase()}>
      <Flag size={12} />
      {priority}
    </span>
  )
}
export function Tasks(props: WorkspaceProps) {
  const { data, navigate, query } = props
  const mutation = useMutation(props)
  const [dialog, setDialog] = useState<'create' | 'edit' | 'delete' | 'cancel' | null>(null)
  const [search, setSearch] = useState('')
  const projectId = query.get('project') || ''
  const filter = query.get('status') || ''
  const selectedId = query.get('task')
  const task = data.tasks.find((t) => t.id === selectedId)
  const fromShortcut = query.get('new') === '1'
  const currentFilters = (): Record<string, string> => {
    const next: Record<string, string> = {}
    if (projectId) next.project = projectId
    if (filter) next.status = filter
    return next
  }
  const open = (kind: typeof dialog) => {
    mutation.clear()
    setDialog(kind)
  }
  const close = () => {
    open(null)
    if (fromShortcut) navigate('tasks', currentFilters())
  }
  const list = data.tasks.filter(
    (t) =>
      (!projectId || t.projectId === projectId) &&
      (!filter ||
        t.status === filter ||
        (filter === 'Executing' && ['Planning', 'Running'].includes(t.status))) &&
      [t.title, t.description, data.agents.find((a) => a.id === t.assigneeId)?.name || ''].some(
        (v) => v.toLowerCase().includes(search.trim().toLowerCase()),
      ),
  )
  const projectName = (id: string) =>
    data.projects.find((p) => p.id === id)?.name || 'Unknown project'
  const agentName = (id: string | null) =>
    data.agents.find((a) => a.id === id)?.name || 'Unassigned'
  function save(input: TaskInput) {
    const edit = dialog === 'edit' && task
    void mutation.run(
      () => api<Task>(edit ? '/tasks/' + edit.id : '/tasks', edit ? 'PATCH' : 'POST', input),
      edit ? 'Task updated' : 'Task created',
      close,
    )
  }
  function action(control: 'execute' | 'approve' | 'retry' | 'cancel') {
    if (!task) return
    const feedback = {
      execute: 'Task queued',
      approve: 'Plan approved',
      retry: 'Retry queued',
      cancel: 'Task cancelled',
    }
    void mutation.run(
      () => api('/tasks/' + task.id + '/' + control, 'POST'),
      feedback[control],
      close,
    )
  }
  function filterBy(key: string, v: string) {
    const next = currentFilters()
    if (v) next[key] = v
    else delete next[key]
    navigate('tasks', next)
  }
  return (
    <section className="page mg-page">
      {selectedId ? (
        <>
          <BackLink onClick={() => navigate('tasks', currentFilters())}>All tasks</BackLink>
          {task ? (
            <>
              <PageHead
                title={task.title}
                body={task.description || undefined}
                action={
                  <div className="mg-actions">
                    {task.status === 'Pending' && (
                      <button className="btn" onClick={() => open('edit')}>
                        <Pencil size={14} />
                        Edit task
                      </button>
                    )}
                    {['Pending', 'Cancelled', 'Failed', 'Completed'].includes(task.status) && (
                      <button
                        className="btn mg-icon-only"
                        title="Delete task"
                        aria-label="Delete task"
                        onClick={() => open('delete')}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                }
              />
              <section className="mg-panel">
                <div className="mg-section">
                  <h2>
                    <ListTodo size={17} />
                    Task details
                  </h2>
                  <Status value={task.status} />
                </div>
                <Metadata
                  items={[
                    {
                      label: 'Project',
                      value: (
                        <button
                          className="mg-text-btn"
                          onClick={() => navigate('projects', { project: task.projectId })}
                        >
                          {projectName(task.projectId)}
                          <ArrowUpRight size={13} />
                        </button>
                      ),
                    },
                    {
                      label: 'Assignee',
                      value: task.assigneeId ? (
                        <button
                          className="mg-text-btn"
                          onClick={() => navigate('agents', { agent: task.assigneeId! })}
                        >
                          {agentName(task.assigneeId)}
                          <ArrowUpRight size={13} />
                        </button>
                      ) : (
                        'Unassigned'
                      ),
                    },
                    { label: 'Priority', value: <PriorityMark priority={task.priority} /> },
                    {
                      label: 'Due date',
                      value: task.dueAt ? dateLabel(task.dueAt, true) : 'No due date',
                    },
                    { label: 'Created', value: dateLabel(task.createdAt, true) },
                    { label: 'Last updated', value: dateLabel(task.updatedAt, true) },
                    {
                      label: 'Depends on',
                      value: task.dependencies.length ? (
                        <div className="mg-dep-links">
                          {task.dependencies.map((dep) => (
                            <button
                              key={dep}
                              className="mg-text-btn"
                              onClick={() => navigate('tasks', { task: dep })}
                            >
                              {data.tasks.find((t) => t.id === dep)?.title || dep}
                              <ArrowUpRight size={12} />
                            </button>
                          ))}
                        </div>
                      ) : (
                        'No dependencies'
                      ),
                    },
                  ]}
                />
                <div className="mg-detail-band mg-actions">
                  <button
                    className="btn"
                    onClick={() => navigate('command', { task: task.id, project: task.projectId })}
                  >
                    Command Center
                    <ArrowUpRight size={14} />
                  </button>
                  {task.status === 'Pending' && (
                    <button
                      className="btn primary"
                      disabled={mutation.busy}
                      onClick={() => action('execute')}
                    >
                      <Play size={14} />
                      Execute task
                    </button>
                  )}
                  {task.status === 'WaitingApproval' && (
                    <button
                      className="btn primary"
                      disabled={mutation.busy}
                      onClick={() => action('approve')}
                    >
                      <Check size={14} />
                      Approve plan
                    </button>
                  )}
                  {task.status === 'Failed' && (
                    <button
                      className="btn primary"
                      disabled={mutation.busy}
                      onClick={() => action('retry')}
                    >
                      <RotateCw size={14} />
                      Retry task
                    </button>
                  )}
                  {activeStatuses.includes(task.status) && (
                    <button className="btn" disabled={mutation.busy} onClick={() => open('cancel')}>
                      <CircleX size={14} />
                      Cancel task
                    </button>
                  )}
                </div>
                {!dialog && <ErrorLine message={mutation.error} />}
              </section>
              <TaskHistory
                key={task.id}
                id={task.id}
                revision={
                  task.updatedAt + (data.activity.find((e) => e.taskId === task.id)?.id || '')
                }
                agents={data.agents}
              />
            </>
          ) : (
            <EmptyPanel
              icon={ClipboardList}
              title="Task unavailable"
              body="This task may have been removed from its project."
            />
          )}
        </>
      ) : (
        <>
          <PageHead
            title="Tasks"
            body="Track assignments, dependencies and execution history across your workspace."
            action={
              <button className="btn primary" onClick={() => open('create')}>
                <Plus size={15} />
                New task
              </button>
            }
          />
          <div className="mg-toolbar">
            <SearchBox label="Search tasks" value={search} onChange={setSearch} />
            <select
              aria-label="Filter by project"
              value={projectId}
              onChange={(e) => filterBy('project', e.target.value)}
            >
              <option value="">All projects</option>
              {data.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter task status"
              value={filter}
              onChange={(e) => filterBy('status', e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="Executing">Planning or running</option>
              {taskStates.map((s) => (
                <option key={s} value={s}>
                  {stateLabel(s)}
                </option>
              ))}
            </select>
            <span className="mg-count">
              {list.length} {list.length === 1 ? 'task' : 'tasks'}
            </span>
          </div>
          {list.length ? (
            <div className="mg-table-wrap">
              <table className="mg-table">
                <thead>
                  <tr>
                    <th>Task</th>
                    <th>Project</th>
                    <th>Status</th>
                    <th>Assignee</th>
                    <th>Priority</th>
                    <th>Due date</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((t) => (
                    <tr key={t.id}>
                      <td>
                        <button
                          className="mg-task-link"
                          onClick={() => navigate('tasks', { ...currentFilters(), task: t.id })}
                        >
                          {t.title}
                        </button>
                      </td>
                      <td>{projectName(t.projectId)}</td>
                      <td>
                        <Status value={t.status} />
                      </td>
                      <td>{agentName(t.assigneeId)}</td>
                      <td>
                        <PriorityMark priority={t.priority} />
                      </td>
                      <td>{dateLabel(t.dueAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyPanel
              icon={ClipboardList}
              title={data.tasks.length ? 'No matching tasks' : 'No tasks yet'}
              body={
                data.tasks.length
                  ? 'Try another search, project or status.'
                  : 'Create a task to assign work, set a priority and track its execution.'
              }
            />
          )}
        </>
      )}
      {(dialog === 'create' || fromShortcut || (dialog === 'edit' && task)) && (
        <TaskForm
          data={data}
          task={dialog === 'edit' ? task : undefined}
          project={projectId}
          busy={mutation.busy}
          error={mutation.error}
          onClose={close}
          onSave={save}
          onProject={() => {
            close()
            navigate('projects', { new: '1' })
          }}
        />
      )}
      {dialog === 'delete' && task && (
        <Confirm
          title="Delete task?"
          label="Delete task"
          body={
            'Permanently remove “' + task.title + '” and its execution history from this project?'
          }
          busy={mutation.busy}
          error={mutation.error}
          onCancel={close}
          onConfirm={() =>
            void mutation.run(
              () => api('/tasks/' + task.id, 'DELETE'),
              'Task deleted',
              () => {
                close()
                navigate('tasks', currentFilters())
              },
            )
          }
        />
      )}
      {dialog === 'cancel' && task && (
        <Confirm
          title="Cancel task?"
          label="Cancel task"
          body={
            'Stop further execution of “' +
            task.title +
            '”? Its existing history will remain available.'
          }
          busy={mutation.busy}
          error={mutation.error}
          onCancel={close}
          onConfirm={() => action('cancel')}
        />
      )}
    </section>
  )
}
