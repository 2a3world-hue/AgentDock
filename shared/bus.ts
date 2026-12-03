import type { EventBus, WireEvent } from './contracts.js'
export class LocalBus implements EventBus {
  private listeners = new Set<(event: WireEvent) => void>()
  publish(event: WireEvent) {
    for (const listener of this.listeners) listener(event)
  }
  subscribe(listener: (event: WireEvent) => void) {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
}
