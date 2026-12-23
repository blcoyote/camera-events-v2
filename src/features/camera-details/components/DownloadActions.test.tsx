// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, cleanup, screen, fireEvent } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import type { SaveMediaState } from '../hooks/useSaveMedia'
import { mediaFilename } from '../utils/mediaFilename'

const mockSave = vi.fn()
let mockState: SaveMediaState = { phase: 'idle' }
vi.mock('../hooks/useSaveMedia', () => ({
  useSaveMedia: () => ({ save: mockSave, state: mockState }),
}))

const { DownloadActions, getDownloadUrl } = await import('./DownloadActions')

const EVENT = {
  eventId: 'e1',
  camera: 'front_door',
  label: 'person',
  startTime: 1713095000,
  hasClip: true,
  hasSnapshot: true,
}

const renderActions = (overrides: Partial<typeof EVENT> = {}) =>
  render(<DownloadActions {...EVENT} {...overrides} />)

const button = (name: string) => screen.getByRole('button', { name })

beforeEach(() => {
  mockState = { phase: 'idle' }
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('getDownloadUrl', () => {
  it('appends ?download=true to the clip URL', () => {
    expect(getDownloadUrl('front_door.123', 'clip')).toBe(
      '/api/events/front_door.123/clip?download=true',
    )
  })

  it('appends ?download=true to the snapshot URL', () => {
    expect(getDownloadUrl('front_door.123', 'snapshot')).toBe(
      '/api/events/front_door.123/snapshot?download=true',
    )
  })
})

describe('DownloadActions', () => {
  it('renders nothing without clip or snapshot', () => {
    const { container } = renderActions({ hasClip: false, hasSnapshot: false })
    expect(container).toBeEmptyDOMElement()
  })

  it('renders only the clip button when only a clip exists', () => {
    renderActions({ hasSnapshot: false })
    expect(button('Save clip')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Save snapshot' })).toBeNull()
  })

  it.each([
    ['Save clip', 'clip'],
    ['Save snapshot', 'snapshot'],
  ] as const)('%s saves the right URL and file name', (name, kind) => {
    renderActions()
    fireEvent.click(button(name))
    expect(mockSave).toHaveBeenCalledWith(
      kind,
      `/api/events/e1/${kind}?download=true`,
      mediaFilename({ ...EVENT, kind }),
    )
  })

  it('disables both buttons and labels the busy one while fetching', () => {
    mockState = { phase: 'fetching', kind: 'clip' }
    renderActions()
    expect(button('Fetching…')).toBeDisabled()
    expect(button('Save snapshot')).toBeDisabled()
  })

  it('labels the ready button and announces it', () => {
    mockState = {
      phase: 'ready',
      kind: 'snapshot',
      file: new File(['x'], 'a.jpg'),
    }
    renderActions()
    expect(button('Ready: tap to save')).toBeEnabled()
    expect(button('Save clip')).toBeEnabled()
    expect(screen.getByRole('status')).toHaveTextContent('Ready: tap to save')
  })

  it('keeps an empty status region when not ready', () => {
    renderActions()
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows an alert and the normal labels on error', () => {
    mockState = { phase: 'error', kind: 'clip' }
    renderActions()
    expect(screen.getByRole('alert')).toHaveTextContent(
      "Couldn't save the file. Try again.",
    )
    expect(button('Save clip')).toBeEnabled()
  })
})

describe('getDownloadUrl of an ended event', () => {
  it('keeps download=true next to the hint', () => {
    expect(getDownloadUrl('a.1', 'clip', true)).toBe(
      '/api/events/a.1/clip?download=true&ended=1',
    )
  })
})

describe('DownloadActions of an ended event', () => {
  it('saves from the hinted URL', () => {
    render(<DownloadActions {...EVENT} ended />)
    fireEvent.click(button('Save clip'))
    expect(mockSave.mock.calls[0][1]).toBe(
      '/api/events/e1/clip?download=true&ended=1',
    )
  })
})
