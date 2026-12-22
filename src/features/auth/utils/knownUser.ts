import { useEffect } from 'react'
import type { SessionData } from '#/features/shared/server/session'

// Client only: module state on the server is shared between users.
let knownUser: SessionData | null = null

export function setKnownUser(user: SessionData | null): void {
  if (typeof window !== 'undefined') knownUser = user
}

export function getKnownUser(): SessionData | null {
  return typeof window === 'undefined' ? null : knownUser
}

/** `beforeLoad` does not run again on hydration, so seed from route context. */
export function useSeedKnownUser(user: SessionData | null): void {
  useEffect(() => setKnownUser(user), [user])
}
