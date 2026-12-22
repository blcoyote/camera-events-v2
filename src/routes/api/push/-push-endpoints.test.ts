import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  handleVapidPublicKey,
  handleSubscribe,
  handleUnsubscribe,
  handleTest,
  handleGetPreferences,
  handleSetPreference,
  handleGetAvailabilityPreference,
  handleSetAvailabilityPreference,
} from '#/features/push-notifications/server/push-handlers'
import {
  isPushEnabled,
  getVapidPublicKey,
  sendPushNotification,
} from '#/features/push-notifications/server/push'
import { getPushStore } from '#/features/push-notifications/server/push-store'
import { getCameras } from '#/features/shared/server/frigate/client'

vi.mock('#/features/push-notifications/server/push', () => ({
  isPushEnabled: vi.fn(),
  getVapidPublicKey: vi.fn(),
  sendPushNotification: vi.fn(),
}))

vi.mock('#/features/push-notifications/server/push-store', () => ({
  getPushStore: vi.fn(),
}))

vi.mock('#/features/shared/server/frigate/client', () => ({
  getCameras: vi.fn(),
}))

beforeEach(() => {
  vi.resetAllMocks()
})

describe('handleVapidPublicKey', () => {
  it('returns publicKey when configured', () => {
    vi.mocked(isPushEnabled).mockReturnValue(true)
    vi.mocked(getVapidPublicKey).mockReturnValue('test-public-key')

    const result = handleVapidPublicKey()
    expect(result).toEqual({
      status: 200,
      body: { publicKey: 'test-public-key' },
    })
  })

  it('returns 503 when not configured', () => {
    vi.mocked(isPushEnabled).mockReturnValue(false)

    const result = handleVapidPublicKey()
    expect(result.status).toBe(503)
    expect(result.body).toMatchObject({
      error: 'push_not_configured',
    })
  })
})

describe('handleSubscribe', () => {
  it('returns 401 when unauthenticated', async () => {
    const result = await handleSubscribe(null, {
      endpoint: 'https://push.example.com',
      keys: { p256dh: 'k', auth: 'a' },
    })
    expect(result.status).toBe(401)
  })

  it('returns 503 when push not configured', async () => {
    vi.mocked(isPushEnabled).mockReturnValue(false)

    const result = await handleSubscribe('user1', {
      endpoint: 'https://push.example.com',
      keys: { p256dh: 'k', auth: 'a' },
    })
    expect(result.status).toBe(503)
  })

  it('upserts subscription for authenticated user (locale omitted)', async () => {
    vi.mocked(isPushEnabled).mockReturnValue(true)
    const mockSave = vi.fn()
    vi.mocked(getPushStore).mockReturnValue({
      saveSubscription: mockSave,
    } as any)

    const result = await handleSubscribe('user1', {
      endpoint: 'https://push.example.com/sub1',
      keys: { p256dh: 'p-key', auth: 'a-key' },
    })

    expect(result.status).toBe(200)
    expect(mockSave).toHaveBeenCalledWith(
      'user1',
      'https://push.example.com/sub1',
      'p-key',
      'a-key',
      undefined,
    )
  })

  it('stores locale da when provided', async () => {
    vi.mocked(isPushEnabled).mockReturnValue(true)
    const mockSave = vi.fn()
    vi.mocked(getPushStore).mockReturnValue({
      saveSubscription: mockSave,
    } as any)
    const result = await handleSubscribe('user1', {
      endpoint: 'https://push.example.com/sub1',
      keys: { p256dh: 'p', auth: 'a' },
      locale: 'da',
    })
    expect(result.status).toBe(200)
    expect(mockSave).toHaveBeenCalledWith(
      'user1',
      'https://push.example.com/sub1',
      'p',
      'a',
      'da',
    )
  })

  it('returns 400 invalid_body for an unsupported locale', async () => {
    vi.mocked(isPushEnabled).mockReturnValue(true)
    const mockSave = vi.fn()
    vi.mocked(getPushStore).mockReturnValue({
      saveSubscription: mockSave,
    } as any)
    const result = await handleSubscribe('user1', {
      endpoint: 'https://push.example.com/sub1',
      keys: { p256dh: 'p', auth: 'a' },
      locale: 'fr',
    })
    expect(result).toEqual({ status: 400, body: { error: 'invalid_body' } })
    expect(mockSave).not.toHaveBeenCalled()
  })

  it('returns 400 when body is invalid', async () => {
    vi.mocked(isPushEnabled).mockReturnValue(true)

    const result = await handleSubscribe('user1', {
      endpoint: '',
      keys: { p256dh: '', auth: '' },
    })
    expect(result.status).toBe(400)
  })

  it('returns 400 for non-HTTPS endpoint', async () => {
    vi.mocked(isPushEnabled).mockReturnValue(true)

    const result = await handleSubscribe('user1', {
      endpoint: 'http://push.example.com/sub1',
      keys: { p256dh: 'p-key', auth: 'a-key' },
    })
    expect(result.status).toBe(400)
    expect(result.body).toMatchObject({
      error: 'endpoint_not_https',
    })
  })

  it('returns 400 for invalid endpoint URL', async () => {
    vi.mocked(isPushEnabled).mockReturnValue(true)

    const result = await handleSubscribe('user1', {
      endpoint: 'not-a-url',
      keys: { p256dh: 'p-key', auth: 'a-key' },
    })
    expect(result.status).toBe(400)
    expect(result.body).toMatchObject({
      error: 'invalid_endpoint',
    })
  })

  describe('malformed top-level body', () => {
    beforeEach(() => {
      vi.mocked(isPushEnabled).mockReturnValue(true)
    })

    it('returns 400 rather than throwing when the body is null', async () => {
      const result = await handleSubscribe('user1', null)
      expect(result.status).toBe(400)
    })

    it('returns 400 rather than throwing when the body is undefined', async () => {
      const result = await handleSubscribe('user1', undefined)
      expect(result.status).toBe(400)
    })

    it('returns 400 rather than throwing when the body is a string', async () => {
      const result = await handleSubscribe('user1', 'nope')
      expect(result.status).toBe(400)
    })

    it('returns 400 rather than throwing when the body is an array', async () => {
      const result = await handleSubscribe('user1', [])
      expect(result.status).toBe(400)
    })
  })

  describe('malformed keys field', () => {
    beforeEach(() => {
      vi.mocked(isPushEnabled).mockReturnValue(true)
    })

    it('returns 400 rather than throwing when keys is null', async () => {
      const result = await handleSubscribe('user1', {
        endpoint: 'https://push.example.com',
        keys: null,
      })
      expect(result.status).toBe(400)
    })

    it('returns 400 rather than throwing when keys is a string', async () => {
      const result = await handleSubscribe('user1', {
        endpoint: 'https://push.example.com',
        keys: 'nope',
      })
      expect(result.status).toBe(400)
    })
  })

  describe('ordering: auth before body validation', () => {
    it('returns 401 for a null body when userId is null, never 400', async () => {
      const result = await handleSubscribe(null, null)
      expect(result.status).toBe(401)
    })
  })
})

describe('handleUnsubscribe', () => {
  it('returns 401 when unauthenticated', async () => {
    const result = await handleUnsubscribe(null, {
      endpoint: 'https://push.example.com',
    })
    expect(result.status).toBe(401)
  })

  it('removes subscription for authenticated user', async () => {
    vi.mocked(isPushEnabled).mockReturnValue(true)
    const mockRemove = vi.fn()
    vi.mocked(getPushStore).mockReturnValue({
      removeSubscription: mockRemove,
    } as any)

    const result = await handleUnsubscribe('user1', {
      endpoint: 'https://push.example.com/sub1',
    })

    expect(result.status).toBe(200)
    expect(mockRemove).toHaveBeenCalledWith(
      'user1',
      'https://push.example.com/sub1',
    )
  })

  it('returns 400 when endpoint is missing', async () => {
    const result = await handleUnsubscribe('user1', {})
    expect(result.status).toBe(400)
    expect(result.body).toMatchObject({
      error: 'invalid_body',
    })
  })

  it('returns 400 when endpoint is not a string', async () => {
    const result = await handleUnsubscribe('user1', { endpoint: 123 })
    expect(result.status).toBe(400)
    expect(result.body).toMatchObject({
      error: 'invalid_body',
    })
  })

  describe('malformed top-level body', () => {
    it('returns 400 rather than throwing when the body is null', async () => {
      const result = await handleUnsubscribe('user1', null)
      expect(result.status).toBe(400)
    })

    it('returns 400 rather than throwing when the body is undefined', async () => {
      const result = await handleUnsubscribe('user1', undefined)
      expect(result.status).toBe(400)
    })

    it('returns 400 rather than throwing when the body is a string', async () => {
      const result = await handleUnsubscribe('user1', 'nope')
      expect(result.status).toBe(400)
    })

    it('returns 400 rather than throwing when the body is an array', async () => {
      const result = await handleUnsubscribe('user1', [])
      expect(result.status).toBe(400)
    })
  })

  describe('ordering: auth before body validation', () => {
    it('returns 401 for a null body when userId is null, never 400', async () => {
      const result = await handleUnsubscribe(null, null)
      expect(result.status).toBe(401)
    })
  })
})

describe('handleTest', () => {
  it('returns 401 when unauthenticated', async () => {
    const result = await handleTest(null)
    expect(result.status).toBe(401)
  })

  it('returns 503 when push not configured', async () => {
    vi.mocked(isPushEnabled).mockReturnValue(false)

    const result = await handleTest('user1')
    expect(result.status).toBe(503)
  })

  it('sends test notification to all user subscriptions', async () => {
    vi.mocked(isPushEnabled).mockReturnValue(true)
    vi.mocked(sendPushNotification).mockResolvedValue('sent')
    vi.mocked(getPushStore).mockReturnValue({
      getSubscriptionsByUserId: vi.fn(() => [
        { endpoint: 'https://push.example.com/1', p256dh: 'k1', auth: 'a1' },
        { endpoint: 'https://push.example.com/2', p256dh: 'k2', auth: 'a2' },
      ]),
    } as any)

    const result = await handleTest('user1')

    expect(result.status).toBe(200)
    expect(result.body).toEqual({ sent: 2 })
    expect(sendPushNotification).toHaveBeenCalledTimes(2)
    expect(sendPushNotification).toHaveBeenCalledWith(
      {
        endpoint: 'https://push.example.com/1',
        keys: { p256dh: 'k1', auth: 'a1' },
      },
      {
        title: 'Test Notification',
        body: 'Push notifications are working!',
        url: '/',
        tag: 'push-test',
      },
    )
  })

  it('tags the test notification so it cannot replace a camera notification', async () => {
    vi.mocked(isPushEnabled).mockReturnValue(true)
    vi.mocked(sendPushNotification).mockResolvedValue('sent')
    vi.mocked(getPushStore).mockReturnValue({
      getSubscriptionsByUserId: vi.fn(() => [
        { endpoint: 'https://push.example.com/1', p256dh: 'k1', auth: 'a1' },
      ]),
    } as any)

    await handleTest('user1')

    const payload = vi.mocked(sendPushNotification).mock.calls[0][1]
    expect(payload.tag).toBe('push-test')
  })

  it('returns sent: 0 when user has no subscriptions', async () => {
    vi.mocked(isPushEnabled).mockReturnValue(true)
    vi.mocked(getPushStore).mockReturnValue({
      getSubscriptionsByUserId: vi.fn(() => []),
    } as any)

    const result = await handleTest('user1')
    expect(result.status).toBe(200)
    expect(result.body).toEqual({ sent: 0 })
  })

  it('counts only successful deliveries, not failed ones', async () => {
    vi.mocked(isPushEnabled).mockReturnValue(true)
    vi.mocked(sendPushNotification)
      .mockResolvedValueOnce('sent') // first succeeds
      .mockRejectedValueOnce(new Error('Network error')) // second fails
    vi.mocked(getPushStore).mockReturnValue({
      getSubscriptionsByUserId: vi.fn(() => [
        { endpoint: 'https://push.example.com/1', p256dh: 'k1', auth: 'a1' },
        { endpoint: 'https://push.example.com/2', p256dh: 'k2', auth: 'a2' },
      ]),
    } as any)

    const result = await handleTest('user1')

    expect(result.status).toBe(200)
    expect(result.body).toEqual({ sent: 1 })
  })
  it('does not count an expired subscription as sent', async () => {
    vi.mocked(isPushEnabled).mockReturnValue(true)
    vi.mocked(sendPushNotification).mockResolvedValue('expired')
    vi.mocked(getPushStore).mockReturnValue({
      getSubscriptionsByUserId: vi.fn(() => [
        { endpoint: 'https://push.example.com/1', p256dh: 'k1', auth: 'a1' },
      ]),
    } as any)

    const result = await handleTest('user1')

    expect(result.body).toEqual({ sent: 0 })
  })

  it('counts only sent among mixed sent, expired and rejected', async () => {
    vi.mocked(isPushEnabled).mockReturnValue(true)
    vi.mocked(sendPushNotification)
      .mockResolvedValueOnce('sent')
      .mockResolvedValueOnce('expired')
      .mockRejectedValueOnce(new Error('Network error'))
    vi.mocked(getPushStore).mockReturnValue({
      getSubscriptionsByUserId: vi.fn(() => [
        { endpoint: 'https://push.example.com/1', p256dh: 'k1', auth: 'a1' },
        { endpoint: 'https://push.example.com/2', p256dh: 'k2', auth: 'a2' },
        { endpoint: 'https://push.example.com/3', p256dh: 'k3', auth: 'a3' },
      ]),
    } as any)

    const result = await handleTest('user1')

    expect(result.body).toEqual({ sent: 1 })
  })

  it('writes the text in each subscription locale, falling back to English', async () => {
    vi.mocked(isPushEnabled).mockReturnValue(true)
    vi.mocked(sendPushNotification).mockResolvedValue('sent')
    vi.mocked(getPushStore).mockReturnValue({
      getSubscriptionsByUserId: vi.fn(() =>
        ['da', 'en', 'fr'].map((locale) => ({
          endpoint: `https://push.example.com/${locale}`,
          p256dh: 'k',
          auth: 'a',
          locale,
        })),
      ),
    } as any)

    await handleTest('user1')

    const [da, en, unknown] = vi
      .mocked(sendPushNotification)
      .mock.calls.map((call) => call[1])
    const english = {
      title: 'Test Notification',
      body: 'Push notifications are working!',
      url: '/',
      tag: 'push-test',
    }
    expect(da).toEqual({
      ...english,
      title: 'Testnotifikation',
      body: 'Pushnotifikationer virker!',
    })
    expect(en).toEqual(english)
    expect(unknown).toEqual(english)
  })
})

describe('handleGetPreferences', () => {
  it('returns 401 when unauthenticated', async () => {
    const result = await handleGetPreferences(null)
    expect(result.status).toBe(401)
  })

  it('returns 502 when getCameras fails', async () => {
    vi.mocked(getCameras).mockResolvedValue({ ok: false, error: 'timeout' })

    const result = await handleGetPreferences('user1')
    expect(result.status).toBe(502)
  })

  it('returns camera list with preferences merged', async () => {
    vi.mocked(getCameras).mockResolvedValue({
      ok: true,
      data: ['backyard', 'driveway', 'front_porch'],
    })
    vi.mocked(getPushStore).mockReturnValue({
      getDisabledCameras: vi.fn(() => ['driveway']),
    } as any)

    const result = await handleGetPreferences('user1')
    expect(result.status).toBe(200)
    expect(result.body).toEqual({
      cameras: [
        { name: 'backyard', enabled: true },
        { name: 'driveway', enabled: false },
        { name: 'front_porch', enabled: true },
      ],
    })
  })

  it('returns all cameras as enabled when no preferences set', async () => {
    vi.mocked(getCameras).mockResolvedValue({
      ok: true,
      data: ['front_porch', 'garage'],
    })
    vi.mocked(getPushStore).mockReturnValue({
      getDisabledCameras: vi.fn(() => []),
    } as any)

    const result = await handleGetPreferences('user1')
    expect(result.status).toBe(200)
    const cameras = (result.body as any).cameras
    expect(cameras.every((c: any) => c.enabled)).toBe(true)
  })
})

describe('handleSetPreference', () => {
  it('returns 401 when unauthenticated', async () => {
    const result = await handleSetPreference(null, {
      camera: 'x',
      enabled: true,
    })
    expect(result.status).toBe(401)
  })

  it('returns 400 when camera is missing', async () => {
    const result = await handleSetPreference('user1', { enabled: true })
    expect(result.status).toBe(400)
  })

  it('returns 400 when enabled is missing', async () => {
    const result = await handleSetPreference('user1', { camera: 'front_porch' })
    expect(result.status).toBe(400)
  })

  it('returns 400 when enabled is not a boolean', async () => {
    const result = await handleSetPreference('user1', {
      camera: 'x',
      enabled: 'yes',
    })
    expect(result.status).toBe(400)
  })

  it('returns 400 for invalid camera name', async () => {
    const result = await handleSetPreference('user1', {
      camera: '../../../etc/passwd',
      enabled: true,
    })
    expect(result.status).toBe(400)
    expect(result.body).toMatchObject({
      error: 'invalid_camera_name',
    })
  })

  it('returns 400 for camera name with spaces', async () => {
    const result = await handleSetPreference('user1', {
      camera: 'front porch',
      enabled: true,
    })
    expect(result.status).toBe(400)
  })

  it('calls setPreference and returns ok', async () => {
    const mockSetPref = vi.fn()
    vi.mocked(getPushStore).mockReturnValue({
      setPreference: mockSetPref,
    } as any)

    const result = await handleSetPreference('user1', {
      camera: 'front_porch',
      enabled: false,
    })

    expect(result.status).toBe(200)
    expect(result.body).toEqual({ ok: true })
    expect(mockSetPref).toHaveBeenCalledWith('user1', 'front_porch', false)
  })

  describe('malformed top-level body', () => {
    it('returns 400 rather than throwing when the body is null', async () => {
      const result = await handleSetPreference('user1', null)
      expect(result.status).toBe(400)
    })

    it('returns 400 rather than throwing when the body is undefined', async () => {
      const result = await handleSetPreference('user1', undefined)
      expect(result.status).toBe(400)
    })

    it('returns 400 rather than throwing when the body is a string', async () => {
      const result = await handleSetPreference('user1', 'nope')
      expect(result.status).toBe(400)
    })

    it('returns 400 rather than throwing when the body is an array', async () => {
      const result = await handleSetPreference('user1', [])
      expect(result.status).toBe(400)
    })
  })

  describe('ordering: auth before body validation', () => {
    it('returns 401 for a null body when userId is null, never 400', async () => {
      const result = await handleSetPreference(null, null)
      expect(result.status).toBe(401)
    })
  })
})

describe('handleGetAvailabilityPreference', () => {
  it('returns 401 when unauthenticated', async () => {
    const result = await handleGetAvailabilityPreference(null)
    expect(result.status).toBe(401)
  })

  it('returns { enabled: false } when the store reports disabled', async () => {
    vi.mocked(getPushStore).mockReturnValue({
      isCameraAvailabilityEnabledForUser: vi.fn(() => false),
    } as any)

    const result = await handleGetAvailabilityPreference('user1')
    expect(result.status).toBe(200)
    expect(result.body).toEqual({ enabled: false })
  })

  it('returns { enabled: true } when the store reports enabled', async () => {
    vi.mocked(getPushStore).mockReturnValue({
      isCameraAvailabilityEnabledForUser: vi.fn(() => true),
    } as any)

    const result = await handleGetAvailabilityPreference('user1')
    expect(result.status).toBe(200)
    expect(result.body).toEqual({ enabled: true })
  })
})

describe('handleSetAvailabilityPreference', () => {
  it('returns 401 when unauthenticated', async () => {
    const result = await handleSetAvailabilityPreference(null, {
      enabled: true,
    })
    expect(result.status).toBe(401)
  })

  it('returns 400 when enabled is missing', async () => {
    const result = await handleSetAvailabilityPreference('user1', {})
    expect(result.status).toBe(400)
  })

  it('returns 400 when enabled is not a boolean', async () => {
    const result = await handleSetAvailabilityPreference('user1', {
      enabled: 'true',
    })
    expect(result.status).toBe(400)
  })

  it('calls setCameraAvailabilityPreference and returns ok for enabled: true', async () => {
    const mockSetPref = vi.fn()
    vi.mocked(getPushStore).mockReturnValue({
      setCameraAvailabilityPreference: mockSetPref,
    } as any)

    const result = await handleSetAvailabilityPreference('user1', {
      enabled: true,
    })

    expect(result.status).toBe(200)
    expect(result.body).toEqual({ ok: true })
    expect(mockSetPref).toHaveBeenCalledWith('user1', true)
  })

  it('calls setCameraAvailabilityPreference and returns ok for enabled: false', async () => {
    const mockSetPref = vi.fn()
    vi.mocked(getPushStore).mockReturnValue({
      setCameraAvailabilityPreference: mockSetPref,
    } as any)

    const result = await handleSetAvailabilityPreference('user1', {
      enabled: false,
    })

    expect(result.status).toBe(200)
    expect(result.body).toEqual({ ok: true })
    expect(mockSetPref).toHaveBeenCalledWith('user1', false)
  })

  describe('malformed top-level body', () => {
    it('returns 400 rather than throwing when the body is null', async () => {
      const result = await handleSetAvailabilityPreference('user1', null)
      expect(result.status).toBe(400)
    })

    it('returns 400 rather than throwing when the body is undefined', async () => {
      const result = await handleSetAvailabilityPreference('user1', undefined)
      expect(result.status).toBe(400)
    })

    it('returns 400 rather than throwing when the body is a string', async () => {
      const result = await handleSetAvailabilityPreference('user1', 'nope')
      expect(result.status).toBe(400)
    })

    it('returns 400 rather than throwing when the body is an array', async () => {
      const result = await handleSetAvailabilityPreference('user1', [])
      expect(result.status).toBe(400)
    })
  })

  describe('ordering: auth before body validation', () => {
    it('returns 401 for a null body when userId is null, never 400', async () => {
      const result = await handleSetAvailabilityPreference(null, null)
      expect(result.status).toBe(401)
    })
  })
})
