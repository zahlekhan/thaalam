// What we know about a photo: pixel facts measured in code, plus the model's answers.

export type Role = 'kick' | 'percussion' | 'bass' | 'chords' | 'melody' | 'texture'
export type Mood = 'calm' | 'happy' | 'tense' | 'festive' | 'melancholy'
export type Texture = 'wooden' | 'organic' | 'metallic' | 'electronic' | 'airy'

export type CulturalRegion =
  | 'south_asian'
  | 'east_asian'
  | 'middle_eastern'
  | 'latin_caribbean'
  | 'african'
  | 'mediterranean'
  | 'celtic_folk'
  | 'jazz_urban'
  | 'electronic_club'
  | 'ambient_cinematic'
  | 'global'

export type MeterFeel = '4/4_straight' | '4/4_swung' | '3/4' | '6/8' | '7/8'

export type Emotion =
  | 'joyful'
  | 'euphoric'
  | 'peaceful'
  | 'nostalgic'
  | 'solitary'
  | 'reverent'
  | 'tense'
  | 'chaotic'
  | 'romantic'
  | 'playful'

export type Setting = 'festival' | 'street' | 'indoor' | 'coast' | 'forest' | 'transit' | 'crowd' | 'nature' | 'nightlife'
export type Weather = 'clear' | 'rain' | 'fog' | 'wind' | 'snow' | 'hot' | 'unknown'
export type SpaceDepth = 'intimate' | 'room' | 'wide' | 'cathedral'
export type AmbientCue = 'none' | 'rain' | 'surf' | 'birds' | 'crowd'
export type TimeOfDay = 'dawn' | 'day' | 'golden' | 'night'

export type MusicalBrief = {
  setting: Setting
  cultural_region: CulturalRegion
  musical_tradition: string
  emotion_primary: Emotion
  emotion_secondary?: Emotion
  time_of_day: TimeOfDay
  weather: Weather
  suggested_scale: string
  meter_feel: MeterFeel
  energy_level: number
  space_depth: SpaceDepth
  ambient_cue?: AmbientCue
}

// Privacy-safe EXIF hints extracted before shrink() strips metadata on <canvas>.
// Raw GPS coordinates are never stored or transmitted.
export type ExifHints = {
  hour?: number
  time_of_day?: TimeOfDay
  coarse_region?: CulturalRegion
  hemisphere?: 'north' | 'south'
}

// The photo's gist: whole-photo qualities the model reads, each a small choice. See CONTEXT.md.
export const GIST = {
  space: ['open', 'room', 'close'],
  gesture: ['rising', 'falling', 'level', 'round', 'scattered'],
  order: ['ordered', 'balanced', 'chaotic'],
  weight: ['heavy', 'medium', 'light'],
  focus: ['one', 'few', 'many'],
  light: ['dawn', 'day', 'golden', 'night', 'artificial'],
  motion: ['still', 'moving'],
  surface: ['smooth', 'rough'],
} as const
export type Gist = { [K in keyof typeof GIST]: (typeof GIST)[K][number] }

export type Answer = { choice: string; prob: number; unsure: boolean }
export type ModelReading = {
  model: string
  answers: Partial<Record<'mood' | 'energy' | 'texture' | 'role' | keyof Gist, Answer>>
  brief?: MusicalBrief
}

export type Pixels = {
  brightness: number // 0 dark .. 1 bright
  warmth: number // -1 blue .. 1 amber
  busyness: number // 0 smooth .. 1 detailed
  palette: string[] // main colours, strongest first
  hue: number // 0..11, the strongest hue bucket
  // Added later; cards measured before then don't have these.
  saturation?: number // 0 grey .. 1 vivid
  clash?: number // 0 one hue .. 1 colours from all round the wheel
  sharpness?: number // 0 soft, blurry edges .. 1 hard edges
  exif?: ExifHints // coarse time/region hints captured before shrink()
}

// How the colour field feels, like a Rothko: light colours feel pleasant, vivid ones
// energetic, a clash of hues tense. Both 0..1.
export type ColourFeel = { valence: number; arousal: number }

export type Reading = {
  role: Role
  mood: Mood
  energy: number
  texture: Texture
  gist: Gist
  colour: ColourFeel
  colourMood: Mood // the mood the colours alone suggest
  moodProb: number
  model: string
  guessed: boolean // true when the model was unsure and pixels filled in
  pixels: Pixels
  brief?: MusicalBrief
  exif?: ExifHints
}

export function timeOfDayFromHour(hour: number): TimeOfDay {
  if (hour >= 5 && hour <= 7) return 'dawn'
  if (hour >= 8 && hour <= 16) return 'day'
  if (hour >= 17 && hour <= 19) return 'golden'
  return 'night'
}

// Map GPS coordinates to a coarse cultural/musical region and immediately discard exact coordinates.
export function regionFromCoords(lat: number, lon: number): CulturalRegion {
  if (lat >= 5 && lat <= 37 && lon >= 66 && lon <= 98) return 'south_asian'
  if (lat >= 18 && lat <= 47 && lon >= 98 && lon <= 148) return 'east_asian'
  if (lat >= 12 && lat <= 42 && lon >= 34 && lon <= 66) return 'middle_eastern'
  if (lat >= 30 && lat <= 46 && lon >= -10 && lon <= 34) return 'mediterranean'
  if (lat >= 50 && lat <= 61 && lon >= -11 && lon <= 2) return 'celtic_folk'
  if (lat >= -56 && lat <= 32 && lon >= -118 && lon <= -34) return 'latin_caribbean'
  if (lat >= -35 && lat <= 18 && lon >= -18 && lon <= 52) return 'african'
  return 'global'
}

function readAscii(view: DataView, offset: number, count: number): string {
  let out = ''
  const end = Math.min(view.byteLength, offset + count)
  for (let i = offset; i < end; i++) {
    const ch = view.getUint8(i)
    if (ch === 0) break
    out += String.fromCharCode(ch)
  }
  return out
}

function readDms(view: DataView, offset: number, le: boolean): number | null {
  if (offset + 24 > view.byteLength) return null
  const rat = (o: number) => {
    const num = view.getUint32(o, le)
    const den = view.getUint32(o + 4, le)
    return den ? num / den : 0
  }
  return rat(offset) + rat(offset + 8) / 60 + rat(offset + 16) / 3600
}

// Lightweight zero-dependency JPEG EXIF reader. Extracts only coarse capture hour
// and coarse geographic region before shrink() re-encodes through <canvas>.
export function parseExifBytes(bytes: Uint8Array): ExifHints | null {
  if (bytes.length < 12 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let pos = 2
  while (pos + 4 <= view.byteLength) {
    if (view.getUint8(pos) !== 0xff) break
    const marker = view.getUint8(pos + 1)
    if (marker === 0xda || marker === 0xd9) break // SOS or EOI
    const len = view.getUint16(pos + 2, false)
    if (len < 2 || pos + 2 + len > view.byteLength) break
    if (marker === 0xe1 && len >= 14 && readAscii(view, pos + 4, 6) === 'Exif') {
      const tiff = pos + 10
      const order = readAscii(view, tiff, 2)
      if (order !== 'II' && order !== 'MM') return null
      const le = order === 'II'
      if (view.getUint16(tiff + 2, le) !== 42) return null
      const ifd0 = tiff + view.getUint32(tiff + 4, le)

      let dateTime = ''
      let exifIfd = 0
      let gpsIfd = 0

      const scanIfd = (ifdOffset: number, onEntry: (tag: number, type: number, count: number, valOffset: number) => void) => {
        if (ifdOffset + 2 > view.byteLength) return
        const entries = view.getUint16(ifdOffset, le)
        for (let i = 0; i < entries; i++) {
          const entry = ifdOffset + 2 + i * 12
          if (entry + 12 > view.byteLength) break
          const tag = view.getUint16(entry, le)
          const type = view.getUint16(entry + 2, le)
          const count = view.getUint32(entry + 4, le)
          const typeSize = type === 1 || type === 2 || type === 7 ? 1 : type === 3 ? 2 : type === 4 || type === 9 ? 4 : type === 5 || type === 10 ? 8 : 1
          const total = count * typeSize
          const valOffset = total <= 4 ? entry + 8 : tiff + view.getUint32(entry + 8, le)
          if (valOffset < view.byteLength) onEntry(tag, type, count, valOffset)
        }
      }

      scanIfd(ifd0, (tag, _type, count, valOffset) => {
        if (tag === 0x0132 && !dateTime) dateTime = readAscii(view, valOffset, count)
        if (tag === 0x8769 && valOffset + 4 <= view.byteLength) exifIfd = tiff + view.getUint32(valOffset, le)
        if (tag === 0x8825 && valOffset + 4 <= view.byteLength) gpsIfd = tiff + view.getUint32(valOffset, le)
      })

      if (exifIfd) {
        scanIfd(exifIfd, (tag, _type, count, valOffset) => {
          if (tag === 0x9003) dateTime = readAscii(view, valOffset, count)
        })
      }

      const hints: ExifHints = {}
      const tm = dateTime.match(/\d{4}:\d{2}:\d{2}\s+(\d{2}):\d{2}/)
      if (tm) {
        const hour = Number(tm[1])
        if (Number.isFinite(hour) && hour >= 0 && hour <= 23) {
          hints.hour = hour
          hints.time_of_day = timeOfDayFromHour(hour)
        }
      }

      if (gpsIfd) {
        let latRef = ''
        let lonRef = ''
        let latVal: number | null = null
        let lonVal: number | null = null
        scanIfd(gpsIfd, (tag, _type, count, valOffset) => {
          if (tag === 0x0001) latRef = readAscii(view, valOffset, count).toUpperCase()
          if (tag === 0x0002 && count >= 3) latVal = readDms(view, valOffset, le)
          if (tag === 0x0003) lonRef = readAscii(view, valOffset, count).toUpperCase()
          if (tag === 0x0004 && count >= 3) lonVal = readDms(view, valOffset, le)
        })
        if (latVal !== null && lonVal !== null) {
          const lat = latRef === 'S' ? -latVal : latVal
          const lon = lonRef === 'W' ? -lonVal : lonVal
          if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
            hints.hemisphere = lat >= 0 ? 'north' : 'south'
            hints.coarse_region = regionFromCoords(lat, lon)
          }
        }
      }
      return Object.keys(hints).length ? hints : null
    }
    pos += 2 + len
  }
  return null
}

// Read only the first 128 KB of a photo file to extract EXIF before shrink() discards it.
export async function extractExif(file: Blob): Promise<ExifHints | null> {
  try {
    const slice = file.slice(0, 128 * 1024)
    const buf = await slice.arrayBuffer()
    return parseExifBytes(new Uint8Array(buf))
  } catch {
    return null
  }
}

// Downscale a photo for upload and display.
export async function shrink(file: Blob, max = 512): Promise<string> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * scale)
  c.height = Math.round(bmp.height * scale)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.85)
}

export async function measurePixels(src: string): Promise<Pixels> {
  const img = new Image()
  img.src = src
  await img.decode()
  const N = 64
  const c = document.createElement('canvas')
  c.width = c.height = N
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0, N, N)
  const d = ctx.getImageData(0, 0, N, N).data

  let lum = 0
  let warm = 0
  let edges = 0
  let satSum = 0
  let hueX = 0, hueY = 0, hueW = 0
  let strong = 0, soft = 0
  const luma = new Float32Array(N * N)
  const buckets = Array.from({ length: 12 }, () => ({ w: 0, r: 0, g: 0, b: 0 }))
  for (let i = 0; i < N * N; i++) {
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2]
    const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255
    luma[i] = l
    lum += l
    warm += (r - b) / 255
    const max = Math.max(r, g, b), min = Math.min(r, g, b)
    const sat = max === 0 ? 0 : (max - min) / max
    const h = hueOf(r, g, b)
    satSum += sat
    // Hue spread only counts colourful pixels; greys have no hue.
    if (sat > 0.25 && max > 40) {
      hueX += Math.cos((h * Math.PI) / 180)
      hueY += Math.sin((h * Math.PI) / 180)
      hueW++
    }
    const k = Math.floor(h / 30) % 12
    const w = sat * (max / 255) + 0.02
    buckets[k].w += w
    buckets[k].r += r * w
    buckets[k].g += g * w
    buckets[k].b += b * w
  }
  for (let y = 0; y < N - 1; y++)
    for (let x = 0; x < N - 1; x++) {
      const i = y * N + x
      const dx = Math.abs(luma[i] - luma[i + 1]), dy = Math.abs(luma[i] - luma[i + N])
      edges += dx + dy
      for (const e of [dx, dy]) {
        if (e > 0.12) strong++
        else if (e > 0.02) soft++
      }
    }

  const ranked = buckets.map((b, i) => ({ ...b, i })).sort((a, b) => b.w - a.w)
  const palette = ranked.slice(0, 3).filter((b) => b.w > 0).map((b) => {
    const hex = (v: number) => Math.round(v / b.w).toString(16).padStart(2, '0')
    return `#${hex(b.r)}${hex(b.g)}${hex(b.b)}`
  })
  return {
    brightness: lum / (N * N),
    warmth: Math.max(-1, Math.min(1, (warm / (N * N)) * 3)),
    busyness: Math.min(1, (edges / ((N - 1) * (N - 1))) * 4),
    palette,
    hue: ranked[0].i,
    saturation: satSum / (N * N),
    clash: hueW ? 1 - Math.hypot(hueX, hueY) / hueW : 0,
    sharpness: strong + soft ? strong / (strong + soft) : 0.5,
  }
}

function hueOf(r: number, g: number, b: number) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  if (max === min) return 0
  const d = max - min
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return h * 60
}

// Combine the model's answers with pixel facts. Where the model is unsure, pixels decide.
// Model answers are only trusted when they're in the question's own vocabulary —
// an off-menu choice would crash the lookup tables in music.ts.
const MOODS = new Set<Mood>(['calm', 'happy', 'tense', 'festive', 'melancholy'])
const TEXTURES = new Set<Texture>(['wooden', 'organic', 'metallic', 'electronic', 'airy'])
const ROLES = new Set<Role>(['kick', 'percussion', 'bass', 'chords', 'melody', 'texture'])
const ENERGIES = new Set(['1', '2', '3', '4', '5'])

export function combine(m: ModelReading | null, pixels: Pixels): Reading {
  const p = { saturation: 0.3, clash: 0, sharpness: 0.5, ...pixels }
  const a = m?.answers
  const brief = m?.brief
  const exif = pixels.exif
  const use = <T extends string>(k: keyof ModelReading['answers'], ok: Set<string> | readonly string[]) => {
    const x = a?.[k]
    const allowed = ok instanceof Set ? ok.has(x?.choice ?? '') : ok.includes(x?.choice ?? '')
    return (x && !x.unsure && allowed ? x.choice : null) as T | null
  }

  const colour = colourFeel(p)
  // Vivid colour pushes energy up a step, grey colour pulls it down.
  const nudge = colour.arousal > 0.75 ? 1 : colour.arousal < 0.2 ? -1 : 0
  const baseEnergy = use('energy', ENERGIES)
    ? Number(use('energy', ENERGIES))
    : brief?.energy_level ?? Math.round(1 + p.busyness * 4)
  // When a Musical Brief is present and reports a stronger cultural/event energy (e.g. Holi = 5),
  // blend it with Jev's energy so energetic festivals don't get flattened.
  const blendedEnergy =
    brief && use('energy', ENERGIES) ? Math.round((baseEnergy + brief.energy_level) / 2) : baseEnergy
  const energy = blendedEnergy + nudge
  const mood = use<Mood>('mood', MOODS) ?? moodOf(colour)
  const texture = use<Texture>('texture', TEXTURES) ?? (p.warmth > 0.1 ? 'wooden' : p.brightness > 0.6 ? 'airy' : 'electronic')
  const byHue: Role[] = ['chords', 'melody', 'kick', 'texture']
  const role =
    use<Role>('role', ROLES) ?? (p.brightness < 0.3 ? 'bass' : p.busyness > 0.55 ? 'percussion' : byHue[p.hue % 4])

  // Where the model gives no gist answer, EXIF and pixels give a plain guess.
  const fallbackLight: Gist['light'] =
    exif?.time_of_day ?? brief?.time_of_day ?? (p.brightness < 0.25 ? 'night' : p.warmth > 0.3 ? 'golden' : 'day')
  const gist: Gist = {
    space: use('space', GIST.space) ?? 'room',
    gesture: use('gesture', GIST.gesture) ?? 'level',
    order: use('order', GIST.order) ?? (p.busyness > 0.55 ? 'chaotic' : 'balanced'),
    weight: use('weight', GIST.weight) ?? (p.brightness < 0.3 ? 'heavy' : p.brightness > 0.7 ? 'light' : 'medium'),
    focus: use('focus', GIST.focus) ?? (p.busyness > 0.6 ? 'many' : 'one'),
    light: use('light', GIST.light) ?? fallbackLight,
    motion: use('motion', GIST.motion) ?? 'still',
    surface: use('surface', GIST.surface) ?? (p.busyness > 0.5 && p.sharpness > 0.5 ? 'rough' : 'smooth'),
  }

  return {
    role,
    mood,
    energy: Number.isFinite(energy) ? Math.max(1, Math.min(5, energy)) : 3,
    texture,
    gist,
    colour,
    colourMood: moodOf(colour),
    moodProb: a?.mood?.prob ?? 0,
    model: m?.model ?? 'pixels',
    guessed: !a || (['mood', 'energy', 'texture', 'role'] as const).some((k) => a[k]?.unsure),
    pixels: p,
    ...(brief ? { brief } : {}),
    ...(exif ? { exif } : {}),
  }
}

const clamp = (v: number) => Math.max(0, Math.min(1, v))

// Light colours read pleasant, warm ones a little more so, clashing ones less.
// Vivid colours read energetic. Typical photos have saturation 0.1 to 0.6.
function colourFeel(p: Pick<Required<Pixels>, 'brightness' | 'warmth' | 'saturation' | 'clash'>): ColourFeel {
  return {
    valence: clamp(0.65 * p.brightness + 0.2 * ((p.warmth + 1) / 2) + 0.15 * (1 - p.clash)),
    arousal: clamp(p.saturation / 0.6 + (p.clash > 0.6 ? 0.15 : 0)),
  }
}

function moodOf({ valence, arousal }: ColourFeel): Mood {
  if (valence >= 0.5) return arousal >= 0.7 ? 'festive' : arousal >= 0.45 ? 'happy' : 'calm'
  return arousal >= 0.5 ? 'tense' : 'melancholy'
}

export const API_URL: string = (import.meta.env?.VITE_API_URL ?? '').replace(/\/$/, '')

// The server refused the photo itself (nudity/profanity), not just the reading.
export class PhotoRejected extends Error {}

export async function askModel(src: string, model: string, exif?: ExifHints | null): Promise<ModelReading> {
  const blob = await (await fetch(src)).blob()
  const form = new FormData()
  form.append('photo', blob, 'photo.jpg')
  if (exif) form.append('exif', JSON.stringify(exif))
  const r = await fetch(`${API_URL}/api/analyze?model=${encodeURIComponent(model)}`, { method: 'POST', body: form })
  if (!r.ok) {
    let detail = `analyze failed: ${r.status}`
    try {
      detail = (await r.json()).detail ?? detail
    } catch {}
    if (r.status === 422) throw new PhotoRejected(detail)
    throw new Error(detail)
  }
  return r.json()
}

// Store a cleared photo in R2 and get back its permanent URL. Falls back to
// the inline data URL when upload isn't available (local dev without R2).
export async function uploadPhoto(src: string): Promise<string> {
  try {
    const blob = await (await fetch(src)).blob()
    const form = new FormData()
    form.append('photo', blob, 'photo.jpg')
    const r = await fetch(`${API_URL}/api/photos`, { method: 'POST', body: form })
    if (r.ok) return (await r.json()).url
  } catch (e) {
    console.warn(e)
  }
  return src
}
