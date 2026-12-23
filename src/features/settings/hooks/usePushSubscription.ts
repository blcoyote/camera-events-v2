import { useState, useEffect, useCallback } from 'react'
import { m } from '#/paraglide/messages.js'
import { getLocale } from '#/paraglide/runtime.js'
import { errorMessage } from '#/features/shared/utils/errorMessage'

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const output = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) {
    output[i] = raw.charCodeAt(i)
  }
  return output
}

/**
 * Produce the user-facing error message for a non-OK /api/push/subscribe
 * response. Exported so it can be unit-tested directly.
 *
 * 5xx responses never surface server error details: a server crash should
 * not leak internal text (library names, stack-trace fragments) into a
 * user-facing toast that screen readers will announce verbatim.
 *
 * 4xx responses may surface server-supplied details because the user can
 * usually act on them (invalid input, validation failures).
 */
export function formatSubscribeError(
  status: number,
  parsedBody: { error?: unknown } | null,
): string {
  if (status === 401) {
    return m.settings_error_session_expired()
  }
  if (status >= 500) {
    return m.settings_error_unavailable()
  }
  // 4xx: surface server-supplied detail when present.
  return parsedBody && typeof parsedBody.error === 'string'
    ? m.settings_error_enable_detail({
        detail: errorMessage(parsedBody.error),
      })
    : m.settings_error_enable()
}

export interface UsePushSubscriptionReturn {
  /** Browser supports Push API */
  isSupported: boolean
  /** Server has VAPID keys configured */
  isPushEnabled: boolean
  /** Current notification permission state */
  permissionState: NotificationPermission
  /** User has an active push subscription */
  isSubscribed: boolean
  /** An async operation is in progress */
  isLoading: boolean
  /** Last error message, if any */
  error: string | null
  /** Request permission and subscribe to push */
  subscribe: () => Promise<void>
  /** Unsubscribe from push */
  unsubscribe: () => Promise<void>
  /** Send a test notification: number of devices notified, null if the request failed */
  sendTest: () => Promise<number | null>
}

export function usePushSubscription(): UsePushSubscriptionReturn {
  // All browser-only values start as safe defaults so server and client
  // produce identical initial markup (avoids hydration mismatch).
  const [isSupported, setIsSupported] = useState(false)
  const [isPushEnabled, setIsPushEnabled] = useState(false)
  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null)
  const [permissionState, setPermissionState] =
    useState<NotificationPermission>('default')
  const [isSubscribed, setIsSubscribed] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [currentSubscription, setCurrentSubscription] =
    useState<PushSubscription | null>(null)

  // Detect browser support and fetch VAPID key / existing subscription on mount
  useEffect(() => {
    const supported = typeof globalThis.PushManager !== 'undefined'
    setIsSupported(supported)

    if (typeof globalThis.Notification !== 'undefined') {
      setPermissionState(Notification.permission)
    }

    if (!supported) return

    let cancelled = false

    async function init() {
      try {
        // Fetch VAPID public key
        const res = await fetch('/api/push/vapid-public-key', {
          credentials: 'include',
        })
        if (res.ok) {
          const data = await res.json()
          if (!cancelled) {
            setVapidPublicKey(data.publicKey)
            setIsPushEnabled(true)
          }
        }

        // Check existing subscription
        const registration = await navigator.serviceWorker.ready
        const existingSub = await registration.pushManager.getSubscription()
        if (!cancelled && existingSub) {
          setCurrentSubscription(existingSub)
          setIsSubscribed(true)
        }
      } catch {
        // Silently fail — push just won't be available
      }
    }

    init()
    return () => {
      cancelled = true
    }
  }, [])

  const subscribe = useCallback(async () => {
    setIsLoading(true)
    setError(null)

    try {
      // Request permission
      const permission = await Notification.requestPermission()
      setPermissionState(permission)

      if (permission !== 'granted') {
        setError(
          permission === 'denied'
            ? m.settings_blocked()
            : m.settings_error_permission_not_granted(),
        )
        return
      }

      // Get VAPID key if not already fetched
      let key = vapidPublicKey
      if (!key) {
        const res = await fetch('/api/push/vapid-public-key', {
          credentials: 'include',
        })
        if (!res.ok) throw new Error(m.settings_error_vapid())
        const data = await res.json()
        key = data.publicKey
        setVapidPublicKey(key)
      }

      // Subscribe via PushManager
      // Safari/iOS requires applicationServerKey as a Uint8Array
      const registration = await navigator.serviceWorker.ready
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(
          key!,
        ) as Uint8Array<ArrayBuffer>,
      })

      // Send to server
      const subJson = subscription.toJSON()
      const res = await fetch('/api/push/subscribe', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: subJson.endpoint,
          keys: subJson.keys,
          locale: getLocale(),
        }),
      })

      if (!res.ok) {
        await subscription.unsubscribe()
        let parsedBody: { error?: unknown } | null = null
        try {
          parsedBody = await res.json()
        } catch {
          // no parseable body — fall through with null
        }
        setError(formatSubscribeError(res.status, parsedBody))
        return
      }

      setCurrentSubscription(subscription)
      setIsSubscribed(true)
    } catch (err) {
      const isBrave = !!(navigator as any).brave
      if (isBrave && err instanceof DOMException && err.name === 'AbortError') {
        setError(m.settings_error_brave())
      } else {
        setError(
          err instanceof Error ? err.message : m.settings_error_subscribe(),
        )
      }
    } finally {
      setIsLoading(false)
    }
  }, [vapidPublicKey])

  const unsubscribe = useCallback(async () => {
    setIsLoading(true)
    setError(null)

    try {
      if (currentSubscription) {
        const endpoint = currentSubscription.endpoint
        await currentSubscription.unsubscribe()

        await fetch('/api/push/unsubscribe', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint }),
        })
      }

      setCurrentSubscription(null)
      setIsSubscribed(false)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : m.settings_error_unsubscribe(),
      )
    } finally {
      setIsLoading(false)
    }
  }, [currentSubscription])

  const sendTest = useCallback(async (): Promise<number | null> => {
    setIsLoading(true)
    setError(null)

    try {
      const res = await fetch('/api/push/test', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      })

      if (!res.ok) {
        throw new Error(m.settings_error_send_test())
      }

      const data = await res.json()
      return data.sent ?? 0
    } catch (err) {
      setError(
        err instanceof Error ? err.message : m.settings_error_send_test(),
      )
      return null
    } finally {
      setIsLoading(false)
    }
  }, [])

  return {
    isSupported,
    isPushEnabled,
    permissionState,
    isSubscribed,
    isLoading,
    error,
    subscribe,
    unsubscribe,
    sendTest,
  }
}
