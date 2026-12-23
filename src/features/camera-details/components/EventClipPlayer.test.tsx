// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup, fireEvent, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { EventClipPlayer } from './EventClipPlayer'
import { withLocale } from '#/test-utils/locale'

afterEach(() => {
  cleanup()
})

describe('EventClipPlayer', () => {
  it('renders a <video> element pointing at the proxied clip endpoint', () => {
    const { container } = render(
      <EventClipPlayer
        eventId="front_door.123"
        camera="front_door"
        label="person"
      />,
    )
    const video = container.querySelector('video') as HTMLVideoElement
    expect(video).toBeInTheDocument()
    expect(video.getAttribute('src')).toBe('/api/events/front_door.123/clip')
  })

  it('sets controls, playsInline, and preload="metadata"; does NOT set autoplay', () => {
    const { container } = render(
      <EventClipPlayer
        eventId="front_door.123"
        camera="front_door"
        label="person"
      />,
    )
    const video = container.querySelector('video') as HTMLVideoElement
    expect(video.hasAttribute('controls')).toBe(true)
    expect(video.hasAttribute('playsinline')).toBe(true)
    expect(video.getAttribute('preload')).toBe('metadata')
    expect(video.hasAttribute('autoplay')).toBe(false)
  })

  it('renders inside an aspect-ratio container', () => {
    const { container } = render(
      <EventClipPlayer
        eventId="front_door.123"
        camera="front_door"
        label="person"
      />,
    )
    const wrapper = container.firstElementChild as HTMLElement
    expect(wrapper.className).toMatch(/aspect-/)
  })

  it('has a descriptive aria-label referencing camera and label', () => {
    const { container } = render(
      <EventClipPlayer
        eventId="front_door.123"
        camera="front_door"
        label="person"
      />,
    )
    const video = container.querySelector('video') as HTMLVideoElement
    const aria = video.getAttribute('aria-label') ?? ''
    expect(aria.toLowerCase()).toContain('person')
    expect(aria.toLowerCase()).toContain('front door')
  })

  it('swaps to a "Couldn\'t load clip" fallback when the video onError fires', () => {
    const { container } = render(
      <EventClipPlayer
        eventId="front_door.123"
        camera="front_door"
        label="person"
      />,
    )
    const video = container.querySelector('video') as HTMLVideoElement
    expect(video).toBeInTheDocument()

    fireEvent.error(video)

    // After error: no video element, fallback message visible
    expect(container.querySelector('video')).toBeNull()
    expect(screen.getByText(/couldn't load clip/i)).toBeInTheDocument()
    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(
      screen.getByText("It may still be saving, or it's no longer stored."),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Try again' }),
    ).toBeInTheDocument()
  })

  it('drops the black wrapper background once errored', () => {
    const { container } = render(
      <EventClipPlayer
        eventId="front_door.123"
        camera="front_door"
        label="person"
      />,
    )
    const wrapper = container.firstElementChild as HTMLElement
    expect(wrapper).toHaveClass('bg-black')
    fireEvent.error(container.querySelector('video') as HTMLVideoElement)
    expect(wrapper).not.toHaveClass('bg-black')
  })

  it('Try again remounts a <video> with a retry query param', () => {
    const { container } = render(
      <EventClipPlayer
        eventId="front_door.123"
        camera="front_door"
        label="person"
      />,
    )
    fireEvent.error(container.querySelector('video') as HTMLVideoElement)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

    const video = container.querySelector('video') as HTMLVideoElement
    expect(video).toBeInTheDocument()
    expect(video.getAttribute('src')).toContain('retry=1')
  })

  it('keeps the same aspect-ratio wrapper after onError so layout does not shift', () => {
    const { container } = render(
      <EventClipPlayer
        eventId="front_door.123"
        camera="front_door"
        label="person"
      />,
    )
    const initialWrapper = container.firstElementChild as HTMLElement

    fireEvent.error(container.querySelector('video') as HTMLVideoElement)

    const afterWrapper = container.firstElementChild as HTMLElement
    for (const c of ['aspect-video', 'w-full', 'relative', 'overflow-hidden']) {
      expect(initialWrapper).toHaveClass(c)
      expect(afterWrapper).toHaveClass(c)
    }
  })

  it('sets the poster on the video when provided', () => {
    const { container } = render(
      <EventClipPlayer
        eventId="front_door.123"
        camera="front_door"
        label="person"
        poster="/api/events/front_door.123/snapshot"
      />,
    )
    expect(container.querySelector('video')).toHaveAttribute(
      'poster',
      '/api/events/front_door.123/snapshot',
    )
  })

  it('has no poster attribute by default', () => {
    const { container } = render(
      <EventClipPlayer
        eventId="front_door.123"
        camera="front_door"
        label="person"
      />,
    )
    expect(container.querySelector('video')).not.toHaveAttribute('poster')
  })

  it('shows a zoom button over the clip only when onZoom is given, and calls it', () => {
    const onZoom = vi.fn()
    const { rerender } = render(
      <EventClipPlayer eventId="e1" camera="front_door" label="person" />,
    )
    expect(screen.queryByRole('button', { name: /fullscreen/i })).toBeNull()
    rerender(
      <EventClipPlayer
        eventId="e1"
        camera="front_door"
        label="person"
        onZoom={onZoom}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /fullscreen/i }))
    expect(onZoom).toHaveBeenCalledOnce()
  })

  it('on error with a fallback, shows the fallback plus a compact notice and retry', () => {
    const { container } = render(
      <EventClipPlayer
        eventId="e1"
        camera="front_door"
        label="person"
        onZoom={() => {}}
        fallback={<div data-testid="fb" />}
      />,
    )
    fireEvent.error(container.querySelector('video') as HTMLVideoElement)

    expect(container.querySelector('video')).toBeNull()
    expect(screen.getByTestId('fb')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent("Couldn't load clip")
    expect(container.querySelector('.aspect-video')).toBeNull()
    expect(screen.queryByText(/Frigate may still be saving it/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(container.querySelector('video')).toBeInTheDocument()
  })

  it('renders Danish labels and the Danish error state', () => {
    const restore = withLocale('da')
    try {
      const { container } = render(
        <EventClipPlayer
          eventId="front_door.123"
          camera="front_door"
          label="person"
        />,
      )
      const video = container.querySelector('video') as HTMLVideoElement
      expect(video).toHaveAttribute(
        'aria-label',
        'Klip af Person fra Front Door',
      )
      fireEvent.error(video)
      expect(screen.getByText('Kunne ikke indlæse klippet')).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: 'Prøv igen' }),
      ).toBeInTheDocument()
    } finally {
      restore()
    }
  })
})

describe('EventClipPlayer of an ended event', () => {
  it('keeps the hint when retrying', () => {
    const { container } = render(
      <EventClipPlayer
        eventId="a.1"
        camera="front_door"
        label="person"
        ended
      />,
    )
    const src = () => container.querySelector('video')?.getAttribute('src')
    expect(src()).toBe('/api/events/a.1/clip?ended=1')

    fireEvent.error(container.querySelector('video')!)
    fireEvent.click(screen.getByRole('button'))
    expect(src()).toBe('/api/events/a.1/clip?retry=1&ended=1')
  })
})

describe('EventClipPlayer when an ongoing event ends', () => {
  const player = (ended: boolean) => (
    <EventClipPlayer
      eventId="a.1"
      camera="front_door"
      label="person"
      ended={ended}
    />
  )

  it('keeps playing the same clip', () => {
    const { container, rerender } = render(player(false))
    const video = container.querySelector('video')
    const src = video?.getAttribute('src')
    rerender(player(true))
    expect(container.querySelector('video')).toBe(video)
    expect(video?.getAttribute('src')).toBe(src)
  })

  it('replays the finished clip once playback ends', () => {
    const { container, rerender } = render(player(false))
    rerender(player(true))
    fireEvent.ended(container.querySelector('video')!)
    expect(container.querySelector('video')?.getAttribute('src')).toContain(
      'ended=1',
    )
  })

  it('loads the finished clip after a playback error', () => {
    const { container, rerender } = render(player(false))
    fireEvent.error(container.querySelector('video')!)
    rerender(player(true))
    expect(container.querySelector('video')?.getAttribute('src')).toContain(
      'ended=1',
    )
  })

  it('loads the finished clip when playback fails after the event ended', () => {
    const { container, rerender } = render(player(false))
    rerender(player(true))
    fireEvent.error(container.querySelector('video')!)
    expect(container.querySelector('video')?.getAttribute('src')).toContain(
      'ended=1',
    )
  })
})
