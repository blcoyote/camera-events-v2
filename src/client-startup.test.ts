// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'

describe('client startup', () => {
  afterEach(() => {
    localStorage.clear()
    document.cookie = 'event-limit=; Max-Age=0; path=/'
  })

  it('restores the event limit cookie when the app starts', async () => {
    localStorage.setItem('event-limit', '100')
    vi.resetModules()
    await import('./client-startup')
    expect(document.cookie).toContain('event-limit=100')
  })
})
