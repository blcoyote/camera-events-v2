// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest'
import { renewPreferenceCookies } from './preference-cookies'

const makeRequest = (cookie: string, init: RequestInit = {}) =>
  new Request('http://localhost/settings', {
    headers: { accept: 'text/html,application/xhtml+xml', cookie },
    ...init,
  })

const makeResponse = (headers: Record<string, string> = {}) =>
  new Response('<html></html>', {
    status: 404,
    headers: { 'content-type': 'text/html; charset=utf-8', ...headers },
  })

const ATTRIBUTES = 'Path=/; Max-Age=31536000; SameSite=Lax'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('renewPreferenceCookies', () => {
  it('renews both preference cookies that the request carries', () => {
    const res = renewPreferenceCookies(
      makeRequest('google-sso=x; event-limit=60; PARAGLIDE_LOCALE=da'),
      makeResponse(),
    )

    expect(res.headers.getSetCookie()).toEqual([
      `event-limit=60; ${ATTRIBUTES}`,
      `PARAGLIDE_LOCALE=da; ${ATTRIBUTES}`,
    ])
  })

  it('adds Secure in production', () => {
    vi.stubEnv('NODE_ENV', 'production')
    const res = renewPreferenceCookies(
      makeRequest('event-limit=60'),
      makeResponse(),
    )

    expect(res.headers.getSetCookie()).toEqual([
      `event-limit=60; ${ATTRIBUTES}; Secure`,
    ])
  })

  it('keeps the body, status and existing Set-Cookie headers', async () => {
    const res = renewPreferenceCookies(
      makeRequest('event-limit=60'),
      makeResponse({ 'set-cookie': 'google-sso=sealed; HttpOnly' }),
    )

    expect(res.status).toBe(404)
    expect(await res.text()).toBe('<html></html>')
    expect(res.headers.getSetCookie()).toEqual([
      'google-sso=sealed; HttpOnly',
      `event-limit=60; ${ATTRIBUTES}`,
    ])
  })

  it('does not override a cookie the response already sets', () => {
    const res = renewPreferenceCookies(
      makeRequest('event-limit=60; PARAGLIDE_LOCALE=da'),
      makeResponse({ 'set-cookie': 'PARAGLIDE_LOCALE=en; Path=/' }),
    )

    expect(res.headers.getSetCookie()).toEqual([
      'PARAGLIDE_LOCALE=en; Path=/',
      `event-limit=60; ${ATTRIBUTES}`,
    ])
  })

  it.each([
    '',
    'event-limit=500; PARAGLIDE_LOCALE=fr',
    'event-limit=abc; PARAGLIDE_LOCALE=',
    'x-event-limit=60; xPARAGLIDE_LOCALE=da',
  ])('never creates a cookie for request cookies %j', (cookie) => {
    const res = renewPreferenceCookies(makeRequest(cookie), makeResponse())

    expect(res.headers.getSetCookie()).toEqual([])
  })

  it.each([
    ['a non-GET request', { method: 'POST' }, {}],
    ['a fetch', { headers: { accept: '*/*', cookie: 'event-limit=60' } }, {}],
    ['a non-HTML response', {}, { 'content-type': 'application/json' }],
  ])('leaves the response of %s alone', (_name, init, headers) => {
    const response = makeResponse(headers)

    expect(
      renewPreferenceCookies(makeRequest('event-limit=60', init), response),
    ).toBe(response)
  })
})
