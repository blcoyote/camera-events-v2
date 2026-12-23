/**
 * URL of an event's media proxy. `ended=1` lets the browser cache the response:
 * until the event ends, the media is still growing.
 */
export function eventMediaUrl(
  eventId: string,
  kind: 'clip' | 'snapshot' | 'thumbnail',
  ended: boolean,
  params: Record<string, string> = {},
): string {
  const query = new URLSearchParams(
    ended ? { ...params, ended: '1' } : params,
  ).toString()
  return `/api/events/${eventId}/${kind}${query ? `?${query}` : ''}`
}
