// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useLiveSnapshot } from './useLiveSnapshot'

class FakeImage {
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  src = ''
  static instances: FakeImage[] = []
  constructor() {
    FakeImage.instances.push(this)
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  FakeImage.instances = []
  vi.stubGlobal('Image', FakeImage)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  localStorage.clear()
})

// One interval at a time, so each tick sees its own Date.now().
function tick(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

describe('useLiveSnapshot', () => {
  it('returns the base snapshot URL for the camera initially', () => {
    const { result } = renderHook(() => useLiveSnapshot('front_porch'))
    expect(result.current).toBe('/api/cameras/front_porch/latest')
  })

  it('keeps showing the current image while the next one preloads', () => {
    const { result } = renderHook(() => useLiveSnapshot('front_porch'))
    const initial = result.current

    act(() => {
      vi.advanceTimersByTime(2000)
    })

    expect(FakeImage.instances).toHaveLength(1)
    expect(result.current).toBe(initial)
  })

  it('swaps to the new snapshot once it finishes loading', () => {
    const { result } = renderHook(() => useLiveSnapshot('front_porch'))

    act(() => {
      vi.advanceTimersByTime(2000)
    })
    act(() => {
      FakeImage.instances[0].onload?.()
    })

    expect(result.current).toContain('/api/cameras/front_porch/latest?t=')
    expect(result.current).not.toBe('/api/cameras/front_porch/latest')
  })

  it('does not start another request while one is in flight', () => {
    renderHook(() => useLiveSnapshot('front_porch'))

    tick(14_000)

    expect(FakeImage.instances).toHaveLength(1)
  })

  it('shows a response that is slower than the interval', () => {
    const { result } = renderHook(() => useLiveSnapshot('front_porch'))

    tick(6000)
    act(() => {
      FakeImage.instances[0].onload?.()
    })

    expect(result.current).toBe(FakeImage.instances[0].src)
  })

  it('requests again after a failed request', () => {
    renderHook(() => useLiveSnapshot('front_porch'))

    tick(2000)
    act(() => {
      FakeImage.instances[0].onerror?.()
    })
    tick(2000)

    expect(FakeImage.instances).toHaveLength(2)
  })

  it('replaces a request that has not settled after 15 seconds and ignores its late events', () => {
    const { result } = renderHook(() => useLiveSnapshot('front_porch'))
    const initial = result.current

    tick(18_000)
    expect(FakeImage.instances).toHaveLength(2)

    act(() => {
      FakeImage.instances[0].onload?.()
    })
    tick(2000)

    expect(result.current).toBe(initial)
    expect(FakeImage.instances).toHaveLength(2)
  })

  it('refreshes a new camera at once and ignores the old camera', () => {
    const { result, rerender } = renderHook(
      ({ camera }) => useLiveSnapshot(camera),
      { initialProps: { camera: 'front_porch' } },
    )
    tick(2000)

    rerender({ camera: 'garage' })
    tick(2000)
    expect(FakeImage.instances).toHaveLength(2)

    act(() => {
      FakeImage.instances[0].onload?.()
      FakeImage.instances[0].onerror?.()
    })
    tick(2000)

    expect(result.current).toBe('/api/cameras/garage/latest')
    expect(FakeImage.instances).toHaveLength(2)
  })

  it('uses the refresh interval saved in localStorage instead of the 2s default', () => {
    localStorage.setItem(
      'live-view-refresh-interval-seconds',
      JSON.stringify(5),
    )
    const { result } = renderHook(() => useLiveSnapshot('front_porch'))

    act(() => {
      vi.advanceTimersByTime(2000)
    })
    expect(FakeImage.instances).toHaveLength(0)

    act(() => {
      vi.advanceTimersByTime(3000)
    })
    expect(FakeImage.instances).toHaveLength(1)
    expect(result.current).toBe('/api/cameras/front_porch/latest')
  })
})
