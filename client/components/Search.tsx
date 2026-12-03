import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Bot, CheckSquare, Folder, Search as SearchIcon, X } from 'lucide-react'
import type { WorkspaceProps } from '../workspace'
export function Search({
  data,
  navigate,
  close,
}: {
  data: WorkspaceProps['data']
  navigate: WorkspaceProps['navigate']
  close: () => void
}) {
  const [term, setTerm] = useState('')
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = box.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  const entries = [
    ...['Dashboard', 'Command Center', 'Projects', 'Agents', 'Tasks', 'Activity', 'Settings'].map(
      (name) => ({
        name,
        kind: 'Page',
        page: name === 'Command Center' ? 'command' : name.toLowerCase(),
        query: undefined,
        Icon: ArrowUpRight,
      }),
    ),
    ...data.projects.map((p) => ({
      name: p.name,
      kind: 'Project',
      page: 'projects',
      query: { project: p.id },
      Icon: Folder,
    })),
    ...data.agents.map((a) => ({
      name: a.name,
      kind: 'Agent',
      page: 'agents',
      query: { agent: a.id },
      Icon: Bot,
    })),
    ...data.tasks.map((t) => ({
      name: t.title,
      kind: 'Task',
      page: 'tasks',
      query: { task: t.id },
      Icon: CheckSquare,
    })),
  ]
    .filter((e) => (e.name + ' ' + e.kind).toLowerCase().includes(term.toLowerCase()))
    .slice(0, 35)
  const go = (e: (typeof entries)[number]) => {
    navigate(e.page, e.query)
    close()
  }
  return (
    <dialog
      className="search-dialog"
      ref={box}
      aria-label="Search workspace"
      onCancel={close}
      onClick={(e) => {
        if (e.target === box.current) close()
      }}
    >
      <div className="search-input">
        <SearchIcon size={18} />
        <input
          autoFocus
          placeholder="Search pages, projects, agents, tasks…"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && entries[0]) go(entries[0])
          }}
        />
        <button aria-label="Close search" onClick={close}>
          <X size={17} />
        </button>
      </div>
      <div className="search-results">
        {entries.map((e) => (
          <button key={e.kind + e.page + JSON.stringify(e.query)} onClick={() => go(e)}>
            <e.Icon size={15} />
            <span>{e.name}</span>
            <small>{e.kind}</small>
          </button>
        ))}
        {entries.length === 0 && <div className="empty">No matches for “{term}”.</div>}
      </div>
    </dialog>
  )
}
