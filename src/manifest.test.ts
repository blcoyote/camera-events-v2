// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const manifest = JSON.parse(
  readFileSync(
    fileURLToPath(new URL('../public/manifest.json', import.meta.url)),
    'utf8',
  ),
)

describe('web app manifest', () => {
  it('uses the night-safe dark colour for the splash background', () => {
    expect(manifest.background_color).toBe('#0b1424')
  })

  // Android paints the installed app's navigation bar from theme_color, a
  // single colour fixed at install. Leaving it out lets the bar follow the phone.
  it('sets no theme_color so the Android navigation bar is not pinned', () => {
    expect(manifest).not.toHaveProperty('theme_color')
  })
})
