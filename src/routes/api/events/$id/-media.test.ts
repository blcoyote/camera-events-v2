import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type * as SessionModule from '#/features/shared/server/session'

vi.mock('#/features/shared/server/session', async (importOriginal) => ({
  ...(await importOriginal<typeof SessionModule>()),
  resolveIsAuthenticated: () => Promise.resolve(true),
}))

const savedMock = process.env.FRIGATE_MOCK
beforeEach(() => {
  process.env.FRIGATE_MOCK = 'true'
})
afterEach(() => {
  if (savedMock === undefined) delete process.env.FRIGATE_MOCK
  else process.env.FRIGATE_MOCK = savedMock
})

describe.each([
  ['clip', () => import('./clip')],
  ['snapshot', () => import('./snapshot')],
  ['thumbnail', () => import('./thumbnail')],
])('GET /api/events/$id/%s caching', (kind, load) => {
  async function cacheControl(query: string) {
    const { Route } = await load()
    const response: Response = await (Route.options.server as any).handlers.GET(
      {
        request: new Request(
          `http://app.test/api/events/1.0-abc/${kind}${query}`,
        ),
        params: { id: '1.0-abc' },
      },
    )
    return response.headers.get('Cache-Control')
  }

  it('caches privately once the event has ended', async () => {
    expect(await cacheControl('?ended=1')).toBe('private, max-age=3600')
  })

  it.each(['', '?ended=true'])('does not reuse media for "%s"', async (q) => {
    expect(await cacheControl(q)).toBe('private, no-cache')
  })
})
