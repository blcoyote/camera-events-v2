import { describe, it, expect } from 'vitest'
import { eventMediaUrl } from './eventMediaUrl'

describe('eventMediaUrl', () => {
  it('leaves an unfinished event unhinted', () => {
    expect(eventMediaUrl('a.1', 'clip', false)).toBe('/api/events/a.1/clip')
  })

  it('hints that the event has ended', () => {
    expect(eventMediaUrl('a.1', 'snapshot', true)).toBe(
      '/api/events/a.1/snapshot?ended=1',
    )
  })

  it('keeps other query params next to the hint', () => {
    expect(eventMediaUrl('a.1', 'clip', true, { retry: '2' })).toBe(
      '/api/events/a.1/clip?retry=2&ended=1',
    )
  })
})
