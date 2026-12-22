import { describe, expect, it } from 'vitest'
import { SESSION_MAX_AGE_SECONDS } from './sessionTtl'

describe('SESSION_MAX_AGE_SECONDS', () => {
  it('is 30 days in seconds', () => {
    expect(SESSION_MAX_AGE_SECONDS).toBe(30 * 24 * 60 * 60)
  })
})
