import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import {
  Activity as ActivityIcon,
  Bot,
  Boxes,
  ChevronRight,
  CircleCheck,
  FolderKanban,
  HardDrive,
  LayoutDashboard,
  ListTodo,
  Menu,
  Search as SearchIcon,
  Settings2,
  SquareTerminal,
  X,
} from 'lucide-react'
import '@fontsource-variable/geist/wght.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import './style.css'
import { Dashboard } from './Dashboard'
import { Projects } from './manage/Projects'
import { Agents } from './manage/Agents'
import { Tasks } from './manage/Tasks'
import { Activity } from './Activity'
import { Settings } from './Settings'
import { CommandCenter } from './CommandCenter'
import { Search } from './components/Search'
import { useWorkspace } from './useWorkspace'
import { ErrorBox, Loading } from './ui'
const links = [
  { id: 'dashboard', name: 'Dashboard', Icon: LayoutDashboard },
  { id: 'command', name: 'Command Center', Icon: SquareTerminal },
  { id: 'projects', name: 'Projects', Icon: FolderKanban },
  { id: 'agents', name: 'Agents', Icon: Bot },
  { id: 'tasks', name: 'Tasks', Icon: ListTodo },
  { id: 'activity', name: 'Activity', Icon: ActivityIcon },
  { id: 'settings', name: 'Settings', Icon: Settings2 },
]
const screens = {
  dashboard: Dashboard,
  projects: Projects,
  agents: Agents,
  tasks: Tasks,
  activity: Activity,
  settings: Settings,
}
function route() {
  const [path, query] = location.hash.slice(1).split('?')
  return { page: path?.replace(/^\//, '') || 'dashboard', query: new URLSearchParams(query) }
}
function navigate(page: string, params?: Record<string, string>) {
  location.hash = '/' + page + (params ? '?' + new URLSearchParams(params) : '')
}
function App() {
  const { data, error, connected, refresh } = useWorkspace()
  const [{ page, query }, setRoute] = useState(route)
  const [search, setSearch] = useState(false)
  const [mobile, setMobile] = useState(false)
  const [toast, setToast] = useState('')
  const [systemLight, setSystemLight] = useState(
    matchMedia('(prefers-color-scheme: light)').matches,
  )
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: light)')
    const change = () => setSystemLight(media.matches)
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [])
  useEffect(() => {
    document.documentElement.dataset.theme =
      data?.settings.theme === 'system'
        ? systemLight
          ? 'light'
          : 'dark'
        : (data?.settings.theme ?? 'dark')
  }, [data?.settings.theme, systemLight])
  useEffect(() => {
    const onRoute = () => {
      setRoute(route())
      setMobile(false)
      window.scrollTo(0, 0)
    }
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearch((x) => !x)
      }
      if (e.key === 'Escape') setMobile(false)
    }
    window.addEventListener('hashchange', onRoute)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('hashchange', onRoute)
      window.removeEventListener('keydown', onKey)
    }
  }, [])
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(''), 3200)
      return () => clearTimeout(timer)
    }
  }, [toast])
  const current = links.find((l) => l.id === page)
  const name = current?.name ?? 'Page not found'
  const brand = data?.settings.appName || 'AgentDock'
  useEffect(() => {
    document.title = name + ' · ' + brand
  }, [name, brand])
  const Screen = screens[page as keyof typeof screens]
  const props = data ? { data, refresh, navigate, query, notify: setToast } : null
  const nav = (list: typeof links) =>
    list.map(({ id, name, Icon }) => (
      <a
        href={'#/' + id}
        key={id}
        className={page === id ? 'active' : ''}
        aria-current={page === id ? 'page' : undefined}
      >
        <Icon size={17} />
        <span>{name}</span>
      </a>
    ))
  return (
    <div className="app">
      {mobile && (
        <button
          className="nav-overlay"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        />
      )}
      <aside className={'sidebar ' + (mobile ? 'open' : '')}>
        <a href="#/dashboard" className="brand">
          <img src="/mark.svg" alt="" />
          <strong>{brand}</strong>
        </a>
        <div className="workspace-id">
          <div className="workspace-emblem">
            <Boxes size={17} />
          </div>
          <div>
            <b>Local workspace</b>
            <small>
              <span className="live-dot" /> Personal instance
            </small>
          </div>
        </div>
        <nav className="main-nav" aria-label="Main navigation">
          <div className="nav-label">WORKSPACE</div>
          {nav(links.slice(0, 5))}
          <div className="nav-label second-label">SYSTEM</div>
          {nav(links.slice(5))}
        </nav>
        <div className="side-bottom">
          <div className="instance-mark">
            <HardDrive size={15} />
            <span>Local environment</span>
            <i className={'signal ' + (connected ? 'up' : '')} />
          </div>
          <div className="version">
            <span>AgentDock</span>
            <code>v{data?.health.version ?? '0.1.0'}</code>
          </div>
        </div>
      </aside>
      <div className="app-body">
        <header className="topbar">
          <button
            className="menu-toggle"
            aria-label="Open navigation"
            onClick={() => setMobile(true)}
          >
            <Menu size={19} />
          </button>
          <div className="crumb">
            <span>Workspace</span>
            <ChevronRight size={12} />
            <b>{name}</b>
          </div>
          <button className="search-trigger" onClick={() => setSearch(true)} disabled={!data}>
            <SearchIcon size={14} />
            <span>Search workspace</span>
            <kbd>Ctrl K</kbd>
          </button>
          <span className={'connection ' + (connected ? 'online' : '')}>
            <i className={'signal ' + (connected ? 'up' : '')} />
            {connected ? 'Connected' : 'Connecting'}
          </span>
        </header>
        <main>
          {error && (
            <div className="global-error">
              <ErrorBox error={error} retry={() => void refresh()} />
            </div>
          )}
          {props ? (
            page === 'command' ? (
              <CommandCenter {...props} connected={connected} />
            ) : page === 'dashboard' ? (
              <Dashboard {...props} online={connected && !error} />
            ) : current && Screen ? (
              <Screen {...props} />
            ) : (
              <div className="empty">
                <h1>Page not found</h1>
                <a href="#/dashboard">Back to dashboard</a>
              </div>
            )
          ) : (
            !error && <Loading />
          )}
        </main>
      </div>
      {search && data && <Search data={data} navigate={navigate} close={() => setSearch(false)} />}{' '}
      {toast && (
        <div className="toast" role="status">
          <CircleCheck size={16} />
          {toast}
          <button aria-label="Dismiss notification" onClick={() => setToast('')}>
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
