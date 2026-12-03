import { useState } from 'react'
import { Cpu, HardDrive, Monitor, Plug, Save, Settings2, Shield } from 'lucide-react'
import type { Settings as Config } from '../shared/contracts'
import type { WorkspaceProps } from './workspace'
import { api } from './api'
import { ErrorBox } from './ui'
import { Button } from './components/Button'
const tabs = [
  { name: 'General', Icon: Settings2 },
  { name: 'Execution', Icon: Cpu },
  { name: 'Privacy', Icon: Shield },
  { name: 'Providers', Icon: Plug },
] as const
type Tab = (typeof tabs)[number]['name']
export function Settings({ data, refresh, notify }: WorkspaceProps) {
  const [tab, setTab] = useState<Tab>('General')
  const [draft, setDraft] = useState<Config>(data.settings)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const field = <K extends keyof Config>(key: K, value: Config[K]) =>
    setDraft((old) => ({ ...old, [key]: value }))
  const save = async () => {
    setBusy(true)
    setError('')
    try {
      const { appName, theme, maxConcurrency, speed, retryLimit, telemetry, retentionDays } = draft
      const next = await api<Config>('/settings', 'PATCH', {
        appName,
        theme,
        maxConcurrency,
        speed,
        retryLimit,
        telemetry,
        retentionDays,
      })
      setDraft(next)
      await refresh()
      notify('Workspace settings saved.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save settings.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="page settings-page">
      <header className="page-heading">
        <div>
          <div className="eyebrow">
            <span className="tiny-rule" /> CONFIGURATION
          </div>
          <h1>Settings</h1>
          <p>Manage the application and local execution preferences.</p>
        </div>
      </header>
      <nav className="settings-tabs" aria-label="Settings sections">
        {tabs.map(({ name, Icon }) => (
          <button
            key={name}
            className={tab === name ? 'selected' : ''}
            onClick={() => setTab(name)}
          >
            <Icon size={15} />
            {name}
          </button>
        ))}
      </nav>
      {error && <ErrorBox error={error} />}
      <form
        className="panel settings-card"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <div className="panel-head">
          <h2>
            {tab === 'General' ? (
              <Monitor />
            ) : tab === 'Execution' ? (
              <Cpu />
            ) : tab === 'Privacy' ? (
              <Shield />
            ) : (
              <Plug />
            )}
            {tab}
          </h2>
        </div>
        {tab === 'General' && (
          <>
            <label className="setting-row">
              <span>
                <b>Application name</b>
                <small>Shown in the workspace navigation.</small>
              </span>
              <input
                required
                maxLength={64}
                value={draft.appName}
                onChange={(e) => field('appName', e.target.value)}
              />
            </label>
            <label className="setting-row">
              <span>
                <b>Appearance</b>
                <small>Choose the color theme for your workspace.</small>
              </span>
              <select
                value={draft.theme}
                onChange={(e) => field('theme', e.target.value as Config['theme'])}
              >
                <option value="dark">Dark</option>
                <option value="light">Light</option>
                <option value="system">System</option>
              </select>
            </label>
            <div className="setting-row">
              <span>
                <b>Language</b>
                <small>Additional languages are planned.</small>
              </span>
              <span>English</span>
            </div>
            <div className="setting-row">
              <span>
                <b>Data directory</b>
                <small>Location of the local SQLite database.</small>
              </span>
              <code>{draft.dataDir}</code>
            </div>
          </>
        )}
        {tab === 'Execution' && (
          <>
            <label className="setting-row">
              <span>
                <b>Maximum concurrency</b>
                <small>Maximum simultaneous executions.</small>
              </span>
              <input
                type="number"
                min={1}
                max={8}
                required
                value={draft.maxConcurrency}
                onChange={(e) => field('maxConcurrency', Number(e.target.value))}
              />
            </label>
            <label className="setting-row">
              <span>
                <b>Simulation speed</b>
                <small>How long each Mock Provider stage takes.</small>
              </span>
              <select
                value={draft.speed}
                onChange={(e) => field('speed', e.target.value as Config['speed'])}
              >
                {['slow', 'normal', 'fast'].map((s) => (
                  <option value={s} key={s}>
                    {s[0].toUpperCase() + s.slice(1)}
                  </option>
                ))}
              </select>
            </label>
            <label className="setting-row">
              <span>
                <b>Retry limit</b>
                <small>Retries allowed per failed task.</small>
              </span>
              <input
                type="number"
                min={0}
                max={5}
                required
                value={draft.retryLimit}
                onChange={(e) => field('retryLimit', Number(e.target.value))}
              />
            </label>
          </>
        )}
        {tab === 'Privacy' && (
          <>
            <div className="setting-row">
              <span>
                <b>Local data storage</b>
                <small>Projects, runs, and activity are stored in SQLite on this device.</small>
              </span>
              <HardDrive size={19} />
            </div>
            <label className="setting-row">
              <span>
                <b>Telemetry preference</b>
                <small>Saved locally. Phase 01 includes no telemetry transport.</small>
              </span>
              <input
                type="checkbox"
                className="switch"
                checked={draft.telemetry}
                onChange={(e) => field('telemetry', e.target.checked)}
              />
            </label>
            <label className="setting-row">
              <span>
                <b>Log retention (days)</b>
                <small>Retention window for execution logs.</small>
              </span>
              <input
                type="number"
                required
                min={1}
                max={365}
                value={draft.retentionDays}
                onChange={(e) => field('retentionDays', Number(e.target.value))}
              />
            </label>
          </>
        )}
        {tab === 'Providers' && (
          <>
            <div className="setting-row">
              <span>
                <b>Mock Provider</b>
                <small>Local simulation with planning, testing, and review.</small>
              </span>
              <span className="engine-chip">
                <span className="live-dot" /> AVAILABLE
              </span>
            </div>
            {['OpenAI-compatible API', 'Anthropic API', 'Local model server'].map((name) => (
              <div key={name} className="setting-row">
                <span>
                  <b>{name}</b>
                  <small>Planned provider interface</small>
                </span>
                <span className="badge">Planned</span>
              </div>
            ))}
          </>
        )}
        {tab !== 'Providers' && (
          <div className="settings-actions">
            <Button variant="primary" disabled={busy}>
              <Save size={14} /> Save changes
            </Button>
          </div>
        )}
      </form>
    </div>
  )
}
