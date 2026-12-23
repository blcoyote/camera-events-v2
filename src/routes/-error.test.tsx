// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { withLocale } from '#/test-utils/locale'
import { getRouter } from '../router'
import { RouteError } from './-error'

const invalidate = vi.fn()

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useRouter: () => ({ invalidate }),
}))

afterEach(() => {
  cleanup()
  invalidate.mockReset()
})

const renderError = (reset = vi.fn()) =>
  render(<RouteError error={new Error('Failed to fetch')} reset={reset} />)

describe('RouteError', () => {
  it('explains the failure without raw error text', () => {
    renderError()
    expect(
      screen.getByRole('heading', { name: 'Could not load this page' }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Failed to fetch/)).toBeNull()
  })

  it('retries by invalidating the router and resetting the boundary', () => {
    const reset = vi.fn()
    renderError(reset)
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(invalidate).toHaveBeenCalledOnce()
    expect(reset).toHaveBeenCalledOnce()
  })

  it('is localised', () => {
    const restore = withLocale('da')
    try {
      renderError()
      expect(
        screen.getByRole('button', { name: 'Prøv igen' }),
      ).toBeInTheDocument()
    } finally {
      restore()
    }
  })

  it('is the router default', () => {
    expect(getRouter().options.defaultErrorComponent).toBe(RouteError)
  })
})
