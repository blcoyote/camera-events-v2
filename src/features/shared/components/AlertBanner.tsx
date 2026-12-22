import { m } from '#/paraglide/messages.js'
import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { Alert } from '#/features/shared/components/ui/alert'
import { Button } from '#/features/shared/components/ui/button'

type AlertType = 'error' | 'success'

interface AlertMessage {
  text: string
  type: AlertType
}

// Functions, not strings: the locale is resolved per request at call time.
const ERROR_MESSAGES: Record<string, () => string> = {
  login_failed: () => m.shared_alert_login_failed(),
  access_denied: () => m.shared_alert_access_denied(),
  invalid_state: () => m.shared_alert_login_failed(),
}

const STATUS_MESSAGES: Record<string, () => string> = {
  logged_out: () => m.shared_alert_logged_out(),
}

/**
 * Pure function: determine the alert message to display based on
 * error and status query params.
 */
export function getAlertMessage(
  error: string | undefined,
  status: string | undefined,
): AlertMessage | null {
  if (error && Object.hasOwn(ERROR_MESSAGES, error)) {
    return { text: ERROR_MESSAGES[error](), type: 'error' }
  }
  if (status && Object.hasOwn(STATUS_MESSAGES, status)) {
    return { text: STATUS_MESSAGES[status](), type: 'success' }
  }
  return null
}

export default function AlertBanner({
  error,
  status,
}: {
  error?: string
  status?: string
}) {
  const incoming = getAlertMessage(error, status)
  // Held in state: the URL cleanup below empties the props.
  const [message, setMessage] = useState(() => incoming)
  const [dismissed, setDismissed] = useState(false)
  const bannerRef = useRef<HTMLDivElement>(null)

  if (
    incoming &&
    (incoming.text !== message?.text || incoming.type !== message.type)
  ) {
    setMessage(incoming)
    setDismissed(false)
  }

  useEffect(() => {
    if (message && bannerRef.current) {
      bannerRef.current.focus()
    }
  }, [message])

  useEffect(() => {
    if (getAlertMessage(error, status)) {
      const url = new URL(window.location.href)
      url.searchParams.delete('error')
      url.searchParams.delete('status')
      window.history.replaceState({}, '', url.toString())
    }
  }, [error, status])

  if (!message || dismissed) return null

  const isError = message.type === 'error'

  return (
    <Alert
      ref={bannerRef}
      variant={isError ? 'destructive' : 'success'}
      tabIndex={-1}
      className="mx-auto mb-4 flex max-w-3xl items-center justify-between gap-3"
    >
      <span>{message.text}</span>
      <Button
        variant="ghost"
        size="icon"
        aria-label={m.shared_alert_dismiss()}
        onClick={() => setDismissed(true)}
      >
        <X className="size-4" aria-hidden="true" />
      </Button>
    </Alert>
  )
}
