// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, cleanup, act } from '@testing-library/react'
import type { ComponentType } from 'react'

const clearCacheFn = vi.fn()
const invalidate = vi.fn()
const camerasPageProps = vi.fn()
let onRefresh: () => Promise<void>

vi.mock('#/features/shared/server/frigate/cache-actions', () => ({
  clearCacheFn,
}))
vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => (options: object) => ({
    ...options,
    useLoaderData: () => ({ result: {}, favoritedEventIds: [] }),
    useSearch: () => ({}),
    useNavigate: () => vi.fn(),
  }),
  useRouter: () => ({ invalidate }),
}))
vi.mock('#/features/shared/hooks/usePullToRefresh', () => ({
  usePullToRefresh: (options: { onRefresh: () => Promise<void> }) => {
    onRefresh = options.onRefresh
    return { pullDistance: 0, isRefreshing: false, isComplete: false }
  },
}))
vi.mock('#/features/shared/hooks/useRefetchOnFocus', () => ({
  useRefetchOnFocus: vi.fn(),
}))
vi.mock('#/features/shared/components/PullToRefreshIndicator', () => ({
  PullToRefreshIndicator: () => null,
}))
vi.mock('#/features/shared/navigation/tabBreadcrumb', () => ({
  tabBreadcrumb: vi.fn(),
}))
vi.mock('#/features/camera-events/server/load-events', () => ({
  loadEventsFn: vi.fn(),
}))
vi.mock('#/features/shared/server/favorites/favorites-fns', () => ({
  getUserFavoritedEventIdsFn: vi.fn(),
}))
vi.mock('#/features/camera-events/pages/CameraEventsListPage', () => ({
  CameraEventsListPage: () => null,
}))
vi.mock('#/features/camera-events/components/CameraEventsLoading', () => ({
  CameraEventsLoading: () => null,
}))
vi.mock('#/features/cameras/server/load-cameras', () => ({
  loadCamerasFn: vi.fn(),
}))
vi.mock('#/features/cameras/pages/CamerasPage', () => ({
  CamerasPage: (props: { imgRefreshKey: number }) => {
    camerasPageProps(props)
    return null
  },
}))
vi.mock('#/features/cameras/components/CamerasLoading', () => ({
  CamerasLoading: () => null,
}))

const events = await import('./camera-events.index')
const cameras = await import('./cameras')
const componentOf = (route: unknown) =>
  (route as { component: ComponentType }).component

const imgKey = () => camerasPageProps.mock.lastCall?.[0].imgRefreshKey

beforeEach(() => {
  vi.clearAllMocks()
  clearCacheFn.mockResolvedValue(undefined)
})

afterEach(cleanup)

describe.each([
  ['events', events.Route],
  ['cameras', cameras.Route],
])('%s route refresh', (_name, route) => {
  const Component = componentOf(route)

  it('does not clear the shared cache on opening the page', () => {
    render(<Component />)
    expect(clearCacheFn).not.toHaveBeenCalled()
  })

  it('reloads only after the cache clear has settled', async () => {
    let finishClear!: () => void
    clearCacheFn.mockReturnValue(
      new Promise<void>((resolve) => {
        finishClear = resolve
      }),
    )
    render(<Component />)
    let refresh!: Promise<void>
    act(() => {
      refresh = onRefresh()
    })

    expect(invalidate).not.toHaveBeenCalled()

    await act(async () => {
      finishClear()
      await refresh
    })
    expect(invalidate).toHaveBeenCalledTimes(1)
  })

  it('still reloads when the cache clear fails', async () => {
    clearCacheFn.mockRejectedValue(new Error('offline'))
    render(<Component />)

    await act(() => onRefresh())

    expect(invalidate).toHaveBeenCalledTimes(1)
  })
})

describe('events with a lapsed event-limit cookie', () => {
  afterEach(() => {
    localStorage.clear()
    document.cookie = 'event-limit=; Max-Age=0; path=/'
  })

  it('restores the cookie and reloads with the chosen limit', () => {
    localStorage.setItem('event-limit', '100')
    const Component = componentOf(events.Route)
    render(<Component />)
    expect(document.cookie).toContain('event-limit=100')
    expect(invalidate).toHaveBeenCalledTimes(1)
  })

  it('restores a cookie that lapses while the page stays open', async () => {
    const Component = componentOf(events.Route)
    render(<Component />)
    localStorage.setItem('event-limit', '100')
    let cookieAtReload = ''
    invalidate.mockImplementationOnce(() => {
      cookieAtReload = document.cookie
    })
    await act(() => onRefresh())
    expect(cookieAtReload).toContain('event-limit=100')
  })

  it('does not reload when the cookie is already right', () => {
    localStorage.setItem('event-limit', '100')
    document.cookie = 'event-limit=100; path=/'
    const Component = componentOf(events.Route)
    render(<Component />)
    expect(invalidate).not.toHaveBeenCalled()
  })
})

describe('cameras snapshot refresh', () => {
  it('bumps the image key only after the cache clear', async () => {
    let finishClear!: () => void
    clearCacheFn.mockReturnValue(
      new Promise<void>((resolve) => {
        finishClear = resolve
      }),
    )
    const Component = componentOf(cameras.Route)
    render(<Component />)
    let refresh!: Promise<void>
    act(() => {
      refresh = onRefresh()
    })

    expect(imgKey()).toBe(0)

    await act(async () => {
      finishClear()
      await refresh
    })
    expect(imgKey()).toBe(1)
  })
})
