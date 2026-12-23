// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { getKnownUser, setKnownUser, useSeedKnownUser } from './knownUser'

const user = { sub: 's', firstName: 'A', email: 'a@b.c', avatarUrl: '' }

afterEach(() => {
  vi.unstubAllGlobals()
  setKnownUser(null)
})

describe('setKnownUser', () => {
  it('remembers and clears the user on the client', () => {
    setKnownUser(user)
    expect(getKnownUser()).toEqual(user)
    setKnownUser(null)
    expect(getKnownUser()).toBeNull()
  })

  // Module state on the server is shared between users.
  it('stores nothing on the server', () => {
    vi.stubGlobal('window', undefined)
    setKnownUser(user)
    vi.unstubAllGlobals()
    expect(getKnownUser()).toBeNull()
  })
})

describe('getKnownUser', () => {
  it('returns nothing on the server', () => {
    setKnownUser(user)
    vi.stubGlobal('window', undefined)
    expect(getKnownUser()).toBeNull()
  })
})

describe('useSeedKnownUser', () => {
  it('remembers the hydrated user', () => {
    renderHook(() => useSeedKnownUser(user))
    expect(getKnownUser()).toEqual(user)
  })
})
