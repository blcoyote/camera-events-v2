import { useEffect, useRef, useState } from 'react'
import { useInterval } from 'usehooks-ts'
import { useLiveViewRefreshInterval } from '#/features/shared/hooks/useLiveViewRefreshInterval'

// The snapshot proxy gives up after about 10 s, so anything older is stuck.
const STUCK_AFTER_MS = 15_000

export function useLiveSnapshot(cameraName: string): string {
  const [refreshSeconds] = useLiveViewRefreshInterval()
  const intervalMs = refreshSeconds * 1000
  const baseUrl = `/api/cameras/${cameraName}/latest`
  const [src, setSrc] = useState(baseUrl)
  const inFlightRef = useRef<{ startedAt: number } | null>(null)

  useEffect(() => {
    setSrc(baseUrl)
    // Dropping the in-flight request makes its late events no-ops.
    return () => {
      inFlightRef.current = null
    }
  }, [baseUrl])

  useInterval(() => {
    const startedAt = Date.now()
    const inFlight = inFlightRef.current
    if (inFlight && startedAt - inFlight.startedAt <= STUCK_AFTER_MS) return
    const request = { startedAt }
    inFlightRef.current = request
    const next = `${baseUrl}?t=${startedAt}`
    const preload = new Image()
    const settle = (loaded: boolean) => {
      if (inFlightRef.current !== request) return
      inFlightRef.current = null
      if (loaded) setSrc(next)
    }
    preload.onload = () => settle(true)
    preload.onerror = () => settle(false)
    preload.src = next
  }, intervalMs)

  return src
}
