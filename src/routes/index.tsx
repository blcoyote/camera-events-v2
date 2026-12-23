import { createFileRoute, redirect } from '@tanstack/react-router'
import { HomePage } from '#/features/home/pages/HomePage'
import { sanitizeReturnTo } from '#/features/auth/server/auth'
import type { SessionData } from '#/features/shared/server/session'

export function getHomeRedirect(
  user: SessionData | null,
  returnTo?: string,
): string | null {
  if (!user) return null
  const fallback = '/camera-events'
  const safe = sanitizeReturnTo(returnTo)
  if (!safe) return fallback
  // Normalised so dot segments cannot yield `/` (a loop) or a `//host` path.
  const { pathname, search, hash } = new URL(safe, 'http://localhost')
  if (pathname === '/' || pathname.startsWith('//')) return fallback
  return `${pathname}${search}${hash}`
}

export const Route = createFileRoute('/')({
  validateSearch: (search: Record<string, unknown>) => ({
    error: typeof search.error === 'string' ? search.error : undefined,
    status: typeof search.status === 'string' ? search.status : undefined,
    returnTo: typeof search.returnTo === 'string' ? search.returnTo : undefined,
  }),
  beforeLoad: ({ context, search }) => {
    const redirectPath = getHomeRedirect(context.user, search.returnTo)
    if (redirectPath) {
      throw redirect({ href: redirectPath })
    }
  },
  component: HomeRoute,
})

function HomeRoute() {
  const { error, status, returnTo } = Route.useSearch()
  return <HomePage error={error} status={status} returnTo={returnTo} />
}
