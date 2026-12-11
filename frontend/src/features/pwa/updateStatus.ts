import { useSyncExternalStore } from 'react'

/**
 * Progress of an app update, shown by `UpdateBanner`:
 * - `downloading`: the new service worker is precaching (`total` 0 = size not known yet);
 * - `waiting`: downloaded, held back by an open form or sheet (here or in another tab);
 * - `applying`: about to activate; the page reloads by itself.
 */
export type UpdateStatus =
  | { phase: 'idle' }
  | { phase: 'downloading'; done: number; total: number }
  | { phase: 'waiting' }
  | { phase: 'applying' }

let status: UpdateStatus = { phase: 'idle' }
const listeners = new Set<() => void>()

export function getUpdateStatus(): UpdateStatus {
  return status
}

export function setUpdateStatus(next: UpdateStatus): void {
  status = next
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useUpdateStatus(): UpdateStatus {
  return useSyncExternalStore(subscribe, getUpdateStatus, getUpdateStatus)
}
