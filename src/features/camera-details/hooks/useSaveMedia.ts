import { useCallback, useEffect, useRef, useState } from 'react'

export type MediaKind = 'clip' | 'snapshot'

export type SaveMediaState =
  | { phase: 'idle' }
  | { phase: 'fetching' | 'error'; kind: MediaKind }
  | { phase: 'ready'; kind: MediaKind; file: File }

// iPadOS reports a Mac UA; only the touch points tell it apart.
function isIos(): boolean {
  const { userAgent, maxTouchPoints } = navigator
  return (
    /iPhone|iPad|iPod/.test(userAgent) ||
    (userAgent.includes('Macintosh') && maxTouchPoints > 1)
  )
}

function downloadFile(file: File) {
  const blobUrl = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = blobUrl
  a.download = file.name
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(blobUrl)
}

/** Saves event media: share sheet on iPhone/iPad, blob download elsewhere. */
export function useSaveMedia() {
  const [state, setState] = useState<SaveMediaState>({ phase: 'idle' })
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const share = useCallback(async (kind: MediaKind, file: File) => {
    // Idle first: a share promise that never settles must not lock the buttons.
    setState({ phase: 'idle' })
    try {
      await navigator.share({ files: [file] })
    } catch (error) {
      const { name } = error as Error
      // NotAllowedError: the tap's activation expired during the fetch.
      const failed: SaveMediaState | null =
        name === 'NotAllowedError'
          ? { phase: 'ready', kind, file }
          : name === 'AbortError'
            ? null
            : { phase: 'error', kind }
      // Only from idle: a late rejection must not overwrite a newer save.
      if (failed) setState((now) => (now.phase === 'idle' ? failed : now))
    }
  }, [])

  const save = useCallback(
    async (kind: MediaKind, url: string, filename: string): Promise<void> => {
      // No await before share(): it has to run inside the tap's activation.
      if (state.phase === 'ready' && state.kind === kind) {
        return share(kind, state.file)
      }
      setState({ phase: 'fetching', kind })
      try {
        const res = await fetch(url, { credentials: 'include' })
        const blob = res.ok ? await res.blob() : null
        if (!blob?.size) return setState({ phase: 'error', kind })
        const file = new File([blob], filename, { type: blob.type })
        if (isIos() && navigator.canShare?.({ files: [file] })) {
          if (mounted.current) await share(kind, file)
          return
        }
        downloadFile(file)
        setState({ phase: 'idle' })
      } catch {
        setState({ phase: 'error', kind })
      }
    },
    [state, share],
  )

  return { state, save }
}
