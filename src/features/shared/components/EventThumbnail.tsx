import { useState } from 'react'
import { eventMediaUrl } from '#/features/shared/utils/eventMediaUrl'

export function EventThumbnail({
  eventId,
  ended = false,
}: {
  eventId: string
  ended?: boolean
}) {
  const src = eventMediaUrl(eventId, 'thumbnail', ended)
  const [failedSrc, setFailedSrc] = useState<string | null>(null)

  if (failedSrc === src) {
    return (
      <div className="flex aspect-video items-center justify-center bg-card text-muted-foreground">
        <svg
          width="32"
          height="32"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="opacity-40"
        >
          <path d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14" />
          <rect x="1" y="6" width="14" height="12" rx="2" ry="2" />
        </svg>
      </div>
    )
  }

  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => setFailedSrc(src)}
      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
    />
  )
}
