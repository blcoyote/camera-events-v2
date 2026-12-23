import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createFavoritesStore } from './favorites-store'
import type { FavoritesStore } from './favorites-store'

// ─── Module mocks (hoisted before imports) ───────────────────────────────────

const mockRequireSession = vi.fn<() => Promise<string>>()
vi.mock('#/features/shared/server/session', () => ({
  requireSession: mockRequireSession,
}))

let _testStore: FavoritesStore | null = null
vi.mock('./favorites-store', async (importOriginal) => {
  const actual = await importOriginal<FavoritesStore>()
  return {
    ...actual,
    getFavoritesStore: vi.fn(() => {
      if (!_testStore) throw new Error('Test store not initialized')
      return Promise.resolve(_testStore)
    }),
  }
})

const mockGetUser = vi.fn()
vi.mock('#/features/shared/server/users/user-store', () => ({
  getUserStore: vi.fn(() => Promise.resolve({ getUser: mockGetUser })),
}))

const mockRetainEvent = vi.fn()
const mockUnretainEvent = vi.fn()
const mockGetEvent = vi.fn()
vi.mock('#/features/shared/server/frigate/client', () => ({
  retainEvent: mockRetainEvent,
  unretainEvent: mockUnretainEvent,
  getEvent: mockGetEvent,
}))

// Import handlers AFTER mocks are set up
const {
  setFavoriteHandler,
  retainIfFirst,
  unretainIfLast,
  retryPendingRetains,
  getUserFavoritedEventIdsHandler,
  getFavoritesPageHandler,
  getReceivedSharesHandler,
  removeReceivedShareHandler,
} = await import('./favorites-handlers')

// ─── Test fixtures ────────────────────────────────────────────────────────────

const VALID_ID = '1713095000.123456-abcdef'
const USER = 'user-google-sub-123'

let tmpDir: string

beforeEach(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'favorites-fns-test-'))
  _testStore = await createFavoritesStore(path.join(tmpDir, 'test.db'))
  mockRequireSession.mockResolvedValue(USER)
  mockRetainEvent.mockResolvedValue({ ok: true, data: undefined })
  mockUnretainEvent.mockResolvedValue({ ok: true, data: undefined })
})

afterEach(() => {
  _testStore?.close()
  _testStore = null
  fs.rmSync(tmpDir, { recursive: true, force: true })
  vi.clearAllMocks()
})

// ─── setFavoriteHandler ────────────────────────────────────────────────────

describe('setFavoriteHandler', () => {
  describe('auth guard', () => {
    it('throws Unauthorized when session is missing', async () => {
      mockRequireSession.mockRejectedValue(new Error('Unauthorized'))
      await expect(
        setFavoriteHandler({ eventId: VALID_ID, favorited: true }),
      ).rejects.toThrow('Unauthorized')
    })

    it('writes no DB row when unauthorized', async () => {
      mockRequireSession.mockRejectedValue(new Error('Unauthorized'))
      await expect(
        setFavoriteHandler({ eventId: VALID_ID, favorited: true }),
      ).rejects.toThrow()
      expect(_testStore!.countRows('SELECT id FROM event_favorites')).toBe(0)
    })
  })

  describe('input validation', () => {
    it('throws for path-traversal event ID', async () => {
      await expect(
        setFavoriteHandler({ eventId: '../etc/passwd', favorited: true }),
      ).rejects.toThrow('Invalid event ID')
    })

    it('writes no DB row for invalid event ID', async () => {
      await expect(
        setFavoriteHandler({ eventId: '../etc/passwd', favorited: true }),
      ).rejects.toThrow()
      expect(_testStore!.countRows('SELECT id FROM event_favorites')).toBe(0)
    })

    it('rejects a non-boolean favorited', async () => {
      await expect(
        setFavoriteHandler({
          eventId: VALID_ID,
          favorited: 'false' as unknown as boolean,
        }),
      ).rejects.toThrow('Invalid favorited value')
      expect(_testStore!.countRows('SELECT id FROM event_favorites')).toBe(0)
    })

    it('throws for empty event ID', async () => {
      await expect(
        setFavoriteHandler({ eventId: '', favorited: true }),
      ).rejects.toThrow('Invalid event ID')
    })
  })

  describe('requested state already stored', () => {
    it('keeps the favorite and never touches Frigate when set to true twice', async () => {
      await setFavoriteHandler({ eventId: VALID_ID, favorited: true })
      const result = await setFavoriteHandler({
        eventId: VALID_ID,
        favorited: true,
      })
      expect(result).toEqual({ favorited: true })
      expect(_testStore!.isFavorited(USER, VALID_ID)).toBe(true)
      expect(mockRetainEvent).toHaveBeenCalledOnce()
      expect(mockUnretainEvent).not.toHaveBeenCalled()
    })

    it('does not unretain when removing a favorite that does not exist', async () => {
      const result = await setFavoriteHandler({
        eventId: VALID_ID,
        favorited: false,
      })
      expect(result).toEqual({ favorited: false })
      expect(mockUnretainEvent).not.toHaveBeenCalled()
    })
  })

  describe('set logic', () => {
    it('first call returns { favorited: true } and persists row', async () => {
      const result = await setFavoriteHandler({
        eventId: VALID_ID,
        favorited: true,
      })
      expect(result).toEqual({ favorited: true })
      expect(_testStore!.isFavorited(USER, VALID_ID)).toBe(true)
    })

    it('second call returns { favorited: false } and removes row', async () => {
      await setFavoriteHandler({ eventId: VALID_ID, favorited: true })
      const result = await setFavoriteHandler({
        eventId: VALID_ID,
        favorited: false,
      })
      expect(result).toEqual({ favorited: false })
      expect(_testStore!.isFavorited(USER, VALID_ID)).toBe(false)
    })

    it('userId comes from requireSession, not from input', async () => {
      mockRequireSession.mockResolvedValue('server-determined-user')
      await setFavoriteHandler({ eventId: VALID_ID, favorited: true })
      expect(_testStore!.isFavorited('server-determined-user', VALID_ID)).toBe(
        true,
      )
      expect(_testStore!.isFavorited(USER, VALID_ID)).toBe(false)
    })
  })

  describe('cross-user isolation', () => {
    it('setting for userA does not affect userB', async () => {
      mockRequireSession.mockResolvedValue('userA')
      await setFavoriteHandler({ eventId: VALID_ID, favorited: true })

      mockRequireSession.mockResolvedValue('userB')
      const result = await setFavoriteHandler({
        eventId: VALID_ID,
        favorited: true,
      })
      expect(result).toEqual({ favorited: true })
      expect(_testStore!.isFavorited('userA', VALID_ID)).toBe(true)
      expect(_testStore!.isFavorited('userB', VALID_ID)).toBe(true)
    })
  })
})

// ─── setFavoriteHandler — Frigate retention side effects ──────────────────

describe('setFavoriteHandler — retention', () => {
  it('calls retainEvent when this is the first favorite (count becomes 1)', async () => {
    await setFavoriteHandler({ eventId: VALID_ID, favorited: true })
    expect(mockRetainEvent).toHaveBeenCalledOnce()
    expect(mockRetainEvent).toHaveBeenCalledWith(VALID_ID)
  })

  it('does NOT call retainEvent when a second user favorites the same event', async () => {
    mockRequireSession.mockResolvedValue('userA')
    await setFavoriteHandler({ eventId: VALID_ID, favorited: true })
    mockRetainEvent.mockClear()

    mockRequireSession.mockResolvedValue('userB')
    await setFavoriteHandler({ eventId: VALID_ID, favorited: true })
    expect(mockRetainEvent).not.toHaveBeenCalled()
  })

  it('calls unretainEvent when the last favorite is removed (count becomes 0)', async () => {
    await setFavoriteHandler({ eventId: VALID_ID, favorited: true })
    await setFavoriteHandler({ eventId: VALID_ID, favorited: false })
    expect(mockUnretainEvent).toHaveBeenCalledOnce()
    expect(mockUnretainEvent).toHaveBeenCalledWith(VALID_ID)
  })

  it('does NOT call unretainEvent when a non-last user unfavorites', async () => {
    mockRequireSession.mockResolvedValue('userA')
    await setFavoriteHandler({ eventId: VALID_ID, favorited: true })
    mockRequireSession.mockResolvedValue('userB')
    await setFavoriteHandler({ eventId: VALID_ID, favorited: true })

    mockUnretainEvent.mockClear()

    mockRequireSession.mockResolvedValue('userA')
    await setFavoriteHandler({ eventId: VALID_ID, favorited: false })
    expect(mockUnretainEvent).not.toHaveBeenCalled()
  })

  it('retainEvent throws — handler still returns { favorited: true } without rethrowing', async () => {
    mockRetainEvent.mockRejectedValue(new Error('Frigate unavailable'))
    const result = await setFavoriteHandler({
      eventId: VALID_ID,
      favorited: true,
    })
    expect(result).toEqual({ favorited: true })
    expect(_testStore!.isFavorited(USER, VALID_ID)).toBe(true)
  })

  it('unretainEvent returns { ok: false } — handler still returns { favorited: false }', async () => {
    await setFavoriteHandler({ eventId: VALID_ID, favorited: true })
    mockUnretainEvent.mockResolvedValue({ ok: false, error: 'HTTP 500' })
    const result = await setFavoriteHandler({
      eventId: VALID_ID,
      favorited: false,
    })
    expect(result).toEqual({ favorited: false })
    expect(_testStore!.isFavorited(USER, VALID_ID)).toBe(false)
  })
})

describe('setFavoriteHandler — retention with shares', () => {
  it('does NOT call retainEvent when the event already has a share', async () => {
    _testStore!.addShare(VALID_ID, 'sender', 'someone')
    await setFavoriteHandler({ eventId: VALID_ID, favorited: true })
    expect(mockRetainEvent).not.toHaveBeenCalled()
  })

  it('does NOT call unretainEvent when unfavoriting while a share remains', async () => {
    await setFavoriteHandler({ eventId: VALID_ID, favorited: true })
    _testStore!.addShare(VALID_ID, 'sender', 'someone')
    await setFavoriteHandler({ eventId: VALID_ID, favorited: false })
    expect(mockUnretainEvent).not.toHaveBeenCalled()
  })
})

describe('retainIfFirst', () => {
  it('retains when reference count is 1', async () => {
    _testStore!.addFavorite(USER, VALID_ID)
    await retainIfFirst(_testStore!, VALID_ID)
    expect(mockRetainEvent).toHaveBeenCalledWith(VALID_ID)
  })

  it('does not retain when count is not 1', async () => {
    await retainIfFirst(_testStore!, VALID_ID)
    _testStore!.addFavorite('a', VALID_ID)
    _testStore!.addFavorite('b', VALID_ID)
    await retainIfFirst(_testStore!, VALID_ID)
    expect(mockRetainEvent).not.toHaveBeenCalled()
  })

  it('swallows failures', async () => {
    _testStore!.addFavorite(USER, VALID_ID)
    mockRetainEvent.mockRejectedValue(new Error('boom'))
    await expect(retainIfFirst(_testStore!, VALID_ID)).resolves.toBeUndefined()
  })
})

describe('unretainIfLast', () => {
  it('unretains when count is 0', async () => {
    await unretainIfLast(_testStore!, VALID_ID)
    expect(mockUnretainEvent).toHaveBeenCalledWith(VALID_ID)
  })

  it('does not unretain when references remain', async () => {
    _testStore!.addShare(VALID_ID, 's', 'r')
    await unretainIfLast(_testStore!, VALID_ID)
    expect(mockUnretainEvent).not.toHaveBeenCalled()
  })

  it('swallows failures', async () => {
    mockUnretainEvent.mockRejectedValue(new Error('boom'))
    await expect(unretainIfLast(_testStore!, VALID_ID)).resolves.toBeUndefined()
  })
})

describe('pending retains', () => {
  const failed = { ok: false, error: 'HTTP 500', status: 500 }

  async function failFirstRetain() {
    _testStore!.addFavorite(USER, VALID_ID)
    mockRetainEvent.mockResolvedValueOnce(failed)
    await retainIfFirst(_testStore!, VALID_ID)
  }

  it('is marked before Frigate is called', async () => {
    let pendingDuringCall: string[] = []
    mockRetainEvent.mockImplementationOnce(async () => {
      pendingDuringCall = _testStore!.getPendingRetains()
      return { ok: true, data: undefined }
    })
    _testStore!.addFavorite(USER, VALID_ID)
    await retainIfFirst(_testStore!, VALID_ID)
    expect(pendingDuringCall).toEqual([VALID_ID])
    expect(_testStore!.getPendingRetains()).toEqual([])
  })

  it('stays pending after an error response', async () => {
    await failFirstRetain()
    expect(_testStore!.getPendingRetains()).toEqual([VALID_ID])
  })

  it('stays pending after a thrown error', async () => {
    _testStore!.addFavorite(USER, VALID_ID)
    mockRetainEvent.mockRejectedValueOnce(new Error('timeout'))
    await retainIfFirst(_testStore!, VALID_ID)
    expect(_testStore!.getPendingRetains()).toEqual([VALID_ID])
  })

  it('is dropped on 404', async () => {
    _testStore!.addFavorite(USER, VALID_ID)
    mockRetainEvent.mockResolvedValueOnce({ ...failed, status: 404 })
    await retainIfFirst(_testStore!, VALID_ID)
    expect(_testStore!.getPendingRetains()).toEqual([])
  })

  it('is dropped when the event loses its last reference', async () => {
    await failFirstRetain()
    _testStore!.removeFavorite(USER, VALID_ID)
    await unretainIfLast(_testStore!, VALID_ID)
    expect(_testStore!.getPendingRetains()).toEqual([])
  })

  it('is retried and cleared on success', async () => {
    await failFirstRetain()
    await retryPendingRetains(_testStore!)
    expect(mockRetainEvent).toHaveBeenCalledTimes(2)
    expect(_testStore!.getPendingRetains()).toEqual([])
  })

  it('retries a backlog 10 at a time', async () => {
    const ids = Array.from({ length: 25 }, (_, i) => `event-${i}`)
    for (const id of ids) _testStore!.addFavorite(USER, id)
    let active = 0
    let peak = 0
    mockRetainEvent.mockImplementation(async () => {
      peak = Math.max(peak, ++active)
      await new Promise((r) => setTimeout(r, 1))
      active--
      return { ok: true, data: undefined }
    })
    await retryPendingRetains(_testStore!)
    expect(peak).toBe(10)
    expect(_testStore!.getPendingRetains()).toEqual([])
  })

  it('is cleared without a call when nothing references the event', async () => {
    _testStore!.addFavorite(USER, VALID_ID)
    _testStore!.removeFavorite(USER, VALID_ID)
    await retryPendingRetains(_testStore!)
    expect(mockRetainEvent).not.toHaveBeenCalled()
    expect(_testStore!.getPendingRetains()).toEqual([])
  })

  it('retries only after an in-flight unretain settles', async () => {
    let release!: () => void
    mockUnretainEvent.mockReturnValueOnce(
      new Promise((resolve) => {
        release = () => resolve({ ok: true, data: undefined })
      }),
    )
    const removal = unretainIfLast(_testStore!, VALID_ID)
    await vi.waitFor(() => expect(mockUnretainEvent).toHaveBeenCalled())
    _testStore!.addFavorite(USER, VALID_ID)
    const retry = retryPendingRetains(_testStore!)
    await new Promise((r) => setTimeout(r, 0))
    expect(mockRetainEvent).not.toHaveBeenCalled()
    release()
    await Promise.all([removal, retry])
    expect(mockRetainEvent).toHaveBeenCalledWith(VALID_ID)
  })
})

describe('retention ordering per event', () => {
  function deferred() {
    let release!: () => void
    const promise = new Promise<{ ok: true; data: undefined }>((resolve) => {
      release = () => resolve({ ok: true, data: undefined })
    })
    return { promise, release }
  }

  it('sends a re-share retain only after the in-flight unretain settles', async () => {
    const unretain = deferred()
    mockUnretainEvent.mockReturnValue(unretain.promise)

    const removal = unretainIfLast(_testStore!, VALID_ID)
    await vi.waitFor(() => expect(mockUnretainEvent).toHaveBeenCalled())
    _testStore!.addShare(VALID_ID, 'alice', USER)
    const reshare = retainIfFirst(_testStore!, VALID_ID)
    await new Promise((r) => setTimeout(r, 0))

    expect(mockRetainEvent).not.toHaveBeenCalled()
    unretain.release()
    await Promise.all([removal, reshare])
    expect(mockRetainEvent).toHaveBeenCalledWith(VALID_ID)
    expect(mockRetainEvent.mock.invocationCallOrder[0]).toBeGreaterThan(
      mockUnretainEvent.mock.invocationCallOrder[0],
    )
  })

  it('skips a queued unretain when the event is referenced again before it runs', async () => {
    const retain = deferred()
    mockRetainEvent.mockReturnValue(retain.promise)

    _testStore!.addShare(VALID_ID, 'alice', USER)
    const share = retainIfFirst(_testStore!, VALID_ID)
    await vi.waitFor(() => expect(mockRetainEvent).toHaveBeenCalled())
    _testStore!.removeSharesForRecipient(USER, VALID_ID)
    const removal = unretainIfLast(_testStore!, VALID_ID)
    _testStore!.addShare(VALID_ID, 'bob', USER)

    retain.release()
    await Promise.all([share, removal])
    expect(mockUnretainEvent).not.toHaveBeenCalled()
  })
})

// ─── getUserFavoritedEventIdsHandler ─────────────────────────────────────────

describe('getUserFavoritedEventIdsHandler', () => {
  it('throws Unauthorized when session is missing', async () => {
    mockRequireSession.mockRejectedValue(new Error('Unauthorized'))
    await expect(getUserFavoritedEventIdsHandler()).rejects.toThrow(
      'Unauthorized',
    )
  })

  it('returns empty array for user with no favorites', async () => {
    const result = await getUserFavoritedEventIdsHandler()
    expect(result).toEqual([])
  })

  it('returns only the calling user IDs — cross-user isolation', async () => {
    _testStore!.addFavorite(USER, 'event-1')
    _testStore!.addFavorite(USER, 'event-2')
    _testStore!.addFavorite('other-user', 'event-3')

    const result = await getUserFavoritedEventIdsHandler()
    expect(result).toHaveLength(2)
    expect(result).toContain('event-1')
    expect(result).toContain('event-2')
    expect(result).not.toContain('event-3')
  })

  it('returns empty array when called as a different user who has no favorites', async () => {
    _testStore!.addFavorite(USER, 'event-1')
    mockRequireSession.mockResolvedValue('other-user')

    const result = await getUserFavoritedEventIdsHandler()
    expect(result).toEqual([])
  })
})

// ─── getUserFavoritedEventsHandler ───────────────────────────────────────────

function makeEvent(id: string) {
  return {
    id,
    label: 'person',
    sub_label: null,
    camera: 'front_porch',
    start_time: 1713095000,
    end_time: 1713095060,
    false_positive: null,
    zones: [],
    thumbnail: '',
    has_clip: true,
    has_snapshot: true,
    retain_indefinitely: false,
    plus_id: null,
    box: [0.1, 0.1, 0.3, 0.4] as [number, number, number, number],
    top_score: 0.9,
    data: {
      attributes: [],
      box: [0.1, 0.1, 0.3, 0.4] as [number, number, number, number],
      region: [0, 0, 1, 1] as [number, number, number, number],
      score: 0.9,
      top_score: 0.9,
      type: 'object',
    },
  }
}

describe('getFavoritesPageHandler', () => {
  const users: Record<
    string,
    { first_name: string | null; email: string } | null
  > = {}
  beforeEach(() => {
    for (const k of Object.keys(users)) delete users[k]
    mockGetUser.mockImplementation((sub: string) => users[sub] ?? null)
    mockGetEvent.mockImplementation((id: string) =>
      Promise.resolve({ ok: true, data: makeEvent(id) }),
    )
  })

  it('throws Unauthorized before touching stores', async () => {
    mockRequireSession.mockRejectedValue(new Error('Unauthorized'))
    await expect(getFavoritesPageHandler()).rejects.toThrow('Unauthorized')
    expect(mockGetEvent).not.toHaveBeenCalled()
    expect(mockGetUser).not.toHaveBeenCalled()
  })

  it('returns [] when nothing favorited or shared', async () => {
    expect(await getFavoritesPageHandler()).toEqual({
      entries: [],
      incomplete: false,
    })
    expect(mockGetEvent).not.toHaveBeenCalled()
  })

  it('favorites only: favorited true, sharedBy empty', async () => {
    _testStore!.addFavorite(USER, 'event-1')
    const { entries: result } = await getFavoritesPageHandler()
    expect(result).toHaveLength(1)
    expect(result[0].event.id).toBe('event-1')
    expect(result[0].favorited).toBe(true)
    expect(result[0].sharedBy).toEqual([])
  })

  it('shares only: favorited false, sharedBy has sender name', async () => {
    users['alice'] = { first_name: 'Alice', email: 'a@x.dk' }
    _testStore!.addShare('event-1', 'alice', USER)
    const { entries: result } = await getFavoritesPageHandler()
    expect(result).toHaveLength(1)
    expect(result[0].favorited).toBe(false)
    expect(result[0].sharedBy).toEqual(['Alice'])
  })

  it('favorite and share on same event yield one entry', async () => {
    users['alice'] = { first_name: 'Alice', email: 'a@x.dk' }
    _testStore!.addFavorite(USER, 'event-1')
    _testStore!.addShare('event-1', 'alice', USER)
    const { entries: result } = await getFavoritesPageHandler()
    expect(result).toHaveLength(1)
    expect(result[0].favorited).toBe(true)
    expect(result[0].sharedBy).toEqual(['Alice'])
    expect(mockGetEvent).toHaveBeenCalledTimes(1)
  })

  it('orders senders oldest first, falls back to email, null for unknown', async () => {
    users['alice'] = { first_name: 'Alice', email: 'a@x.dk' }
    users['bob'] = { first_name: null, email: 'bob@x.dk' }
    vi.spyOn(_testStore!, 'getSharesForRecipient').mockReturnValue([
      { eventId: 'event-1', senderId: 'bob', createdAt: '2026-01-01 10:00:00' },
      {
        eventId: 'event-1',
        senderId: 'ghost',
        createdAt: '2026-01-01 11:00:00',
      },
      {
        eventId: 'event-1',
        senderId: 'alice',
        createdAt: '2026-01-01 12:00:00',
      },
      {
        eventId: 'event-1',
        senderId: 'alice',
        createdAt: '2026-01-01 13:00:00',
      },
    ])
    const { entries: result } = await getFavoritesPageHandler()
    expect(result[0].sharedBy).toEqual(['bob@x.dk', null, 'Alice'])
  })

  it('sorts by newest of favorite or share time, descending', async () => {
    vi.spyOn(_testStore!, 'getFavoritesWithTime').mockReturnValue([
      { eventId: 'old', createdAt: '2026-01-01 10:00:00' },
      { eventId: 'mid', createdAt: '2026-01-02 10:00:00' },
    ])
    vi.spyOn(_testStore!, 'getSharesForRecipient').mockReturnValue([
      { eventId: 'old', senderId: 'a', createdAt: '2026-01-03 10:00:00' },
      { eventId: 'new', senderId: 'a', createdAt: '2026-01-02 12:00:00' },
    ])
    const { entries: result } = await getFavoritesPageHandler()
    expect(result.map((e) => e.event.id)).toEqual(['old', 'new', 'mid'])
  })

  // Bun drops a connection that stays silent for about 10 s.
  it.each([
    ['hangs', 60_000, 0],
    ['is slow', 1_500, 50],
  ])('answers within 8 s when Frigate %s', async (_name, latency, loaded) => {
    vi.useFakeTimers()
    try {
      vi.spyOn(_testStore!, 'getFavoritesWithTime').mockReturnValue(
        Array.from({ length: 100 }, (_, i) => ({
          eventId: `event-${i}`,
          createdAt: '2026-01-01',
        })),
      )
      mockGetEvent.mockImplementation(
        async (id: string, timeoutMs = 10_000) => {
          await new Promise((r) => setTimeout(r, Math.min(latency, timeoutMs)))
          return latency < timeoutMs
            ? { ok: true, data: makeEvent(id) }
            : { ok: false, error: 'timeout' }
        },
      )
      const start = Date.now()
      const page = getFavoritesPageHandler().then((data) => ({
        ...data,
        ms: Date.now() - start,
      }))
      await vi.runAllTimersAsync()
      const { entries, incomplete, ms } = await page
      expect(ms).toBeLessThanOrEqual(8_000)
      expect(entries).toHaveLength(loaded)
      expect(incomplete).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('still shows cached favorites after the time runs out', async () => {
    vi.useFakeTimers()
    try {
      vi.spyOn(_testStore!, 'getFavoritesWithTime').mockReturnValue(
        Array.from({ length: 30 }, (_, i) => ({
          eventId: `event-${i}`,
          createdAt: '2026-01-01',
        })),
      )
      mockGetEvent.mockImplementation(async (id: string, timeoutMs: number) => {
        const cached = Number(id.slice(6)) >= 10
        if (cached) return { ok: true, data: makeEvent(id) }
        await new Promise((r) => setTimeout(r, timeoutMs))
        return { ok: false, error: 'timeout' }
      })
      const page = getFavoritesPageHandler()
      await vi.runAllTimersAsync()
      const { entries, incomplete } = await page
      expect(entries).toHaveLength(20)
      expect(incomplete).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('fetches 300 favorites at most 10 at a time, keeping the order', async () => {
    const ids = Array.from({ length: 300 }, (_, i) => `event-${i}`)
    vi.spyOn(_testStore!, 'getFavoritesWithTime').mockReturnValue(
      ids.map((eventId, i) => ({
        eventId,
        createdAt: String(1000 - i).padStart(4, '0'),
      })),
    )
    let active = 0
    let peak = 0
    mockGetEvent.mockImplementation(async (id: string) => {
      peak = Math.max(peak, ++active)
      await new Promise((r) => setTimeout(r, Number(id.slice(6)) % 3))
      active--
      return { ok: true, data: makeEvent(id) }
    })
    const { entries: result } = await getFavoritesPageHandler()
    expect(peak).toBeLessThanOrEqual(10)
    expect(result.map((e) => e.event.id)).toEqual(ids)
  })

  it('drops entries whose Frigate event is missing', async () => {
    _testStore!.addFavorite(USER, 'event-1')
    _testStore!.addFavorite(USER, 'event-missing')
    mockGetEvent.mockImplementation((id: string) =>
      Promise.resolve(
        id === 'event-missing'
          ? { ok: false, error: 'HTTP 404', status: 404 }
          : { ok: true, data: makeEvent(id) },
      ),
    )
    const { entries: result } = await getFavoritesPageHandler()
    expect(result.map((e) => e.event.id)).toEqual(['event-1'])
  })
  it.each([
    [404, false],
    [500, true],
    [undefined, true],
  ])(
    'a lookup failing with status %s gives incomplete=%s',
    async (status, incomplete) => {
      _testStore!.addFavorite(USER, 'event-1')
      mockGetEvent.mockResolvedValue({ ok: false, error: 'nope', status })
      expect(await getFavoritesPageHandler()).toEqual({
        entries: [],
        incomplete,
      })
    },
  )
})

// ─── received shares ──────────────────────────────────────────────────────────

describe('getReceivedSharesHandler', () => {
  it('throws before touching the store when unauthenticated', async () => {
    mockRequireSession.mockRejectedValue(new Error('Unauthorized'))
    _testStore = null
    await expect(
      getReceivedSharesHandler({ eventId: VALID_ID }),
    ).rejects.toThrow('Unauthorized')
  })

  it('rejects an invalid event id', async () => {
    await expect(
      getReceivedSharesHandler({ eventId: '../etc' }),
    ).rejects.toThrow('Invalid event ID')
  })

  it('returns deduped sender names for the caller only, oldest first', async () => {
    _testStore!.addShare(VALID_ID, 'alice', USER)
    _testStore!.addShare(VALID_ID, 'alice', USER)
    _testStore!.addShare(VALID_ID, 'ghost', USER)
    _testStore!.addShare(VALID_ID, 'bob', 'someone-else')
    mockGetUser.mockImplementation((sub: string) =>
      sub === 'alice' ? { first_name: 'Alice', email: 'a@x.dk' } : null,
    )
    expect(await getReceivedSharesHandler({ eventId: VALID_ID })).toEqual([
      'Alice',
      null,
    ])
  })
})

describe('removeReceivedShareHandler', () => {
  it('throws before touching the store when unauthenticated', async () => {
    mockRequireSession.mockRejectedValue(new Error('Unauthorized'))
    _testStore = null
    await expect(
      removeReceivedShareHandler({ eventId: VALID_ID }),
    ).rejects.toThrow('Unauthorized')
  })

  it('rejects an invalid event id', async () => {
    await expect(
      removeReceivedShareHandler({ eventId: 'bad id' }),
    ).rejects.toThrow('Invalid event ID')
  })

  it('removes only the caller shares and unretains on last reference', async () => {
    _testStore!.addShare(VALID_ID, 'alice', USER)
    await removeReceivedShareHandler({ eventId: VALID_ID })
    expect(_testStore!.getSharesForRecipient(USER)).toEqual([])
    expect(mockUnretainEvent).toHaveBeenCalledWith(VALID_ID)
  })

  it('keeps other recipients shares and does not unretain', async () => {
    _testStore!.addShare(VALID_ID, 'alice', USER)
    _testStore!.addShare(VALID_ID, 'alice', 'someone-else')
    await removeReceivedShareHandler({ eventId: VALID_ID })
    expect(_testStore!.getSharesForRecipient('someone-else')).toHaveLength(1)
    expect(mockUnretainEvent).not.toHaveBeenCalled()
  })

  it('does not touch Frigate when the caller had no share to remove', async () => {
    await removeReceivedShareHandler({ eventId: VALID_ID })
    expect(mockUnretainEvent).not.toHaveBeenCalled()
  })

  it('does not unretain while the caller still favorites it', async () => {
    _testStore!.addFavorite(USER, VALID_ID)
    _testStore!.addShare(VALID_ID, 'alice', USER)
    await removeReceivedShareHandler({ eventId: VALID_ID })
    expect(mockUnretainEvent).not.toHaveBeenCalled()
  })
})
