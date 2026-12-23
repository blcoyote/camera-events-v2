import { useCallback } from 'react'
import { useLocalStorage } from 'usehooks-ts'

export const EVENT_LIMIT_KEY = 'event-limit'
export const EVENT_LIMIT_COOKIE = 'event-limit'
export const DEFAULT_EVENT_LIMIT = 20
export const MIN_EVENT_LIMIT = 20
export const MAX_EVENT_LIMIT = 100
export const EVENT_LIMIT_STEP = 10

function parseEventLimit(raw: string | null | undefined): number | null {
  if (!raw) return null
  const parsed = Number(raw)
  if (
    Number.isFinite(parsed) &&
    parsed >= MIN_EVENT_LIMIT &&
    parsed <= MAX_EVENT_LIMIT
  ) {
    return parsed
  }
  return null
}

/** The valid event limit in a cookie string, or null. */
export function findEventLimitInCookies(cookieHeader: string): number | null {
  const match = cookieHeader.match(
    new RegExp(`(?:^|;\\s*)${EVENT_LIMIT_COOKIE}=(\\d+)`),
  )
  return parseEventLimit(match?.[1])
}

/** Read the saved event limit from a cookie string (works on server and client). */
export function readEventLimitFromCookies(cookieHeader: string): number {
  return findEventLimitInCookies(cookieHeader) ?? DEFAULT_EVENT_LIMIT
}

/** Read the saved event limit from localStorage (SSR-safe, returns default on server). */
export function readEventLimit(): number {
  if (typeof globalThis.localStorage === 'undefined') return DEFAULT_EVENT_LIMIT
  try {
    const stored = localStorage.getItem(EVENT_LIMIT_KEY)
    if (stored) {
      const parsed = JSON.parse(stored)
      return parseEventLimit(String(parsed)) ?? DEFAULT_EVENT_LIMIT
    }
  } catch {
    // Corrupted or inaccessible localStorage — use default
  }
  return DEFAULT_EVENT_LIMIT
}

function setEventLimitCookie(value: number) {
  document.cookie = `${EVENT_LIMIT_COOKIE}=${value};path=/;max-age=31536000;SameSite=Lax`
}

// Safari drops script-written cookies after about 7 days; localStorage outlives them.
/** Client-only. Returns true when the cookie had to be rewritten. */
export function repairEventLimitCookie(): boolean {
  try {
    const stored = localStorage.getItem(EVENT_LIMIT_KEY)
    if (!stored) return false
    const limit = parseEventLimit(String(JSON.parse(stored)))
    if (limit !== null && limit !== findEventLimitInCookies(document.cookie)) {
      setEventLimitCookie(limit)
      return true
    }
  } catch {
    // Corrupted or inaccessible storage: keep whatever cookie there is
  }
  return false
}

/** React hook for the event limit setting (syncs localStorage + cookie). */
export function useEventLimit() {
  const [eventLimit, setLocalStorage] = useLocalStorage<number>(
    EVENT_LIMIT_KEY,
    DEFAULT_EVENT_LIMIT,
    { initializeWithValue: false },
  )

  const setEventLimit = useCallback(
    (value: number | ((prev: number) => number)) => {
      setLocalStorage((prev) => {
        const next = typeof value === 'function' ? value(prev) : value
        setEventLimitCookie(next)
        return next
      })
    },
    [setLocalStorage],
  )

  return [eventLimit, setEventLimit] as const
}
