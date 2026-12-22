import '@tanstack/react-start/server-only'
import { log } from '#/features/shared/server/log'
import { retryPendingRetains } from './favorites-handlers'
import { getFavoritesStore } from './favorites-store'

const RETRY_INTERVAL_MS = 5 * 60_000

/** Retry failed Frigate retains now and every few minutes. Call once at startup. */
export function startRetentionRetry(): void {
  if (process.env.FRIGATE_MOCK === 'true') return
  let running = false
  const run = async () => {
    if (running) return
    running = true
    try {
      await retryPendingRetains(await getFavoritesStore())
    } catch (e) {
      log.warn('favorites', 'Retain retry failed', {
        reason: e instanceof Error ? e.message : String(e),
      })
    } finally {
      running = false
    }
  }
  void run()
  setInterval(run, RETRY_INTERVAL_MS).unref()
}
