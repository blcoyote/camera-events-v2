import { m } from '#/paraglide/messages.js'
import { getLocale } from '#/paraglide/runtime.js'
import { translateLabel } from '#/features/shared/utils/labels'
import { Share2, Video } from 'lucide-react'
import { MediaCard } from '#/features/shared/components/MediaCard'
import type { FrigateEvent } from '#/features/shared/server/frigate/types'
import {
  formatRelativeTime,
  getLabelDotColor,
} from '#/features/shared/utils/eventFormatting'
import { formatTime } from '#/features/shared/utils/intl'
import { EventThumbnail } from '#/features/shared/components/EventThumbnail'
import { useFavoriteToggle } from '#/features/shared/hooks/useFavoriteToggle'
import { FavoriteButton } from '#/features/shared/components/FavoriteButton'

export interface EventCardOrigin {
  from: 'events' | 'favorites'
  camera?: string
  type?: string
}

function originToSearch(origin: EventCardOrigin | undefined) {
  if (!origin) return undefined
  return Object.fromEntries(
    Object.entries(origin).filter(([, v]) => v !== undefined),
  ) as Record<string, string>
}

export function EventCard({
  event,
  index,
  initialFavorited = false,
  sharedBy = [],
  origin,
}: {
  event: FrigateEvent
  index: number
  initialFavorited?: boolean
  sharedBy?: (string | null)[]
  origin?: EventCardOrigin
}) {
  const { favorited, pending, error, toggle } = useFavoriteToggle(
    event.id,
    initialFavorited,
  )
  const isRecent = Date.now() / 1000 - event.start_time < 300

  const first = sharedBy[0] ?? m.shared_share_someone()
  const sharedLabel =
    sharedBy.length > 1
      ? m.shared_share_from_more({ name: first, more: sharedBy.length - 1 })
      : m.shared_share_from({ name: first })
  return (
    <MediaCard
      to="/camera-events/$id"
      params={{ id: event.id }}
      search={originToSearch(origin)}
      aria-label={m.shared_event_card_aria({
        label: translateLabel(event.label, getLocale()),
        camera: event.camera,
        time: formatRelativeTime(event.start_time),
      })}
      index={index}
      image={
        <EventThumbnail eventId={event.id} ended={event.end_time !== null} />
      }
      overlay={
        <>
          <div className="absolute left-3 top-3 flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-black/50 px-2.5 py-1 text-xs font-bold text-white backdrop-blur-sm">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: getLabelDotColor(event.label) }}
                aria-hidden="true"
              />
              {translateLabel(event.label, getLocale())}
            </span>
            {event.sub_label && (
              <span className="rounded-full bg-black/55 px-2 py-0.5 text-xs font-medium text-white backdrop-blur-sm">
                {event.sub_label}
              </span>
            )}
          </div>
          <div className="absolute right-3 top-3 flex items-center gap-1.5">
            {isRecent && (
              <span
                className="live-pulse h-2.5 w-2.5 rounded-full bg-danger ring-2 ring-danger/30"
                role="img"
                aria-label={m.shared_event_recent()}
              />
            )}
            {event.has_clip && (
              <span
                className="flex h-6 w-6 items-center justify-center rounded-full bg-black/40 backdrop-blur-sm"
                role="img"
                aria-label={m.shared_event_has_clip()}
              >
                <Video size={12} className="text-white" aria-hidden="true" />
              </span>
            )}
          </div>
        </>
      }
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <p className="truncate text-sm font-semibold text-foreground">
            {event.camera}
          </p>
          <time
            dateTime={new Date(event.start_time * 1000).toISOString()}
            className="shrink-0 text-xs text-muted-foreground"
            suppressHydrationWarning
          >
            <span className="font-medium text-foreground tabular-nums">
              {formatTime(event.start_time, getLocale())}
            </span>
            {' · '}
            {formatRelativeTime(event.start_time)}
          </time>
        </div>
        {sharedBy.length > 0 && (
          <span
            className="inline-flex min-w-0 max-w-[45%] items-center gap-1 text-xs text-muted-foreground"
            title={sharedLabel}
          >
            <Share2 size={14} className="shrink-0" aria-hidden="true" />
            <span className="truncate">{sharedLabel}</span>
          </span>
        )}
        <span className="relative z-[2]">
          <FavoriteButton
            eventId={event.id}
            favorited={favorited}
            pending={pending}
            error={error}
            onToggle={toggle}
          />
        </span>
      </div>
      {event.zones.length > 0 && (
        <p className="mt-1 truncate text-xs text-muted-foreground">
          {event.zones.join(' · ')}
        </p>
      )}
    </MediaCard>
  )
}
