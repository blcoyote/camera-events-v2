import { createServerFn } from '@tanstack/react-start'

export const setFavoriteFn = createServerFn({ method: 'POST' })
  .validator((data: { eventId: string; favorited: boolean }) => data)
  .handler(async ({ data }) => {
    const { setFavoriteHandler } = await import('./favorites-handlers')
    return setFavoriteHandler(data)
  })

export const getUserFavoritedEventIdsFn = createServerFn({
  method: 'GET',
}).handler(async () => {
  const { getUserFavoritedEventIdsHandler } = await import(
    './favorites-handlers'
  )
  return getUserFavoritedEventIdsHandler()
})

// Rename when the result shape changes: the name is the endpoint, and open tabs
// still run the old client.
export const getFavoritesPageDataFn = createServerFn({
  method: 'GET',
}).handler(async () => {
  const { getFavoritesPageHandler } = await import('./favorites-handlers')
  return getFavoritesPageHandler()
})

export const getReceivedSharesFn = createServerFn({ method: 'GET' })
  .validator((data: { eventId: string }) => data)
  .handler(async ({ data }) => {
    const { getReceivedSharesHandler } = await import('./favorites-handlers')
    return getReceivedSharesHandler(data)
  })

export const removeReceivedShareFn = createServerFn({ method: 'POST' })
  .validator((data: { eventId: string }) => data)
  .handler(async ({ data }) => {
    const { removeReceivedShareHandler } = await import('./favorites-handlers')
    return removeReceivedShareHandler(data)
  })
