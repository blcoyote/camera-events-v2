import { describe, expect, it } from 'vitest'
import {
  getDetailPageState,
  formatTimestamp,
  formatDuration,
} from '#/features/camera-details/pages/CameraEventDetailPage'
import { getDownloadUrl } from '#/features/camera-details/components/DownloadActions'
import { withLocale } from '#/test-utils/locale'
import { formatCameraName } from '#/features/shared/utils/eventFormatting'
import type { FrigateEvent } from '#/features/shared/server/frigate/types'

function makeEvent(overrides: Partial<FrigateEvent> = {}): FrigateEvent {
  return {
    id: '1.0-abc',
    label: 'person',
    sub_label: null,
    camera: 'front_porch',
    start_time: Date.now() / 1000 - 60,
    end_time: Date.now() / 1000,
    false_positive: null,
    zones: [],
    thumbnail: '',
    has_clip: false,
    has_snapshot: false,
    retain_indefinitely: false,
    plus_id: null,
    box: null,
    top_score: null,
    data: {
      attributes: [],
      box: [0.5, 0.5, 0.1, 0.2],
      region: [0, 0, 1, 1],
      score: 0.85,
      top_score: 0.85,
      type: 'object',
    },
    ...overrides,
  }
}

describe('getDetailPageState', () => {
  // An ID whose embedded start time is far in the past, so a 404 on it is a
  // genuine "gone" rather than an event Frigate is still writing.
  const OLD_ID = '1713095000.123456-abcdef'
  const NOW = 1713095000_000 + 24 * 60 * 60 * 1000

  it('returns event state when result is ok', () => {
    const event = makeEvent()
    const state = getDetailPageState({ ok: true, data: event }, OLD_ID, NOW)
    expect(state.kind).toBe('event')
    if (state.kind === 'event') {
      expect(state.event).toBe(event)
    }
  })

  it('returns a non-pending 404 within 24h as ghost', () => {
    const state = getDetailPageState(
      { ok: false, error: 'HTTP 404', status: 404 },
      OLD_ID,
      NOW,
    )
    expect(state.kind).toBe('ghost')
  })

  it('returns gone for a 400 even when the ID is recent', () => {
    const state = getDetailPageState(
      { ok: false, error: 'Invalid event ID', status: 400 },
      OLD_ID,
      1713095000_000 + 1000,
    )
    expect(state.kind).toBe('gone')
  })

  it('returns unreachable on other errors', () => {
    const state = getDetailPageState(
      { ok: false, error: 'timeout' },
      OLD_ID,
      NOW,
    )
    expect(state.kind).toBe('unreachable')
  })
})

describe('formatCameraName', () => {
  it('converts snake_case to Title Case', () => {
    expect(formatCameraName('front_porch')).toBe('Front Porch')
  })

  it('handles single word', () => {
    expect(formatCameraName('garage')).toBe('Garage')
  })
})

describe('formatTimestamp', () => {
  it('returns a formatted date string', () => {
    // 2026-04-14 12:00 UTC
    const ts = new Date('2026-04-14T12:00:00Z').getTime() / 1000
    const result = formatTimestamp(ts)
    expect(result).toContain('Apr')
    expect(result).toContain('14')
  })
})

describe('formatTimestamp in da', () => {
  it('uses Danish month names and 24h time', () => {
    const restore = withLocale('da')
    try {
      const result = formatTimestamp(1793412744)
      expect(result).toContain('31. okt.')
      expect(result).toContain('03.12')
    } finally {
      restore()
    }
  })
})

describe('formatDuration', () => {
  it('says an event without an end time is ongoing', () => {
    expect(formatDuration(100, null)).toBe('Ongoing')
  })

  it('formats seconds-only durations', () => {
    expect(formatDuration(100, 130)).toBe('30s')
  })

  it('formats minute durations', () => {
    expect(formatDuration(100, 280)).toBe('3m')
  })

  it('formats mixed minute and second durations', () => {
    expect(formatDuration(100, 235)).toBe('2m 15s')
  })
})

describe('getDownloadUrl', () => {
  it('returns clip API path with download param for clip kind', () => {
    expect(getDownloadUrl('abc.123', 'clip')).toBe(
      '/api/events/abc.123/clip?download=true',
    )
  })

  it('returns snapshot API path with download param for snapshot kind', () => {
    expect(getDownloadUrl('abc.123', 'snapshot')).toBe(
      '/api/events/abc.123/snapshot?download=true',
    )
  })
})
