const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')

const pad = (n: number) => String(n).padStart(2, '0')

/** Readable file name in device-local time, e.g. `front-door-person-2026-12-22-1102.mp4`. */
export function mediaFilename({
  camera,
  label,
  startTime,
  kind,
}: {
  camera: string
  label: string
  startTime: number
  kind: 'clip' | 'snapshot'
}): string {
  const d = new Date(startTime * 1000)
  const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`
  const name = [slug(camera), slug(label), stamp].filter(Boolean).join('-')
  return `${name}.${kind === 'clip' ? 'mp4' : 'jpg'}`
}
