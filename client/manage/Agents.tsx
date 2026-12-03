import { useState } from 'react'
import {
  ArrowRight,
  Bot,
  Check,
  ChevronRight,
  CircleOff,
  ListTodo,
  Pencil,
  Plus,
  Power,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react'
import { agentIcons } from '../../shared/contracts'
import type { Agent, AgentIcon, AgentInput } from '../../shared/contracts'
import { api } from '../api'
import type { WorkspaceProps } from '../workspace'
import {
  AgentGlyph,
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

function AgentForm({
  agent,
  error,
  busy,
  onClose,
  onSave,
}: {
  agent?: Agent
  error: string
  busy: boolean
  onClose: () => void
  onSave: (input: AgentInput) => void
}) {
  const [icon, setIcon] = useState<AgentIcon>(agent?.icon || 'bot')
  return (
    <Modal title={agent ? 'Edit agent' : 'New agent'} busy={busy} onClose={onClose}>
      <form
        onSubmit={(e) => {
          const form = formValues(e)
          const capabilities = [
            ...new Set(
              value(form, 'tags')
                .split(',')
                .map((v) => v.trim())
                .filter(Boolean),
            ),
          ]
          onSave({
            name: value(form, 'name'),
            role: value(form, 'role'),
            description: value(form, 'description'),
            capabilities,
            icon,
            enabled: form.has('enabled'),
          })
        }}
      >
        <div className="mg-form-body">
          <fieldset className="mg-icons">
            <legend>Icon</legend>
            {agentIcons.map((i) => (
              <label key={i} title={i}>
                <input
                  className="mg-sr"
                  type="radio"
                  name="icon"
                  aria-label={i + ' icon'}
                  value={i}
                  checked={icon === i}
                  onChange={() => setIcon(i)}
                />
                <AgentGlyph icon={i} />
              </label>
            ))}
          </fieldset>
          <div className="mg-form-cols">
            <Field label="Agent name">
              <input
                name="name"
                required
                maxLength={100}
                placeholder="e.g. Documenter"
                defaultValue={agent?.name}
              />
            </Field>
            <Field label="Role">
              <input
                name="role"
                required
                maxLength={120}
                placeholder="e.g. Technical writer"
                defaultValue={agent?.role}
              />
            </Field>
          </div>
          <Field label="Description">
            <textarea
              name="description"
              rows={3}
              maxLength={8000}
              defaultValue={agent?.description}
              placeholder="Describe this agent’s responsibilities."
            />
          </Field>
          <Field label="Capabilities" hint="Separate capabilities with commas.">
            <input
              name="tags"
              maxLength={1020}
              defaultValue={agent?.capabilities.join(', ')}
              placeholder="Documentation, API references"
            />
          </Field>
          <label className="mg-check">
            <input type="checkbox" name="enabled" defaultChecked={agent?.enabled ?? true} />
            Enable this agent
          </label>
          <ErrorLine message={error} />
        </div>
        <FormActions
          busy={busy}
          onCancel={onClose}
          submit={agent ? 'Save changes' : 'Create agent'}
        />
      </form>
    </Modal>
  )
}
export function Agents(props: WorkspaceProps) {
  const { data, query, navigate } = props
  const mutation = useMutation(props)
  const [search, setSearch] = useState('')
  const [availability, setAvailability] = useState('')
  const [dialog, setDialog] = useState<'create' | 'edit' | 'delete' | null>(null)
  const selectedId = query.get('agent')
  const agent = data.agents.find((a) => a.id === selectedId)
  const open = (kind: typeof dialog) => {
    mutation.clear()
    setDialog(kind)
  }
  const close = () => open(null)
  const list = data.agents.filter(
    (a) =>
      (!availability || (availability === 'enabled') === a.enabled) &&
      [a.name, a.role, a.description, ...a.capabilities].some((s) =>
        s.toLowerCase().includes(search.trim().toLowerCase()),
      ),
  )
  const assigned = agent ? data.tasks.filter((t) => t.assigneeId === agent.id) : []
  return (
    <section className="page mg-page">
      {selectedId ? (
        <>
          <BackLink onClick={() => navigate('agents')}>All agents</BackLink>
          {agent ? (
            <>
              <PageHead
                title={agent.name}
                body={agent.description || agent.role}
                action={
                  <div className="mg-actions">
                    <button className="btn" onClick={() => open('edit')}>
                      <Pencil size={14} />
                      Edit agent
                    </button>
                    {!agent.systemRole && (
                      <button
                        className="btn mg-icon-only"
                        aria-label="Delete agent"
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
                    <AgentGlyph icon={agent.icon} />
                    {agent.role}
                  </h2>
                  <Status value={agent.enabled ? agent.status : 'Disabled'} />
                </div>
                <Metadata
                  items={[
                    { label: 'Agent ID', value: <code>{agent.id}</code> },
                    { label: 'Origin', value: agent.systemRole ? 'Built-in' : 'Custom' },
                    { label: 'Created', value: dateLabel(agent.createdAt) },
                    {
                      label: 'Last activity',
                      value: agent.lastActiveAt
                        ? dateLabel(agent.lastActiveAt, true)
                        : 'No activity yet',
                    },
                  ]}
                />
                <div className="mg-detail-band">
                  <div>
                    <h3>Capabilities</h3>
                    <div className="mg-tags">
                      {agent.capabilities.length ? (
                        agent.capabilities.map((tag) => <span key={tag}>{tag}</span>)
                      ) : (
                        <span>No capabilities added</span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="mg-detail-band mg-enable">
                  <div>
                    <h3>Availability</h3>
                    <p>
                      {agent.enabled ? 'Available for task assignment.' : 'Disabled for new work.'}
                    </p>
                  </div>
                  <button
                    className="btn"
                    disabled={mutation.busy}
                    onClick={() =>
                      void mutation.run(
                        () => api('/agents/' + agent.id, 'PATCH', { enabled: !agent.enabled }),
                        agent.enabled ? 'Agent disabled' : 'Agent enabled',
                      )
                    }
                  >
                    {agent.enabled ? <CircleOff size={14} /> : <Power size={14} />}{' '}
                    {agent.enabled ? 'Disable' : 'Enable'} agent
                  </button>
                </div>
                {!dialog && <ErrorLine message={mutation.error} />}
              </section>
              <section className="mg-panel">
                <div className="mg-section">
                  <h2>
                    <ListTodo size={17} />
                    Assigned tasks
                  </h2>
                  <span className="mg-count">{assigned.length}</span>
                </div>
                {assigned.length ? (
                  <div className="mg-rows">
                    {assigned.map((t) => (
                      <button
                        key={t.id}
                        className="mg-row"
                        onClick={() => navigate('tasks', { task: t.id })}
                      >
                        <ListTodo size={15} />
                        <strong>{t.title}</strong>
                        <Status value={t.status} />
                        <ChevronRight size={14} />
                      </button>
                    ))}
                  </div>
                ) : (
                  <EmptyPanel
                    icon={ListTodo}
                    title="No assigned tasks"
                    body="Tasks assigned to this agent will appear here."
                  />
                )}
              </section>
            </>
          ) : (
            <EmptyPanel
              icon={Bot}
              title="Agent unavailable"
              body="This agent may have been removed from the workspace."
            />
          )}
        </>
      ) : (
        <>
          <PageHead
            title="Agents"
            body="Configure the agents that plan, build and review your work."
            action={
              <button className="btn primary" onClick={() => open('create')}>
                <Plus size={15} />
                New agent
              </button>
            }
          />
          <div className="mg-toolbar">
            <SearchBox value={search} onChange={setSearch} label="Search agents" />
            <select
              aria-label="Filter agent availability"
              value={availability}
              onChange={(e) => setAvailability(e.target.value)}
            >
              <option value="">All agents</option>
              <option value="enabled">Enabled</option>
              <option value="disabled">Disabled</option>
            </select>
            <span className="mg-count">
              {list.length} {list.length === 1 ? 'agent' : 'agents'}
            </span>
          </div>
          {list.length ? (
            <div className="mg-grid">
              {list.map((a) => (
                <button
                  key={a.id}
                  className="mg-card"
                  onClick={() => navigate('agents', { agent: a.id })}
                >
                  <div className="mg-card-top">
                    <AgentGlyph icon={a.icon} />
                    <Status value={a.enabled ? a.status : 'Disabled'} />
                  </div>
                  <h2>{a.name}</h2>
                  <div className="mg-role">{a.role}</div>
                  <p className="mg-card-description">{a.description || 'No description added.'}</p>
                  <div className="mg-tags">
                    {a.capabilities.slice(0, 3).map((tag) => (
                      <span key={tag}>{tag}</span>
                    ))}
                    {a.capabilities.length > 3 && <span>+{a.capabilities.length - 3}</span>}
                  </div>
                  <div className="mg-card-foot">
                    <span>
                      {a.systemRole ? <Check size={13} /> : <SlidersHorizontal size={13} />}{' '}
                      {a.systemRole ? 'Built-in agent' : 'Custom agent'}
                    </span>
                    <ArrowRight size={14} />
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <EmptyPanel
              icon={Bot}
              title={data.agents.length ? 'No matching agents' : 'Build your agent team'}
              body={
                data.agents.length
                  ? 'Try a different search or availability filter.'
                  : 'Create an agent and describe its role and capabilities.'
              }
            />
          )}
        </>
      )}
      {(dialog === 'create' || (dialog === 'edit' && agent)) && (
        <AgentForm
          agent={dialog === 'edit' ? agent : undefined}
          busy={mutation.busy}
          error={mutation.error}
          onSave={(input) => {
            const edit = dialog === 'edit' && agent
            void mutation.run(
              () => api(edit ? '/agents/' + edit.id : '/agents', edit ? 'PATCH' : 'POST', input),
              edit ? 'Agent updated' : 'Agent created',
              close,
            )
          }}
          onClose={close}
        />
      )}
      {dialog === 'delete' && agent && (
        <Confirm
          title="Delete agent?"
          label="Delete agent"
          body={'Remove “' + agent.name + '” from this workspace?'}
          error={mutation.error}
          busy={mutation.busy}
          onCancel={close}
          onConfirm={() =>
            void mutation.run(
              () => api('/agents/' + agent.id, 'DELETE'),
              'Agent deleted',
              () => {
                close()
                navigate('agents')
              },
            )
          }
        />
      )}
    </section>
  )
}
