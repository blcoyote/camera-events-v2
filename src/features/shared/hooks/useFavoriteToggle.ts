import { useState, useCallback, useEffect } from 'react'
import { useRouter } from '@tanstack/react-router'
import { setFavoriteFn } from '#/features/shared/server/favorites/favorites-fns'

const TOGGLE_ERROR_MESSAGE = 'Could not save favorite. Please try again.'

export function useFavoriteToggle(eventId: string, initialFavorited: boolean) {
  const router = useRouter()
  const [favorited, setFavorited] = useState(initialFavorited)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Loader refetches deliver a newer value to an already-mounted card.
  useEffect(() => {
    setFavorited(initialFavorited)
  }, [eventId, initialFavorited])

  const toggle = useCallback(async () => {
    if (pending) return

    setPending(true)
    // Cleared so a repeated failure is a change the button can show again.
    setError(null)

    try {
      const result = await setFavoriteFn({
        data: { eventId, favorited: !favorited },
      })
      setFavorited(result.favorited)
      await router.invalidate()
    } catch {
      setError(TOGGLE_ERROR_MESSAGE)
    } finally {
      setPending(false)
    }
  }, [eventId, favorited, pending, router])

  return { favorited, pending, error, toggle }
}
