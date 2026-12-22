// @vitest-environment jsdom
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import {
  readEventLimit,
  readEventLimitFromCookies,
  repairEventLimitCookie,
  useEventLimit,
  EVENT_LIMIT_KEY,
  EVENT_LIMIT_COOKIE,
  DEFAULT_EVENT_LIMIT,
  MIN_EVENT_LIMIT,
  MAX_EVENT_LIMIT,
  EVENT_LIMIT_STEP,
} from './useEventLimit'

describe('event limit constants', () => {
  it('has expected default values', () => {
    expect(DEFAULT_EVENT_LIMIT).toBe(20)
    expect(MIN_EVENT_LIMIT).toBe(20)
    expect(MAX_EVENT_LIMIT).toBe(100)
    expect(EVENT_LIMIT_STEP).toBe(10)
    expect(EVENT_LIMIT_KEY).toBe('event-limit')
    expect(EVENT_LIMIT_COOKIE).toBe('event-limit')
  })
})

describe('readEventLimit', () => {
  const store: Record<string, string> = {}

  beforeEach(() => {
    for (const key of Object.keys(store)) delete store[key]
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store[key] ?? null,
      setItem: (key: string, value: string) => {
        store[key] = value
      },
      removeItem: (key: string) => {
        delete store[key]
      },
    })
  })

  it('returns default when localStorage is empty', () => {
    expect(readEventLimit()).toBe(DEFAULT_EVENT_LIMIT)
  })

  it('returns saved value when valid', () => {
    store[EVENT_LIMIT_KEY] = JSON.stringify(60)
    expect(readEventLimit()).toBe(60)
  })

  it('returns default when stored value is below minimum', () => {
    store[EVENT_LIMIT_KEY] = JSON.stringify(5)
    expect(readEventLimit()).toBe(DEFAULT_EVENT_LIMIT)
  })

  it('returns default when stored value is above maximum', () => {
    store[EVENT_LIMIT_KEY] = JSON.stringify(200)
    expect(readEventLimit()).toBe(DEFAULT_EVENT_LIMIT)
  })

  it('returns default when stored value is not a number', () => {
    store[EVENT_LIMIT_KEY] = JSON.stringify('abc')
    expect(readEventLimit()).toBe(DEFAULT_EVENT_LIMIT)
  })

  it('returns default when stored value is invalid JSON', () => {
    store[EVENT_LIMIT_KEY] = '{bad-json'
    expect(readEventLimit()).toBe(DEFAULT_EVENT_LIMIT)
  })

  it('accepts boundary values', () => {
    store[EVENT_LIMIT_KEY] = JSON.stringify(MIN_EVENT_LIMIT)
    expect(readEventLimit()).toBe(MIN_EVENT_LIMIT)

    store[EVENT_LIMIT_KEY] = JSON.stringify(MAX_EVENT_LIMIT)
    expect(readEventLimit()).toBe(MAX_EVENT_LIMIT)
  })
})

describe('readEventLimitFromCookies', () => {
  it('returns default when cookie header is empty', () => {
    expect(readEventLimitFromCookies('')).toBe(DEFAULT_EVENT_LIMIT)
  })

  it('returns value from cookie', () => {
    expect(readEventLimitFromCookies('event-limit=50')).toBe(50)
  })

  it('finds cookie among other cookies', () => {
    expect(
      readEventLimitFromCookies('session=abc123; event-limit=60; theme=dark'),
    ).toBe(60)
  })

  it('returns default when cookie value is below minimum', () => {
    expect(readEventLimitFromCookies('event-limit=5')).toBe(DEFAULT_EVENT_LIMIT)
  })

  it('returns default when cookie value is above maximum', () => {
    expect(readEventLimitFromCookies('event-limit=200')).toBe(
      DEFAULT_EVENT_LIMIT,
    )
  })

  it('returns default when cookie is not present', () => {
    expect(readEventLimitFromCookies('session=abc123; theme=dark')).toBe(
      DEFAULT_EVENT_LIMIT,
    )
  })

  it('accepts boundary values', () => {
    expect(readEventLimitFromCookies(`event-limit=${MIN_EVENT_LIMIT}`)).toBe(
      MIN_EVENT_LIMIT,
    )
    expect(readEventLimitFromCookies(`event-limit=${MAX_EVENT_LIMIT}`)).toBe(
      MAX_EVENT_LIMIT,
    )
  })
})

describe('useEventLimit', () => {
  const store: Record<string, string> = {}

  beforeEach(() => {
    for (const key of Object.keys(store)) delete store[key]
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store[key] ?? null,
      setItem: (key: string, value: string) => {
        store[key] = value
      },
      removeItem: (key: string) => {
        delete store[key]
      },
    })
  })

  afterEach(() => {
    cleanup()
  })

  it('renders the default limit on first render even when a different value is already stored (no SSR hydration mismatch)', () => {
    store[EVENT_LIMIT_KEY] = JSON.stringify(60)
    const renders: number[] = []
    function TestComponent() {
      const [eventLimit] = useEventLimit()
      renders.push(eventLimit)
      return null
    }

    render(<TestComponent />)

    expect(renders[0]).toBe(DEFAULT_EVENT_LIMIT)
    expect(renders[renders.length - 1]).toBe(60)
  })
})

describe('repairEventLimitCookie', () => {
  beforeEach(() => {
    // Earlier suites leave a localStorage stub behind.
    vi.unstubAllGlobals()
    localStorage.clear()
    document.cookie = 'event-limit=; Max-Age=0; path=/'
  })

  afterEach(() => {
    localStorage.clear()
    document.cookie = 'event-limit=; Max-Age=0; path=/'
    vi.unstubAllGlobals()
  })

  it('restores a lapsed cookie from localStorage', () => {
    localStorage.setItem(EVENT_LIMIT_KEY, '100')
    repairEventLimitCookie()
    expect(document.cookie).toContain('event-limit=100')
  })

  it('overwrites a cookie that differs from localStorage', () => {
    localStorage.setItem(EVENT_LIMIT_KEY, '60')
    document.cookie = 'event-limit=30; path=/'
    repairEventLimitCookie()
    expect(document.cookie).toContain('event-limit=60')
  })

  it.each([null, '500', 'not json'])(
    'writes nothing when localStorage holds %s',
    (stored) => {
      if (stored !== null) localStorage.setItem(EVENT_LIMIT_KEY, stored)
      repairEventLimitCookie()
      expect(document.cookie).not.toContain('event-limit')
    },
  )

  it('swallows localStorage errors', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('SecurityError')
      },
      clear: () => {},
    })
    expect(() => repairEventLimitCookie()).not.toThrow()
  })

  it('does nothing on the server', () => {
    const getItem = vi.fn()
    vi.stubGlobal('localStorage', { getItem, clear: () => {} })
    vi.stubGlobal('document', undefined)
    repairEventLimitCookie()
    vi.unstubAllGlobals()
    expect(getItem).not.toHaveBeenCalled()
  })
})
