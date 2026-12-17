import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  handleLiveness,
  handleReadiness,
  _clearDbCheckCache,
} from './health-handlers'
import { openSqlite } from '#/features/shared/server/sqlite'
import { existsSync } from 'node:fs'
import { log } from '#/features/shared/server/log'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('#/features/shared/server/log', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

vi.mock('#/features/shared/server/sqlite', () => ({
  openSqlite: vi.fn(),
}))

vi.mock('node:fs', () => ({
  existsSync: vi.fn(),
}))

beforeEach(() => {
  vi.resetAllMocks()
  _clearDbCheckCache()
})

describe('handleLiveness', () => {
  it('returns 200 with status ok', () => {
    const result = handleLiveness()
    expect(result.status).toBe(200)
    expect(result.body.status).toBe('ok')
  })

  it('includes an ISO timestamp', () => {
    const before = Date.now()
    const result = handleLiveness()
    const after = Date.now()
    const ts = new Date(result.body.timestamp).getTime()
    expect(ts).toBeGreaterThanOrEqual(before)
    expect(ts).toBeLessThanOrEqual(after)
  })
})

describe('handleReadiness', () => {
  const originalMqttUrl = process.env.MQTT_URL
  const originalFrigateMock = process.env.FRIGATE_MOCK
  const originalSecret = process.env.SESSION_SECRET
  const originalSecretFile = process.env.SESSION_SECRET_FILE

  beforeEach(() => {
    process.env.SESSION_SECRET = 's'.repeat(40)
    delete process.env.SESSION_SECRET_FILE
  })

  afterEach(() => {
    if (originalSecret === undefined) delete process.env.SESSION_SECRET
    else process.env.SESSION_SECRET = originalSecret
    if (originalSecretFile === undefined) delete process.env.SESSION_SECRET_FILE
    else process.env.SESSION_SECRET_FILE = originalSecretFile

    if (originalMqttUrl === undefined) delete process.env.MQTT_URL
    else process.env.MQTT_URL = originalMqttUrl

    if (originalFrigateMock === undefined) delete process.env.FRIGATE_MOCK
    else process.env.FRIGATE_MOCK = originalFrigateMock
  })

  it('returns 200 when DB file does not exist yet', async () => {
    vi.mocked(existsSync).mockReturnValue(false)
    delete process.env.MQTT_URL

    const result = await handleReadiness('/tmp/nonexistent.db')

    expect(result.status).toBe(200)
    expect(result.body).toEqual({ status: 'ok' })
  })

  it('returns 200 when DB is accessible', async () => {
    vi.mocked(existsSync).mockReturnValue(true)
    const mockDb = {
      prepare: vi.fn().mockReturnValue({ get: vi.fn() }),
      close: vi.fn(),
    }
    vi.mocked(openSqlite).mockResolvedValue(mockDb as never)
    delete process.env.MQTT_URL

    const result = await handleReadiness('/tmp/existing.db')

    expect(result.status).toBe(200)
    expect(result.body).toEqual({ status: 'ok' })
    expect(mockDb.close).toHaveBeenCalled()
  })

  it('returns 503 when DB open fails', async () => {
    vi.mocked(existsSync).mockReturnValue(true)
    vi.mocked(openSqlite).mockRejectedValue(new Error('SQLITE_CANTOPEN'))
    delete process.env.MQTT_URL

    const result = await handleReadiness('/tmp/bad.db')

    expect(result.status).toBe(503)
    expect(result.body).toEqual({ status: 'degraded' })
    expect(log.error).toHaveBeenCalledWith(
      'health',
      'Readiness DB check failed',
      expect.any(Error),
      { detail: 'SQLITE_CANTOPEN' },
    )
  })

  it('closes the DB even when query throws', async () => {
    vi.mocked(existsSync).mockReturnValue(true)
    const mockDb = {
      prepare: vi.fn().mockReturnValue({
        get: vi.fn().mockImplementation(() => {
          throw new Error('disk I/O error')
        }),
      }),
      close: vi.fn(),
    }
    vi.mocked(openSqlite).mockResolvedValue(mockDb as never)
    delete process.env.MQTT_URL

    const result = await handleReadiness('/tmp/bad.db')

    expect(result.body).toEqual({ status: 'degraded' })
    expect(mockDb.close).toHaveBeenCalled()
    expect(log.error).toHaveBeenCalledWith(
      'health',
      'Readiness DB check failed',
      expect.any(Error),
      { detail: 'disk I/O error' },
    )
  })

  it('returns 503 when the session secret is unavailable', async () => {
    vi.mocked(existsSync).mockReturnValue(false)
    delete process.env.SESSION_SECRET

    const result = await handleReadiness('/tmp/nonexistent.db')

    expect(result.status).toBe(503)
    expect(result.body).toEqual({ status: 'degraded' })
    expect(log.error).toHaveBeenCalledWith(
      'health',
      'Readiness session secret check failed',
      expect.any(Error),
    )
  })

  it('returns only the status, no details', async () => {
    vi.mocked(existsSync).mockReturnValue(true)
    vi.mocked(openSqlite).mockRejectedValue(new Error('SQLITE_CANTOPEN'))

    const result = await handleReadiness('/tmp/bad.db')

    expect(result.body).toEqual({ status: 'degraded' })
  })
})

describe('handleReadiness — DB check caching', () => {
  afterEach(() => {
    vi.useRealTimers()
    _clearDbCheckCache()
  })

  it('coalesces concurrent requests into a single DB call', async () => {
    vi.mocked(existsSync).mockReturnValue(true)
    const mockDb = {
      prepare: vi.fn().mockReturnValue({ get: vi.fn() }),
      close: vi.fn(),
    }
    vi.mocked(openSqlite).mockResolvedValue(mockDb as never)

    await Promise.all([
      handleReadiness('/tmp/db.db'),
      handleReadiness('/tmp/db.db'),
      handleReadiness('/tmp/db.db'),
    ])

    expect(openSqlite).toHaveBeenCalledTimes(1)
  })

  it('queries the DB only once within the cache TTL window', async () => {
    vi.useFakeTimers()
    vi.mocked(existsSync).mockReturnValue(true)
    const mockDb = {
      prepare: vi.fn().mockReturnValue({ get: vi.fn() }),
      close: vi.fn(),
    }
    vi.mocked(openSqlite).mockResolvedValue(mockDb as never)

    await handleReadiness('/tmp/db.db')
    await handleReadiness('/tmp/db.db')
    await handleReadiness('/tmp/db.db')

    expect(openSqlite).toHaveBeenCalledTimes(1)
  })

  it('re-queries the DB after the cache TTL expires', async () => {
    vi.useFakeTimers()
    vi.mocked(existsSync).mockReturnValue(true)
    const mockDb = {
      prepare: vi.fn().mockReturnValue({ get: vi.fn() }),
      close: vi.fn(),
    }
    vi.mocked(openSqlite).mockResolvedValue(mockDb as never)

    await handleReadiness('/tmp/db.db')
    vi.advanceTimersByTime(6_000)
    await handleReadiness('/tmp/db.db')

    expect(openSqlite).toHaveBeenCalledTimes(2)
  })
})

describe('handleReadiness — real SQLite files', () => {
  const originalSecret = process.env.SESSION_SECRET
  let dir: string

  beforeEach(async () => {
    process.env.SESSION_SECRET = 's'.repeat(40)
    const fs = await vi.importActual<typeof import('node:fs')>('node:fs')
    const sqlite = await vi.importActual<
      typeof import('#/features/shared/server/sqlite')
    >('#/features/shared/server/sqlite')
    vi.mocked(existsSync).mockImplementation(fs.existsSync)
    vi.mocked(openSqlite).mockImplementation(sqlite.openSqlite)
    dir = fs.mkdtempSync(join(tmpdir(), 'health-'))
  })

  afterEach(async () => {
    const fs = await vi.importActual<typeof import('node:fs')>('node:fs')
    fs.rmSync(dir, { recursive: true, force: true })
    if (originalSecret === undefined) delete process.env.SESSION_SECRET
    else process.env.SESSION_SECRET = originalSecret
  })

  it('returns 503 when the file is not a SQLite database', async () => {
    const fs = await vi.importActual<typeof import('node:fs')>('node:fs')
    const path = join(dir, 'garbage.db')
    fs.writeFileSync(path, 'this is not a sqlite database'.repeat(300))

    const result = await handleReadiness(path)

    expect(result).toEqual({ status: 503, body: { status: 'degraded' } })
  })

  it('returns 200 for a valid SQLite database', async () => {
    const sqlite = await vi.importActual<
      typeof import('#/features/shared/server/sqlite')
    >('#/features/shared/server/sqlite')
    const path = join(dir, 'ok.db')
    const db = await sqlite.openSqlite(path)
    db.exec('CREATE TABLE t (id INTEGER)')
    db.close()

    const result = await handleReadiness(path)

    expect(result).toEqual({ status: 200, body: { status: 'ok' } })
  })
})
