import '@tanstack/react-start/server-only'
import {
  EVENT_LIMIT_COOKIE,
  findEventLimitInCookies,
} from '#/features/shared/hooks/useEventLimit'
import { cookieName, isLocale } from '#/paraglide/runtime.js'

const ONE_YEAR_SECONDS = 31_536_000

/**
 * Safari caps cookies written by script at about 7 days, so re-issue the
 * preference cookies from the server on every page load. Only cookies the
 * request already has: no locale cookie means "Automatic".
 */
export function renewPreferenceCookies(
  request: Request,
  response: Response,
): Response {
  const isDocument =
    request.method === 'GET' &&
    request.headers.get('accept')?.includes('text/html') &&
    response.headers.get('content-type')?.includes('text/html')
  if (!isDocument) return response

  const cookies = request.headers.get('cookie') ?? ''
  const locale = cookies.match(
    new RegExp(`(?:^|;\\s*)${cookieName}=([^;]*)`),
  )?.[1]
  const preferences = [
    [EVENT_LIMIT_COOKIE, findEventLimitInCookies(cookies)],
    [cookieName, isLocale(locale) ? locale : null],
  ] as const

  const headers = new Headers(response.headers)
  const alreadySet = response.headers.getSetCookie()
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  for (const [name, value] of preferences) {
    if (value === null || alreadySet.some((c) => c.startsWith(`${name}=`))) {
      continue
    }
    headers.append(
      'set-cookie',
      `${name}=${value}; Path=/; Max-Age=${ONE_YEAR_SECONDS}; SameSite=Lax${secure}`,
    )
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}
