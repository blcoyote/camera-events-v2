// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockRetry = vi.fn<() => Promise<void>>()
vi.mock('./favorites-handlers', () => ({ retryPendingRetains: mockRetry }))

const mockGetStore = vi.fn()
vi.mock('./favorites-store', () => ({ getFavoritesStore: mockGetStore }))

const { startRetentionRetry } = await import('./retention-retry')

const INTERVAL = 5 * 60_000

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubEnv('FRIGATE_MOCK', '')
  vi.clearAllMocks()
  mockGetStore.mockResolvedValue({})
  mockRetry.mockResolvedValue()
})

afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('startRetentionRetry', () => {
  it('runs once at start and then every 5 minutes', async () => {
    startRetentionRetry()
    await vi.advanceTimersByTimeAsync(0)
    expect(mockRetry).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(INTERVAL)
    expect(mockRetry).toHaveBeenCalledTimes(2)
  })

  it('never overlaps itself', async () => {
    mockRetry.mockReturnValue(new Promise(() => {}))
    startRetentionRetry()
    await vi.advanceTimersByTimeAsync(INTERVAL * 2)
    expect(mockRetry).toHaveBeenCalledTimes(1)
  })

  it('survives a failed store open and tries again', async () => {
    mockGetStore.mockRejectedValueOnce(new Error('locked'))
    startRetentionRetry()
    await vi.advanceTimersByTimeAsync(INTERVAL)
    expect(mockRetry).toHaveBeenCalledTimes(1)
  })

  it('does nothing with mock Frigate', async () => {
    vi.stubEnv('FRIGATE_MOCK', 'true')
    startRetentionRetry()
    await vi.advanceTimersByTimeAsync(INTERVAL)
    expect(mockGetStore).not.toHaveBeenCalled()
  })
})
