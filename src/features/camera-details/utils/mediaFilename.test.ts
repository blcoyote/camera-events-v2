import { describe, it, expect } from 'vitest'
import { mediaFilename } from './mediaFilename'

// Built from local parts so the expected string holds in any timezone.
const at = (...parts: [number, number, number, number, number]) =>
  new Date(...parts).getTime() / 1000

const make = (overrides: Partial<Parameters<typeof mediaFilename>[0]> = {}) =>
  mediaFilename({
    camera: 'front_door',
    label: 'person',
    startTime: at(2026, 11, 22, 11, 2),
    kind: 'clip',
    ...overrides,
  })

describe('mediaFilename', () => {
  it('names a clip .mp4', () => {
    expect(make()).toBe('front-door-person-2026-12-22-1102.mp4')
  })

  it('names a snapshot .jpg', () => {
    expect(make({ kind: 'snapshot' })).toBe(
      'front-door-person-2026-12-22-1102.jpg',
    )
  })

  it('zero-pads month, day, hour and minute', () => {
    expect(make({ startTime: at(2026, 0, 3, 4, 5) })).toBe(
      'front-door-person-2026-01-03-0405.mp4',
    )
  })

  it('accepts fractional seconds', () => {
    expect(make({ startTime: at(2026, 11, 22, 11, 2) + 0.987 })).toBe(
      'front-door-person-2026-12-22-1102.mp4',
    )
  })

  it('lowercases, collapses runs and trims dashes', () => {
    expect(make({ camera: '__Front  / Door!!', label: '../Person..' })).toBe(
      'front-door-person-2026-12-22-1102.mp4',
    )
  })

  it('keeps unicode letters and numbers', () => {
    expect(make({ camera: 'Køkken 2', label: 'Ræv' })).toBe(
      'køkken-2-ræv-2026-12-22-1102.mp4',
    )
  })

  it('drops parts that slug to nothing', () => {
    expect(make({ camera: '///', label: '' })).toBe('2026-12-22-1102.mp4')
  })
})
