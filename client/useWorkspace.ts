import { useCallback, useEffect, useRef, useState } from 'react'
import type { Snapshot } from '../shared/contracts'
import { api } from './api'
export function useWorkspace() {
  const [data, setData] = useState<Snapshot | null>(null)
  const [error, setError] = useState('')
  const [connected, setConnected] = useState(false)
  const sequence = useRef(0)
  const refresh = useCallback(async () => {
    const request = ++sequence.current
    try {
      const [projects, agents, tasks, activity, settings, dashboard, health] = await Promise.all([
        api<Snapshot['projects']>('/projects'),
        api<Snapshot['agents']>('/agents'),
        api<Snapshot['tasks']>('/tasks'),
        api<Snapshot['activity']>('/activity'),
        api<Snapshot['settings']>('/settings'),
        api<Snapshot['dashboard']>('/dashboard'),
        api<Snapshot['health']>('/health'),
      ])
      if (request === sequence.current) {
        setData({ projects, agents, tasks, activity, settings, dashboard, health })
        setError('')
      }
    } catch (e) {
      if (request === sequence.current)
        setError(e instanceof Error ? e.message : 'Could not reach the local service.')
    }
  }, [])
  useEffect(() => {
    let stopped = false
    let ws: WebSocket | undefined
    let retry: ReturnType<typeof setTimeout>
    let debounce: ReturnType<typeof setTimeout>
    let delay = 500
    const update = () => {
      clearTimeout(debounce)
      debounce = setTimeout(() => void refresh(), 50)
    }
    function connect() {
      ws = new WebSocket(
        (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws',
      )
      ws.onopen = () => {
        if (stopped) return
        delay = 500
        setConnected(true)
        update()
      }
      ws.onmessage = update
      ws.onclose = () => {
        if (stopped) return
        setConnected(false)
        retry = setTimeout(connect, delay)
        delay = Math.min(8000, delay * 2)
      }
      ws.onerror = () => ws?.close()
    }
    void refresh()
    connect()
    const sync = setInterval(() => void refresh(), 15000)
    return () => {
      stopped = true
      clearTimeout(retry)
      clearTimeout(debounce)
      clearInterval(sync)
      ws?.close()
    }
  }, [refresh])
  return { data, error, connected, refresh }
}
