import { repairEventLimitCookie } from '#/features/shared/hooks/useEventLimit'

// Runs when the router module loads; a no-op on the server.
repairEventLimitCookie()
