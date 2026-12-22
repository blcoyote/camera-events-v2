import { describe, expect, it } from 'vitest'
import { getHomeRedirect } from './index'
import type { SessionData } from '#/features/shared/server/session'

describe('getHomeRedirect', () => {
  it('returns null when user is null (no redirect)', () => {
    expect(getHomeRedirect(null)).toBeNull()
  })

  it('returns /camera-events when user is authenticated', () => {
    const user: SessionData = {
      sub: '123',
      firstName: 'John',
      email: 'john@example.com',
      avatarUrl: '',
    }
    expect(getHomeRedirect(user)).toBe('/camera-events')
  })

  const signedIn: SessionData = {
    sub: '123',
    firstName: 'John',
    email: 'john@example.com',
    avatarUrl: '',
  }

  it('honours a safe returnTo for a signed-in user', () => {
    expect(getHomeRedirect(signedIn, '/camera-events/abc')).toBe(
      '/camera-events/abc',
    )
    expect(getHomeRedirect(signedIn, '/settings?tab=push')).toBe(
      '/settings?tab=push',
    )
  })

  it('ignores returnTo when signed out', () => {
    expect(getHomeRedirect(null, '/settings')).toBeNull()
  })

  it.each([
    'https://evil.com',
    '//evil.com',
    '/\\evil.com',
    '/\t/evil.com',
    '/..//evil.com',
    '/',
    '/?returnTo=%2F',
    '/a/..',
    '',
  ])('falls back to /camera-events for %j', (returnTo) => {
    expect(getHomeRedirect(signedIn, returnTo)).toBe('/camera-events')
  })
})
