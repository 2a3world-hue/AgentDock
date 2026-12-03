import { useState } from 'react'
import { FolderPlus } from 'lucide-react'
import { priorities } from '../../shared/contracts'
import type { Priority, Snapshot, Task, TaskInput } from '../../shared/contracts'
import { EmptyPanel, ErrorLine, Field, FormActions, formValues, Modal, value } from './components'

function localDate(value: string | null | undefined) {
  if (!value) return ''
  const date = new Date(value)
  const local = new Date(+date - date.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 16)
}
interface Props {
  data: Snapshot
  task?: Task
  project?: string | null
  busy: boolean
  error: string
  onClose: () => void
  onProject: () => void
  onSave: (input: TaskInput) => void
}
export function TaskForm({ data, task, project, busy, error, onClose, onProject, onSave }: Props) {
  const projects = data.projects.filter((p) => p.status === 'Active' || p.id === task?.projectId)
  const [projectId, setProjectId] = useState(
    task?.projectId || projects.find((p) => p.id === project)?.id || projects[0]?.id || '',
  )
  const deps = data.tasks.filter((t) => t.projectId === projectId && t.id !== task?.id)
  return (
    <Modal title={task ? 'Edit task' : 'New task'} busy={busy} onClose={onClose}>
      {!projects.length ? (
        <EmptyPanel
          icon={FolderPlus}
          title="Choose a project first"
          body="Create an active project to give this task a local workspace."
          action={
            <button className="btn primary" onClick={onProject}>
              Create project
            </button>
          }
        />
      ) : (
        <form
          onSubmit={(e) => {
            const fields = formValues(e)
            const due = value(fields, 'dueAt')
            onSave({
              title: value(fields, 'title'),
              description: value(fields, 'description'),
              projectId,
              assigneeId: value(fields, 'assigneeId') || null,
              priority: value(fields, 'priority') as Priority,
              dueAt: due ? new Date(due).toISOString() : null,
              dependencies: fields.getAll('dependency').map(String),
            })
          }}
        >
          <div className="mg-form-body">
            <Field label="Task title">
              <input
                name="title"
                required
                maxLength={200}
                defaultValue={task?.title}
                placeholder="What needs to be done?"
              />
            </Field>
            <Field label="Description">
              <textarea
                name="description"
                rows={3}
                maxLength={8000}
                defaultValue={task?.description}
                placeholder="Add context and expected outcomes."
              />
            </Field>
            <div className="mg-form-cols">
              <Field label="Project">
                <select
                  required
                  disabled={Boolean(task)}
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Assignee">
                <select name="assigneeId" defaultValue={task?.assigneeId ?? ''}>
                  <option value="">Unassigned</option>
                  {data.agents
                    .filter((a) => a.enabled || a.id === task?.assigneeId)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                        {a.enabled ? '' : ' (disabled)'}
                      </option>
                    ))}
                </select>
              </Field>
            </div>
            <div className="mg-form-cols">
              <Field label="Priority">
                <select name="priority" defaultValue={task?.priority || 'Medium'}>
                  {priorities.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </Field>
              <Field label="Due date">
                <input name="dueAt" type="datetime-local" defaultValue={localDate(task?.dueAt)} />
              </Field>
            </div>
            {deps.length > 0 && (
              <fieldset className="mg-deps" key={projectId}>
                <legend>Depends on</legend>
                <div>
                  {deps.map((t) => (
                    <label key={t.id} className="mg-check">
                      <input
                        type="checkbox"
                        name="dependency"
                        value={t.id}
                        defaultChecked={task?.dependencies.includes(t.id)}
                      />
                      {t.title}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <ErrorLine message={error} />
          </div>
          <FormActions
            busy={busy}
            onCancel={onClose}
            submit={task ? 'Save changes' : 'Create task'}
          />
        </form>
      )}
    </Modal>
  )
}
