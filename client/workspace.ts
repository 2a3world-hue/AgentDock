import type { Snapshot } from '../shared/contracts'
export interface WorkspaceProps {
  data: Snapshot
  refresh: () => Promise<void>
  navigate: (page: string, query?: Record<string, string>) => void
  query: URLSearchParams
  notify: (message: string) => void
}
