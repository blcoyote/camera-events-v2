// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, cleanup } from '@testing-library/react'
import { StrictMode } from 'react'
import { useSaveMedia } from './useSaveMedia'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14) Chrome/120'

const share = vi.fn()
const canShare = vi.fn()
const fetchMock = vi.fn()
const clicked: string[] = []
const originalCreate = URL.createObjectURL
const originalRevoke = URL.revokeObjectURL

function setDevice(
  userAgent: string,
  { maxTouchPoints = 5, hasCanShare = true } = {},
) {
  vi.stubGlobal('navigator', {
    userAgent,
    maxTouchPoints,
    share,
    ...(hasCanShare ? { canShare } : {}),
  })
}

const response = ({ ok = true, body = 'data', type = 'video/mp4' } = {}) => ({
  ok,
  blob: async () => new Blob([body], { type }),
})

const domError = (name: string) => new DOMException('nope', name)

function setup() {
  return renderHook(() => useSaveMedia(), { wrapper: StrictMode })
}

type Hook = ReturnType<typeof setup>['result']

const save = (result: Hook, kind: 'clip' | 'snapshot' = 'clip') =>
  act(() => result.current.save(kind, `/u/${kind}`, `${kind}.file`))

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockResolvedValue(response())
  share.mockResolvedValue(undefined)
  canShare.mockReturnValue(true)
  setDevice(IPHONE)
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicked.push(this.download)
  })
})

afterEach(() => {
  cleanup()
  clicked.length = 0
  URL.createObjectURL = originalCreate
  URL.revokeObjectURL = originalRevoke
  vi.restoreAllMocks()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

describe('useSaveMedia', () => {
  it('starts idle', () => {
    expect(setup().result.current.state).toEqual({ phase: 'idle' })
  })

  it('reports fetching while the file loads', async () => {
    fetchMock.mockReturnValue(new Promise(() => {}))
    const { result } = setup()
    act(() => {
      result.current.save('clip', '/u', 'a.mp4')
    })
    expect(result.current.state).toEqual({ phase: 'fetching', kind: 'clip' })
  })

  it('fetches with credentials', async () => {
    const { result } = setup()
    await save(result)
    expect(fetchMock).toHaveBeenCalledWith('/u/clip', {
      credentials: 'include',
    })
  })

  describe('on iPhone', () => {
    it('shares only the file, with its name and type', async () => {
      const { result } = setup()
      await save(result)
      const data = share.mock.calls[0]?.[0] as { files: File[] }
      expect(Object.keys(data)).toEqual(['files'])
      expect(data.files[0]?.name).toBe('clip.file')
      expect(data.files[0]?.type).toBe('video/mp4')
      expect(clicked).toEqual([])
      expect(result.current.state).toEqual({ phase: 'idle' })
    })

    it('is idle while the share promise never settles', async () => {
      share.mockReturnValue(new Promise(() => {}))
      const { result } = setup()
      act(() => {
        result.current.save('clip', '/u', 'a.mp4')
      })
      await vi.waitFor(() => expect(share).toHaveBeenCalled())
      expect(result.current.state).toEqual({ phase: 'idle' })
    })

    it('stays idle when the sheet is closed', async () => {
      share.mockRejectedValue(domError('AbortError'))
      const { result } = setup()
      await save(result)
      expect(result.current.state).toEqual({ phase: 'idle' })
    })

    it('shares the kept file on the next tap when activation expired', async () => {
      share.mockRejectedValueOnce(domError('NotAllowedError'))
      const { result } = setup()
      await save(result)
      expect(result.current.state).toMatchObject({
        phase: 'ready',
        kind: 'clip',
      })

      act(() => {
        result.current.save('clip', '/u/clip', 'clip.file')
        // Synchronous: still inside the tap's user activation.
        expect(share).toHaveBeenCalledTimes(2)
      })
      expect(share.mock.calls[1]?.[0].files[0]).toBe(
        share.mock.calls[0]?.[0].files[0],
      )
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it('fetches again when the other kind is saved while ready', async () => {
      share.mockRejectedValueOnce(domError('NotAllowedError'))
      const { result } = setup()
      await save(result, 'clip')
      await save(result, 'snapshot')
      expect(fetchMock).toHaveBeenCalledTimes(2)
      expect(share.mock.calls[1]?.[0].files[0].name).toBe('snapshot.file')
    })

    it('reports any other share failure', async () => {
      share.mockRejectedValue(domError('DataError'))
      const { result } = setup()
      await save(result)
      expect(result.current.state).toEqual({ phase: 'error', kind: 'clip' })
    })

    it.each(['NotAllowedError', 'DataError'])(
      'keeps a newer fetch when an older share rejects late (%s)',
      async (name) => {
        let reject: (error: Error) => void = () => {}
        share.mockReturnValueOnce(new Promise((_, r) => (reject = r)))
        const { result } = setup()
        act(() => {
          result.current.save('clip', '/u/clip', 'clip.file')
        })
        await vi.waitFor(() => expect(share).toHaveBeenCalled())
        fetchMock.mockReturnValue(new Promise(() => {}))
        act(() => {
          result.current.save('snapshot', '/u/snapshot', 'snapshot.file')
        })
        await act(async () => reject(domError(name)))
        expect(result.current.state).toEqual({
          phase: 'fetching',
          kind: 'snapshot',
        })
      },
    )

    it('does not open the sheet after unmount', async () => {
      let resolve: (value: unknown) => void = () => {}
      fetchMock.mockReturnValue(new Promise((r) => (resolve = r)))
      const { result, unmount } = setup()
      const done = result.current.save('clip', '/u', 'a.mp4')
      unmount()
      resolve(response())
      await done
      expect(share).not.toHaveBeenCalled()
      expect(clicked).toEqual([])
    })
  })

  it('shares on iPadOS (Macintosh UA with touch)', async () => {
    setDevice(MAC, { maxTouchPoints: 5 })
    const { result } = setup()
    await save(result)
    expect(share).toHaveBeenCalled()
  })

  it.each([
    ['a real Mac', MAC, { maxTouchPoints: 0 }],
    ['Android', ANDROID, {}],
    ['iOS without canShare', IPHONE, { hasCanShare: false }],
  ])('downloads on %s', async (_, userAgent, options) => {
    setDevice(userAgent, options)
    const { result } = setup()
    await save(result)
    expect(share).not.toHaveBeenCalled()
    expect(clicked).toEqual(['clip.file'])
    expect(result.current.state).toEqual({ phase: 'idle' })
  })

  it('downloads when iOS cannot share this file', async () => {
    canShare.mockReturnValue(false)
    const { result } = setup()
    await save(result)
    expect(clicked).toEqual(['clip.file'])
  })

  it('still downloads on desktop after unmount', async () => {
    setDevice(MAC, { maxTouchPoints: 0 })
    const { result, unmount } = setup()
    const done = result.current.save('clip', '/u', 'a.mp4')
    unmount()
    await done
    expect(clicked).toEqual(['a.mp4'])
  })

  it.each([
    [
      'a non-ok response',
      () => fetchMock.mockResolvedValue(response({ ok: false })),
    ],
    [
      'an empty body',
      () => fetchMock.mockResolvedValue(response({ body: '' })),
    ],
    ['a failed fetch', () => fetchMock.mockRejectedValue(new TypeError('net'))],
  ])('saves nothing and reports an error on %s', async (_, arrange) => {
    arrange()
    const { result } = setup()
    await save(result)
    expect(result.current.state).toEqual({ phase: 'error', kind: 'clip' })
    expect(share).not.toHaveBeenCalled()
    expect(clicked).toEqual([])
  })
})
