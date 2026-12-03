import { useState } from 'react'
import { DirectoryField } from './DirectoryField'
import {
  ArrowRight,
  ChevronRight,
  Clock3,
  Folder,
  FolderGit2,
  FolderOpen,
  ListTodo,
  Pencil,
  Plus,
  Terminal,
  Trash2,
} from 'lucide-react'
import type { Project, ProjectInput } from '../../shared/contracts'
import { api } from '../api'
import type { WorkspaceProps } from '../workspace'
import {
  BackLink,
  Confirm,
  dateLabel,
  EmptyPanel,
  ErrorLine,
  Field,
  FormActions,
  formValues,
  Metadata,
  Modal,
  PageHead,
  SearchBox,
  Status,
  useMutation,
  value,
} from './components'

function ProjectForm({
  project,
  busy,
  error,
  onSave,
  onClose,
}: {
  project?: Project
  busy: boolean
  error: string
  onSave: (input: ProjectInput) => void
  onClose: () => void
}) {
  return (
    <Modal title={project ? 'Edit project' : 'New project'} busy={busy} onClose={onClose}>
      <form
        onSubmit={(event) => {
          const form = formValues(event)
          onSave({
            name: value(form, 'name'),
            description: value(form, 'description'),
            path: value(form, 'path'),
            status: (value(form, 'status') || 'Active') as Project['status'],
          })
        }}
      >
        <div className="mg-form-body">
          <Field label="Project name">
            <input
              name="name"
              required
              maxLength={100}
              defaultValue={project?.name}
              placeholder="e.g. Interface toolkit"
            />
          </Field>
          <DirectoryField initial={project?.path} />
          <Field label="Description">
            <textarea
              name="description"
              maxLength={8000}
              rows={3}
              defaultValue={project?.description}
              placeholder="What are you building?"
            />
          </Field>
          {project && (
            <Field label="Status">
              <select name="status" defaultValue={project.status}>
                <option>Active</option>
                <option>Archived</option>
              </select>
            </Field>
          )}
          <ErrorLine message={error} />
        </div>
        <FormActions
          busy={busy}
          onCancel={onClose}
          submit={project ? 'Save changes' : 'Create project'}
        />
      </form>
    </Modal>
  )
}
export function Projects(props: WorkspaceProps) {
  const { data, navigate, query } = props
  const mutation = useMutation(props)
  const [dialog, setDialog] = useState<'create' | 'edit' | 'delete' | null>(null)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const selectedId = query.get('project')
  const project = data.projects.find((p) => p.id === selectedId)
  const fromShortcut = query.get('new') === '1'
  const open = (kind: typeof dialog) => {
    mutation.clear()
    setDialog(kind)
  }
  const close = () => {
    setDialog(null)
    mutation.clear()
    if (fromShortcut) navigate('projects')
  }
  const create = (
    <button className="btn primary" onClick={() => open('create')}>
      <Plus size={16} />
      New project
    </button>
  )
  const list = data.projects.filter(
    (p) =>
      (!status || p.status === status) &&
      [p.name, p.description, p.path].some((s) =>
        s.toLowerCase().includes(search.trim().toLowerCase()),
      ),
  )
  const tasks = project ? data.tasks.filter((t) => t.projectId === project.id) : []
  function save(input: ProjectInput) {
    const editing = dialog === 'edit' && project
    void mutation.run(
      () =>
        api<Project>(
          editing ? '/projects/' + editing.id : '/projects',
          editing ? 'PATCH' : 'POST',
          input,
        ),
      editing ? 'Project updated' : 'Project created',
      close,
    )
  }
  return (
    <section className="page mg-page">
      {selectedId ? (
        <>
          <BackLink onClick={() => navigate('projects')}>All projects</BackLink>
          {project ? (
            <>
              <PageHead
                title={project.name}
                body={project.description || undefined}
                action={
                  <div className="mg-actions">
                    <button className="btn" onClick={() => open('edit')}>
                      <Pencil size={14} />
                      Edit project
                    </button>
                    <button
                      aria-label="Delete project"
                      className="btn mg-icon-only"
                      onClick={() => open('delete')}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                }
              />
              <section className="mg-panel">
                <div className="mg-section">
                  <h2>
                    <FolderGit2 size={17} />
                    Project details
                  </h2>
                  <Status value={project.status} />
                </div>
                <Metadata
                  items={[
                    { label: 'Local directory', value: <code>{project.path}</code> },
                    { label: 'Tasks', value: project.taskCount },
                    { label: 'Created', value: dateLabel(project.createdAt) },
                    { label: 'Last activity', value: dateLabel(project.lastActiveAt, true) },
                  ]}
                />
              </section>
              <section className="mg-panel">
                <div className="mg-section">
                  <h2>
                    <ListTodo size={17} />
                    Project tasks
                  </h2>
                  <button
                    className="mg-text-btn"
                    onClick={() => navigate('tasks', { project: project.id })}
                  >
                    View tasks
                    <ArrowRight size={14} />
                  </button>
                </div>
                {tasks.length ? (
                  <div className="mg-rows">
                    {tasks.slice(0, 8).map((t) => (
                      <button
                        key={t.id}
                        className="mg-row"
                        onClick={() => navigate('tasks', { task: t.id, project: project.id })}
                      >
                        <ListTodo size={15} />
                        <strong>{t.title}</strong>
                        <Status value={t.status} />
                        <ChevronRight size={15} />
                      </button>
                    ))}
                  </div>
                ) : (
                  <EmptyPanel
                    icon={ListTodo}
                    title="No tasks in this project"
                    body="Create a task to set a priority, choose an agent and start tracking work."
                    action={
                      project.status === 'Active' && (
                        <button
                          className="btn"
                          onClick={() => navigate('tasks', { project: project.id, new: '1' })}
                        >
                          <Plus size={14} />
                          New task
                        </button>
                      )
                    }
                  />
                )}
              </section>
              {project.status === 'Active' && (
                <button
                  className="btn mg-bottom-action"
                  onClick={() => navigate('command', { project: project.id })}
                >
                  <Terminal size={15} />
                  Open Command Center
                  <ArrowRight size={14} />
                </button>
              )}
            </>
          ) : (
            <EmptyPanel
              title="Project unavailable"
              body="This project may have been removed from the workspace."
            />
          )}
        </>
      ) : (
        <>
          <PageHead
            title="Projects"
            body="Manage local directories and the work happening in each project."
            action={create}
          />
          {data.projects.length > 0 && (
            <div className="mg-toolbar">
              <SearchBox label="Search projects" value={search} onChange={setSearch} />
              <select
                aria-label="Filter project status"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="">All statuses</option>
                <option>Active</option>
                <option>Archived</option>
              </select>
              <span className="mg-count">
                {list.length} {list.length === 1 ? 'project' : 'projects'}
              </span>
            </div>
          )}
          {list.length ? (
            <div className="mg-grid">
              {list.map((p) => (
                <button
                  key={p.id}
                  className="mg-card mg-project-card"
                  onClick={() => navigate('projects', { project: p.id })}
                >
                  <div className="mg-card-top">
                    <span className="mg-glyph">
                      <FolderGit2 size={22} />
                    </span>
                    <Status value={p.status} />
                  </div>
                  <h2>{p.name}</h2>
                  <p className="mg-card-description">{p.description || 'No description added.'}</p>
                  <div className="mg-path">
                    <Folder size={13} />
                    <code title={p.path}>{p.path}</code>
                  </div>
                  <div className="mg-card-foot">
                    <span>
                      <ListTodo size={13} />
                      {p.taskCount} {p.taskCount === 1 ? 'task' : 'tasks'}
                    </span>
                    <span>
                      <Clock3 size={13} />
                      {dateLabel(p.lastActiveAt)}
                    </span>
                    <ArrowRight size={14} />
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <EmptyPanel
              icon={FolderOpen}
              title={data.projects.length ? 'No matching projects' : 'Create your first project'}
              body={
                data.projects.length
                  ? 'Adjust the search or status filter.'
                  : 'Connect a local directory to organize its agents, tasks and execution history.'
              }
            />
          )}
        </>
      )}
      {(dialog === 'create' || fromShortcut || (dialog === 'edit' && project)) && (
        <ProjectForm
          project={dialog === 'edit' ? project : undefined}
          busy={mutation.busy}
          error={mutation.error}
          onSave={save}
          onClose={close}
        />
      )}
      {dialog === 'delete' && project && (
        <Confirm
          title="Delete project?"
          label="Delete project"
          body={
            'Remove “' +
            project.name +
            '” and its task history from AgentDock? Your local directory and its files will stay on disk.'
          }
          busy={mutation.busy}
          error={mutation.error}
          onCancel={close}
          onConfirm={() =>
            void mutation.run(
              () => api('/projects/' + project.id, 'DELETE'),
              'Project deleted',
              () => {
                close()
                navigate('projects')
              },
            )
          }
        />
      )}
    </section>
  )
}
