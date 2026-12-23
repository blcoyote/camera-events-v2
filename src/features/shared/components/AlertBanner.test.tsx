import { withLocale } from '#/test-utils/locale'
// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import AlertBanner, { getAlertMessage } from './AlertBanner'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('getAlertMessage', () => {
  it('returns login_failed error message', () => {
    const result = getAlertMessage('login_failed', undefined)
    expect(result).not.toBeNull()
    expect(result!.text).toBe(
      'Something went wrong during sign-in. Please try again.',
    )
    expect(result!.type).toBe('error')
  })

  it('returns access_denied error message', () => {
    const result = getAlertMessage('access_denied', undefined)
    expect(result).not.toBeNull()
    expect(result!.text).toBe('You declined the Google sign-in request.')
    expect(result!.type).toBe('error')
  })

  it('returns invalid_state error message', () => {
    const result = getAlertMessage('invalid_state', undefined)
    expect(result).not.toBeNull()
    expect(result!.text).toBe(
      'Something went wrong during sign-in. Please try again.',
    )
    expect(result!.type).toBe('error')
  })

  it('returns logged_out success message', () => {
    const result = getAlertMessage(undefined, 'logged_out')
    expect(result).not.toBeNull()
    expect(result!.text).toBe('You have been signed out.')
    expect(result!.type).toBe('success')
  })

  it('returns null when no error or status', () => {
    const result = getAlertMessage(undefined, undefined)
    expect(result).toBeNull()
  })

  it('returns null for unknown error codes', () => {
    const result = getAlertMessage('unknown_error', undefined)
    expect(result).toBeNull()
  })

  it('ignores inherited Object.prototype keys', () => {
    expect(getAlertMessage('__defineGetter__', undefined)).toBeNull()
    expect(getAlertMessage('toString', undefined)).toBeNull()
    expect(getAlertMessage(undefined, 'constructor')).toBeNull()
  })

  it('prioritizes error over status with correct text', () => {
    const result = getAlertMessage('access_denied', 'logged_out')
    expect(result!.type).toBe('error')
    expect(result!.text).toBe('You declined the Google sign-in request.')
  })
})

describe('AlertBanner component', () => {
  it('renders the error alert text for a known error prop', () => {
    render(<AlertBanner error="login_failed" />)
    const alert = screen.getByRole('alert')
    expect(alert).toBeInTheDocument()
    expect(alert).toHaveTextContent(
      'Something went wrong during sign-in. Please try again.',
    )
  })

  it('renders the success alert text for a known status prop', () => {
    render(<AlertBanner status="logged_out" />)
    const alert = screen.getByRole('alert')
    expect(alert).toBeInTheDocument()
    expect(alert).toHaveTextContent('You have been signed out.')
  })

  it('success banner uses the near-opaque bg-surface-hover fill', () => {
    render(<AlertBanner status="logged_out" />)
    const alert = screen.getByRole('alert')
    expect(alert).toHaveClass('bg-surface-hover')
    expect(alert.className).not.toMatch(/bg-success\/10/)
  })

  it('renders nothing when given an unknown error code', () => {
    const { container } = render(<AlertBanner error="not_a_real_error" />)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(container).toBeEmptyDOMElement()
  })

  it('removes the alert from the document when dismiss button is clicked', () => {
    render(<AlertBanner error="login_failed" />)
    expect(screen.getByRole('alert')).toBeInTheDocument()

    const dismissButton = screen.getByRole('button', {
      name: 'Dismiss message',
    })
    fireEvent.click(dismissButton)

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('calls window.history.replaceState on mount when an alert is shown', () => {
    const replaceStateSpy = vi
      .spyOn(window.history, 'replaceState')
      .mockImplementation(() => {})

    render(<AlertBanner error="login_failed" />)

    expect(replaceStateSpy).toHaveBeenCalled()
  })

  it('keeps the alert after the URL cleanup empties the props', () => {
    const { rerender } = render(<AlertBanner error="access_denied" />)

    rerender(<AlertBanner />)

    expect(screen.getByRole('alert')).toHaveTextContent(
      'You declined the Google sign-in request.',
    )
  })

  it('shows a later, different message even after the first was dismissed', () => {
    const { rerender } = render(<AlertBanner error="access_denied" />)
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss message' }))
    rerender(<AlertBanner />)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    rerender(<AlertBanner status="logged_out" />)

    expect(screen.getByRole('alert')).toHaveTextContent(
      'You have been signed out.',
    )
  })
})

describe('AlertBanner in Danish', () => {
  it('localises message and dismiss label', () => {
    const restore = withLocale('da')
    try {
      expect(getAlertMessage(undefined, 'logged_out')!.text).toBe(
        'Du er logget ud.',
      )
      render(<AlertBanner error="access_denied" />)
      expect(
        screen.getByRole('button', { name: 'Luk besked' }),
      ).toBeInTheDocument()
    } finally {
      restore()
    }
  })
})
