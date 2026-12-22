// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { withLocale } from '#/test-utils/locale'
import { NotificationSettings } from './NotificationSettings'

const hook = vi.hoisted(() => ({
  state: {} as Record<string, unknown>,
}))
vi.mock('../hooks/usePushSubscription', () => ({
  usePushSubscription: () => hook.state,
}))

const base = {
  isSupported: true,
  isPushEnabled: true,
  permissionState: 'default',
  isSubscribed: false,
  isLoading: false,
  error: null,
  subscribe: vi.fn(),
  unsubscribe: vi.fn(),
  sendTest: vi.fn(),
}

afterEach(cleanup)

describe('NotificationSettings (da)', () => {
  it('renders the unsubscribed state in Danish', async () => {
    const restore = withLocale('da')
    try {
      hook.state = base
      render(<NotificationSettings />)
      expect(
        await screen.findByRole('heading', { name: 'Notifikationer' }),
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: 'Aktivér notifikationer' }),
      ).toBeInTheDocument()
    } finally {
      restore()
    }
  })

  it('renders the unsupported state in Danish', async () => {
    const restore = withLocale('da')
    try {
      hook.state = { ...base, isSupported: false }
      render(<NotificationSettings />)
      expect(
        await screen.findByText(
          'Pushnotifikationer understøttes ikke i denne browser.',
        ),
      ).toBeInTheDocument()
    } finally {
      restore()
    }
  })
})

describe('NotificationSettings test result', () => {
  async function sendTestReturning(
    sent: number | null,
    error: string | null = null,
  ) {
    const sendTest = vi.fn().mockResolvedValue(sent)
    hook.state = { ...base, isSubscribed: true, error, sendTest }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }))
    render(<NotificationSettings />)
    await act(async () => {
      fireEvent.click(
        await screen.findByRole('button', { name: 'Send test notification' }),
      )
    })
    vi.unstubAllGlobals()
  }

  it('announces that nothing was delivered when sent is 0', async () => {
    await sendTestReturning(0)
    const message = screen.getByText(/No notification was delivered/)
    expect(message.closest('[aria-live="polite"]')).not.toBeNull()
  })

  it('shows only the error when the request fails', async () => {
    await sendTestReturning(null, 'Failed to send test notification')
    expect(
      screen.getByText('Failed to send test notification'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/No notification was delivered/)).toBeNull()
  })

  it('shows no result text for null', async () => {
    await sendTestReturning(null)
    expect(screen.queryByText(/No notification was delivered/)).toBeNull()
  })
})
