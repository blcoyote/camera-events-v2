import { createFileRoute } from '@tanstack/react-router'
import { resolveIsAuthenticated } from '#/features/shared/server/session'
import { handleThumbnailRequest } from '#/features/camera-details/server/thumbnail-proxy'

export const Route = createFileRoute('/api/events/$id/thumbnail')({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const isAuthenticated = await resolveIsAuthenticated()
        const url = new URL(request.url)
        const ended = url.searchParams.get('ended') === '1'
        return handleThumbnailRequest(params.id, isAuthenticated, ended)
      },
    },
  },
})
