import { isValidEventId } from '#/features/shared/server/frigate/validation'
import { getEventThumbnail } from '#/features/shared/server/frigate/client'

/**
 * Pure handler logic for the event thumbnail proxy route.
 * Extracted for testability — the actual route file delegates to this.
 */
export async function handleThumbnailRequest(
  eventId: string,
  isAuthenticated: boolean,
  ended = false,
): Promise<Response> {
  if (!isAuthenticated) {
    return new Response(null, { status: 401 })
  }

  if (!isValidEventId(eventId)) {
    return new Response(null, { status: 400 })
  }

  const result = await getEventThumbnail(eventId)
  if (!result.ok) {
    return new Response(null, { status: 502 })
  }

  return new Response(result.data, {
    status: 200,
    headers: {
      'Content-Type': 'image/jpeg',
      'Cache-Control': ended ? 'private, max-age=3600' : 'private, no-cache',
    },
  })
}
