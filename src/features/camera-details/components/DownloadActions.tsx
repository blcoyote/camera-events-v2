import { m } from '#/paraglide/messages.js'
import { Download } from 'lucide-react'
import { Alert } from '#/features/shared/components/ui/alert'
import { Button } from '#/features/shared/components/ui/button'
import { eventMediaUrl } from '#/features/shared/utils/eventMediaUrl'
import { useSaveMedia } from '../hooks/useSaveMedia'
import type { MediaKind } from '../hooks/useSaveMedia'
import { mediaFilename } from '../utils/mediaFilename'

export function getDownloadUrl(
  eventId: string,
  kind: MediaKind,
  ended = false,
): string {
  return eventMediaUrl(eventId, kind, ended, { download: 'true' })
}

export function DownloadActions({
  eventId,
  camera,
  label,
  startTime,
  hasClip,
  hasSnapshot,
  ended = false,
}: {
  eventId: string
  camera: string
  label: string
  startTime: number
  hasClip: boolean
  hasSnapshot: boolean
  ended?: boolean
}) {
  const { state, save } = useSaveMedia()
  if (!hasClip && !hasSnapshot) return null

  const button = (kind: MediaKind, idleText: string) => {
    const phase =
      state.phase !== 'idle' && state.kind === kind ? state.phase : 'idle'
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={state.phase === 'fetching'}
        onClick={() =>
          save(
            kind,
            getDownloadUrl(eventId, kind, ended),
            mediaFilename({ camera, label, startTime, kind }),
          )
        }
      >
        <Download size={16} aria-hidden="true" />
        {phase === 'fetching'
          ? m.details_save_fetching()
          : phase === 'ready'
            ? m.details_save_ready()
            : idleText}
      </Button>
    )
  }

  return (
    <div className="mt-6 flex flex-col items-start gap-2">
      {/* Above the buttons: below them it opens behind the phone tab bar. */}
      {state.phase === 'error' && (
        <Alert variant="destructive">{m.details_save_error()}</Alert>
      )}
      <div className="flex flex-wrap gap-2">
        {hasClip && button('clip', m.details_save_clip())}
        {hasSnapshot && button('snapshot', m.details_save_snapshot())}
      </div>
      <span role="status" className="sr-only">
        {state.phase === 'ready' && m.details_save_ready()}
      </span>
    </div>
  )
}
