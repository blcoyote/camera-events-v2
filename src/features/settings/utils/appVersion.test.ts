import { describe, it, expect } from 'vitest'
import { formatAppVersion } from './appVersion'

describe('formatAppVersion', () => {
  it('shows version and short commit hash for CI builds', () => {
    expect(
      formatAppVersion('0.0.42', 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678'),
    ).toBe('v0.0.42 · a1b2c3d')
  })

  it('shows only the version when the revision is missing', () => {
    expect(formatAppVersion('0.0.42', undefined)).toBe('v0.0.42')
  })

  it('falls back to "dev" without a CI version', () => {
    expect(formatAppVersion(undefined, 'a1b2c3d')).toBe('dev')
    expect(formatAppVersion('', '')).toBe('dev')
  })
})
