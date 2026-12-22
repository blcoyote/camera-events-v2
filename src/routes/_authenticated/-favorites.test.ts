// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import { createElement } from 'react'

const mockGetFavoritesPageFn = vi.fn()
vi.mock('#/features/shared/server/favorites/favorites-fns', () => ({
  getFavoritesPageFn: mockGetFavoritesPageFn,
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
  mockGetFavoritesPageFn.mockResolvedValue(DATA)
  mockClearCacheFn.mockResolvedValue(undefined)
})

afterEach(cleanup)

describe('favoritesLoader', () => {
  it('returns the data from getFavoritesPageFn', async () => {
    expect(await favoritesLoader()).toEqual(DATA)
  })

  it('reports an incomplete result when getFavoritesPageFn throws', async () => {
    mockGetFavoritesPageFn.mockRejectedValue(new Error('down'))
    expect(await favoritesLoader()).toEqual({ entries: [], incomplete: true })
  })
})

describe('favorites route refresh', () => {
  const Component = (Route as unknown as { component: () => null }).component

  it('reloads on focus and pull, after the cache is cleared', async () => {
    const order: string[] = []
    mockClearCacheFn.mockImplementation(async () => {
      await Promise.resolve()
      order.push('clear')
    })
    mockInvalidate.mockImplementation(() => order.push('invalidate'))
    render(createElement(Component))

    const { onRefresh } = mockUseRefetchOnFocus.mock.calls[0][0]
    expect(mockUsePullToRefresh).toHaveBeenCalledWith(
      expect.objectContaining({ onRefresh }),
    )
    await onRefresh()
    expect(order).toEqual(['clear', 'invalidate'])
  })

  it('still reloads when clearing the cache fails', async () => {
    mockClearCacheFn.mockRejectedValue(new Error('down'))
    render(createElement(Component))
    await mockUseRefetchOnFocus.mock.calls[0][0].onRefresh()
    expect(mockInvalidate).toHaveBeenCalledOnce()
  })
})
