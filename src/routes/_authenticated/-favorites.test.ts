// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import { createElement } from 'react'

const mockGetFavoritesPageDataFn = vi.fn()
vi.mock('#/features/shared/server/favorites/favorites-fns', () => ({
  getFavoritesPageDataFn: mockGetFavoritesPageDataFn,
}))

const mockClearCacheFn = vi.fn()
vi.mock('#/features/shared/server/frigate/cache-actions', () => ({
  clearCacheFn: mockClearCacheFn,
}))

const mockInvalidate = vi.fn()
vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => (options: object) => ({
    ...options,
    useLoaderData: () => ({ entries: [], incomplete: false }),
  }),
  useRouter: () => ({ invalidate: mockInvalidate }),
  Link: () => null,
}))

vi.mock('#/features/favorites/pages/FavoritesPage', () => ({
  FavoritesPage: () => null,
}))

const mockUsePullToRefresh = vi.fn((_opts: unknown) => ({
  pullDistance: 0,
  isRefreshing: false,
  isComplete: false,
}))
vi.mock('#/features/shared/hooks/usePullToRefresh', () => ({
  usePullToRefresh: mockUsePullToRefresh,
}))

const mockUseRefetchOnFocus =
  vi.fn<(opts: { onRefresh: () => Promise<void> }) => void>()
vi.mock('#/features/shared/hooks/useRefetchOnFocus', () => ({
  useRefetchOnFocus: mockUseRefetchOnFocus,
}))

const { favoritesLoader, Route } = await import('./favorites')

const DATA = {
  entries: [{ event: { id: 'evt-1' }, favorited: true, sharedBy: [] }],
  incomplete: false,
}

beforeEach(() => {
  vi.clearAllMocks()
  mockGetFavoritesPageDataFn.mockResolvedValue(DATA)
  mockClearCacheFn.mockResolvedValue(undefined)
})

afterEach(cleanup)

describe('favoritesLoader', () => {
  it('returns the data from getFavoritesPageDataFn', async () => {
    expect(await favoritesLoader()).toEqual(DATA)
  })

  it('lets a failed call reach the route error page', async () => {
    mockGetFavoritesPageDataFn.mockRejectedValue(new Error('down'))
    await expect(favoritesLoader()).rejects.toThrow('down')
  })
})

describe('favorites route refresh', () => {
  const Component = (Route as unknown as { component: () => null }).component

  const pulled = () =>
    mockUsePullToRefresh.mock.calls[0][0] as { onRefresh: () => Promise<void> }

  it('clears the cache before reloading on pull', async () => {
    const order: string[] = []
    mockClearCacheFn.mockImplementation(async () => {
      await Promise.resolve()
      order.push('clear')
    })
    mockInvalidate.mockImplementation(() => order.push('invalidate'))
    render(createElement(Component))
    await pulled().onRefresh()
    expect(order).toEqual(['clear', 'invalidate'])
  })

  it('reloads on focus without clearing the shared cache', async () => {
    render(createElement(Component))
    await mockUseRefetchOnFocus.mock.calls[0][0].onRefresh()
    expect(mockInvalidate).toHaveBeenCalledOnce()
    expect(mockClearCacheFn).not.toHaveBeenCalled()
  })

  it('still reloads when clearing the cache fails', async () => {
    mockClearCacheFn.mockRejectedValue(new Error('down'))
    render(createElement(Component))
    await pulled().onRefresh()
    expect(mockInvalidate).toHaveBeenCalledOnce()
  })
})
