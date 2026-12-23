import { tabBreadcrumb } from '#/features/shared/navigation/tabBreadcrumb'
import { m } from '#/paraglide/messages.js'
import { useCallback } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { clearCacheFn } from '#/features/shared/server/frigate/cache-actions'
import { usePullToRefresh } from '#/features/shared/hooks/usePullToRefresh'
import { useRefetchOnFocus } from '#/features/shared/hooks/useRefetchOnFocus'
import { PullToRefreshIndicator } from '#/features/shared/components/PullToRefreshIndicator'
import { FavoritesPage } from '#/features/favorites/pages/FavoritesPage'
import { FavoritesLoading } from '#/features/favorites/components/FavoritesLoading'
import { getFavoritesPageDataFn } from '#/features/shared/server/favorites/favorites-fns'
import type { FavoritesPageData } from '#/features/shared/server/favorites/types'

const PULL_THRESHOLD = 80

export async function favoritesLoader(): Promise<FavoritesPageData> {
  return getFavoritesPageDataFn()
}

export const Route = createFileRoute('/_authenticated/favorites')({
  staticData: { breadcrumb: tabBreadcrumb(() => m.shell_tab_favorites()) },
  loader: favoritesLoader,
  pendingComponent: FavoritesLoading,
  component: FavoritesRoute,
})

function FavoritesRoute() {
  const { entries, incomplete } = Route.useLoaderData()
  const router = useRouter()

  const onRefresh = useCallback(async () => {
    await clearCacheFn().catch(() => {})
    await router.invalidate()
  }, [router])

  const { pullDistance, isRefreshing, isComplete } = usePullToRefresh({
    threshold: PULL_THRESHOLD,
    onRefresh,
  })

  // Focus keeps the shared cache: this page costs one lookup per favorite.
  useRefetchOnFocus({ onRefresh: () => router.invalidate() })

  return (
    <>
      <PullToRefreshIndicator
        pullDistance={pullDistance}
        isRefreshing={isRefreshing}
        isComplete={isComplete}
        threshold={PULL_THRESHOLD}
      />
      <FavoritesPage entries={entries} incomplete={incomplete} />
    </>
  )
}
