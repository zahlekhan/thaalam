// Readings in, Strudel code out. The model never writes music: it reads the photo's gist,
// mood, and optional Musical Brief, and these menus decide what can be played.

import { DEFAULT_INSTRUMENT, pickInstrument, type Sound } from './instruments.ts'
import type { AmbientCue, CulturalRegion, Emotion, Gist, MeterFeel, Mood, Reading, Role, SpaceDepth } from './reading.ts'

export { DEFAULT_INSTRUMENT as INSTRUMENT }
export type { Sound }

export type PlayingCard = {
  id: string
  reading: Reading
  pos?: { x: number; y: number }
}

export type PartOptions = {
  key?: string
  roots?: readonly number[]
  meter?: MeterFeel
  pos?: { x: number; y: number }
  fillEvery?: number
}

const DEFAULT_KEY = 'A'
const SCALE: Record<Mood, string> = {
  calm: 'major:pentatonic',
  happy: 'major',
  tense: 'phrygian',
  festive: 'mixolydian',
  melancholy: 'minor',
}

const ALLOWED_SCALES = new Set([
  'major',
  'minor',
  'major:pentatonic',
  'minor:pentatonic',
  'dorian',
  'phrygian',
  'lydian',
  'mixolydian',
  'double:harmonic:major',
  'harmonic:minor',
  'hirajoshi',
  'in-sen',
  'pelog',
  'blues',
  'flamenco',
  'persian',
])

const REGION_SCALE: Partial<Record<CulturalRegion, Partial<Record<Mood, string>>>> = {
  south_asian: { festive: 'mixolydian', happy: 'lydian', calm: 'lydian', tense: 'double:harmonic:major', melancholy: 'dorian' },
  east_asian: { calm: 'hirajoshi', melancholy: 'in-sen', happy: 'major:pentatonic', festive: 'major:pentatonic', tense: 'pelog' },
  middle_eastern: { tense: 'persian', festive: 'double:harmonic:major', melancholy: 'harmonic:minor', calm: 'phrygian', happy: 'phrygian' },
  mediterranean: { happy: 'lydian', festive: 'flamenco', melancholy: 'harmonic:minor', tense: 'phrygian', calm: 'dorian' },
  latin_caribbean: { festive: 'mixolydian', happy: 'major', calm: 'dorian', melancholy: 'minor', tense: 'harmonic:minor' },
  african: { festive: 'mixolydian', happy: 'major:pentatonic', calm: 'dorian', melancholy: 'minor:pentatonic', tense: 'dorian' },
  celtic_folk: { festive: 'mixolydian', happy: 'major', calm: 'dorian', melancholy: 'dorian', tense: 'minor' },
  jazz_urban: { calm: 'dorian', happy: 'lydian', festive: 'mixolydian', melancholy: 'blues', tense: 'harmonic:minor' },
  electronic_club: { festive: 'minor:pentatonic', happy: 'dorian', calm: 'minor:pentatonic', tense: 'phrygian', melancholy: 'minor' },
  ambient_cinematic: { calm: 'lydian', happy: 'lydian', melancholy: 'dorian', tense: 'phrygian', festive: 'major' },
}

const REGION_KEYS: Record<CulturalRegion, readonly string[]> = {
  south_asian: ['D', 'C', 'G', 'A'],
  east_asian: ['D', 'E', 'A', 'G'],
  middle_eastern: ['E', 'D', 'A', 'G'],
  mediterranean: ['E', 'A', 'D', 'G'],
  latin_caribbean: ['C', 'G', 'F', 'D'],
  african: ['G', 'F', 'C', 'D'],
  celtic_folk: ['G', 'D', 'A', 'E'],
  jazz_urban: ['F', 'Bb', 'Eb', 'C'],
  electronic_club: ['A', 'F', 'G', 'C'],
  ambient_cinematic: ['D', 'C', 'F', 'A'],
  global: ['A', 'C', 'D', 'G', 'F', 'E'],
}

// Default 4-bar chord roots per bar, as scale degrees.
const DEFAULT_ROOTS: readonly number[] = [0, 5, 3, 4]

// Chord colour from the photo's light, as scale degrees above each root.
const VOICING: Record<Gist['light'], number[]> = {
  dawn: [0, 1, 4], // suspended, waiting to resolve
  day: [0, 2, 4], // plain triad
  golden: [0, 2, 4, 6], // warm seventh
  night: [0, 2, 4, 8], // added ninth, played lower
  artificial: [0, 4, 7], // hollow fifths
}

// Rhythm menus: [energy 1..5][straight, syncopated], 16 steps per bar (4/4).
const R = (s: string) => s.replace(/\s+/g, ' ').trim()
// Hold each note until the next one ("x ~ ~ 4 ~" becomes "x _ _ 4 _"), for still photos.
const hold = (s: string) => {
  let on = false
  return R(s)
    .split(' ')
    .map((t) => (t !== '~' ? ((on = true), t) : on ? '_' : t))
    .join(' ')
}

const RHYTHM: Record<'kick' | 'percussion' | 'bass' | 'chords', string[][]> = {
  kick: [
    ['x ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~', 'x ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ x ~ ~ ~ ~'],
    ['x ~ ~ ~ ~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~', 'x ~ ~ ~ ~ ~ ~ x ~ ~ x ~ ~ ~ ~ ~'],
    ['x ~ ~ ~ x ~ ~ ~ x ~ ~ ~ x ~ ~ ~', 'x ~ ~ x ~ ~ x ~ ~ ~ x ~ ~ ~ ~ ~'],
    ['x ~ ~ ~ x ~ ~ x x ~ ~ ~ x ~ ~ ~', 'x ~ ~ x ~ ~ x ~ x ~ ~ x ~ ~ x ~'],
    ['x ~ x ~ x ~ ~ x x ~ x ~ x ~ ~ x', 'x ~ ~ x x ~ x ~ ~ x x ~ x ~ x x'],
  ],
  percussion: [
    ['~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~ x ~ ~ ~', '~ ~ x ~ ~ ~ ~ ~ ~ ~ x ~ ~ ~ ~ ~'],
    ['~ ~ x ~ ~ ~ x ~ ~ ~ x ~ ~ ~ x ~', '~ x ~ ~ ~ x ~ x ~ ~ ~ x ~ ~ x ~'],
    ['x ~ x ~ x ~ x ~ x ~ x ~ x ~ x ~', '~ x x ~ ~ x ~ x ~ x x ~ ~ x ~ x'],
    ['x x ~ x x ~ x x x x ~ x x ~ x x', '~ x x x ~ x x ~ x ~ x x ~ x x x'],
    ['x x x x x x x x x x x x x x x x', 'x x x ~ x x x ~ x x ~ x x x ~ x'],
  ],
  bass: [
    ['x ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~', 'x ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ x ~'],
    ['x ~ ~ ~ ~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~', 'x ~ ~ ~ ~ ~ x ~ ~ ~ ~ ~ x ~ ~ ~'],
    ['x ~ ~ ~ x ~ ~ ~ x ~ ~ ~ x ~ ~ ~', 'x ~ ~ x ~ ~ x ~ ~ ~ x ~ ~ x ~ ~'],
    ['x ~ x ~ x ~ x ~ x ~ x ~ x ~ x ~', 'x ~ ~ x ~ x ~ ~ x ~ ~ x ~ x ~ x'],
    ['x x ~ x x ~ x x x x ~ x x ~ x x', 'x ~ x x ~ x x ~ x ~ x x ~ x ~ x'],
  ],
  chords: [
    ['x ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~', '~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~'],
    ['x ~ ~ ~ ~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~', '~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~ x ~ ~ ~'],
    ['x ~ ~ ~ x ~ ~ ~ x ~ ~ ~ x ~ ~ ~', '~ ~ x ~ ~ ~ x ~ ~ ~ x ~ ~ ~ x ~'],
    ['x ~ ~ x ~ ~ x ~ ~ ~ x ~ ~ x ~ ~', '~ x ~ x ~ x ~ x ~ x ~ x ~ x ~ x'],
    ['x ~ x x ~ x ~ x x ~ x x ~ x ~ x', '~ x x ~ x ~ x x ~ x x ~ x ~ x x'],
  ],
}

// Meter-adapted step counts: 3/4 and 6/8 use 12 steps per bar; 7/8 (Rupak tala 3+2+2) uses 14 steps.
const METER_RHYTHM: Record<'3/4' | '6/8' | '7/8', Record<'kick' | 'percussion' | 'bass' | 'chords', string[]>> = {
  '3/4': {
    kick: [
      'x ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~',
      'x ~ ~ ~ ~ ~ ~ ~ x ~ ~ ~',
      'x ~ ~ ~ x ~ ~ ~ x ~ ~ ~',
      'x ~ ~ ~ x ~ x ~ x ~ ~ ~',
      'x ~ x ~ x ~ x ~ x ~ x ~',
    ],
    percussion: [
      '~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~',
      '~ ~ x ~ x ~ ~ ~ x ~ ~ ~',
      'x ~ x ~ x ~ x ~ x ~ x ~',
      'x x ~ x x ~ x x ~ x x ~',
      'x x x x x ~ x x x x x ~',
    ],
    bass: [
      'x ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~',
      'x ~ ~ ~ ~ ~ ~ ~ x ~ ~ ~',
      'x ~ ~ ~ x ~ ~ ~ x ~ ~ ~',
      'x ~ x ~ x ~ ~ ~ x ~ x ~',
      'x ~ x ~ x ~ x ~ x ~ x ~',
    ],
    chords: [
      'x ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~',
      '~ ~ ~ ~ x ~ ~ ~ x ~ ~ ~',
      'x ~ ~ ~ x ~ ~ ~ x ~ ~ ~',
      'x ~ ~ x ~ ~ x ~ ~ x ~ ~',
      'x ~ x ~ x ~ x ~ x ~ x ~',
    ],
  },
  '6/8': {
    kick: [
      'x ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~',
      'x ~ ~ ~ ~ ~ x ~ ~ ~ ~ ~',
      'x ~ ~ ~ ~ x x ~ ~ ~ ~ ~',
      'x ~ ~ x ~ ~ x ~ ~ x ~ ~',
      'x ~ x ~ ~ x x ~ x ~ ~ x',
    ],
    percussion: [
      '~ ~ ~ x ~ ~ ~ ~ ~ x ~ ~',
      'x ~ ~ x ~ ~ x ~ ~ x ~ ~',
      'x ~ x x ~ x x ~ x x ~ x',
      'x x ~ x ~ x x x ~ x ~ x',
      'x x x x ~ x x x x x ~ x',
    ],
    bass: [
      'x ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~',
      'x ~ ~ ~ ~ ~ x ~ ~ ~ ~ ~',
      'x ~ ~ x ~ ~ x ~ ~ x ~ ~',
      'x ~ ~ x ~ x x ~ ~ x ~ x',
      'x ~ x x ~ x x ~ x x ~ x',
    ],
    chords: [
      'x ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~',
      'x ~ ~ ~ ~ ~ x ~ ~ ~ ~ ~',
      '~ ~ x ~ ~ x ~ ~ x ~ ~ x',
      'x ~ ~ x ~ ~ x ~ ~ x ~ ~',
      'x ~ x ~ x ~ x ~ x ~ x ~',
    ],
  },
  '7/8': {
    kick: [
      'x ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~',
      'x ~ ~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~',
      'x ~ ~ ~ ~ ~ x ~ ~ ~ x ~ ~ ~',
      'x ~ ~ x ~ ~ x ~ ~ ~ x ~ x ~',
      'x ~ x ~ ~ ~ x ~ x ~ x ~ x ~',
    ],
    percussion: [
      '~ ~ ~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~',
      'x ~ ~ ~ ~ ~ x ~ ~ ~ x ~ ~ ~',
      'x ~ ~ x ~ ~ x ~ x ~ x ~ x ~',
      'x ~ x x ~ x x ~ x ~ x ~ x x',
      'x x ~ x x ~ x x ~ x x x ~ x',
    ],
    bass: [
      'x ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~',
      'x ~ ~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~',
      'x ~ ~ ~ ~ ~ x ~ ~ ~ x ~ ~ ~',
      'x ~ ~ x ~ ~ x ~ x ~ x ~ ~ ~',
      'x ~ x ~ x ~ x ~ x ~ x ~ x ~',
    ],
    chords: [
      'x ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~',
      'x ~ ~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~',
      'x ~ ~ ~ ~ ~ x ~ ~ ~ x ~ ~ ~',
      'x ~ ~ x ~ ~ x ~ ~ ~ x ~ ~ ~',
      'x ~ x ~ ~ ~ x ~ x ~ x ~ x ~',
    ],
  },
}

// Melody shape from the photo's gesture: scale degrees traced across one bar.
const CONTOUR: Record<Gist['gesture'], number[]> = {
  rising: [0, 1, 2, 3, 4, 5, 6, 7],
  falling: [7, 6, 5, 4, 3, 2, 1, 0],
  level: [2, 2, 3, 2, 2, 1, 2, 2],
  round: [0, 2, 4, 6, 7, 6, 4, 2],
  scattered: [0, 5, 2, 7, 1, 6, 3, 4],
}

// Open photos leap, close-ups move in small steps.
const SPREAD: Record<Gist['space'], number> = { open: 1.5, room: 1, close: 0.6 }
// Open photos echo, close-ups stay dry.
const ROOM: Record<Gist['space'], number> = { open: 0.55, room: 0.3, close: 0.1 }
const SPACE_ROOM: Record<SpaceDepth, number> = { intimate: 0.1, room: 0.3, wide: 0.55, cathedral: 0.75 }

// Melody rhythms: [energy 1..5][ordered, balanced, chaotic], 16 steps per bar.
const MELODY_RHYTHM = [
  ['x ~ ~ ~ ~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~', 'x ~ ~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~ ~ ~', '~ ~ x ~ ~ ~ ~ ~ ~ x ~ ~ ~ ~ ~ ~'],
  ['x ~ ~ ~ x ~ ~ ~ x ~ ~ ~ x ~ ~ ~', 'x ~ ~ ~ x ~ ~ x ~ ~ ~ ~ x ~ ~ ~', 'x ~ ~ x ~ ~ ~ ~ ~ x ~ x ~ ~ ~ ~'],
  ['x ~ x ~ x ~ x ~ x ~ x ~ x ~ x ~', 'x ~ x ~ ~ x ~ x x ~ x ~ ~ x ~ ~', 'x ~ ~ x ~ x ~ ~ x x ~ ~ ~ x ~ x'],
  ['x x ~ x x x ~ x x x ~ x x x ~ x', 'x ~ x x ~ x ~ x x ~ x x ~ x x ~', 'x x ~ x ~ x x ~ ~ x x ~ x ~ x x'],
  ['x x x x x x x x x x x x x x x x', 'x x ~ x x x ~ x x x ~ x x ~ x x', 'x ~ x x x ~ x x ~ x x x ~ x x x'],
]
const ORDER: Gist['order'][] = ['ordered', 'balanced', 'chaotic']

const OCTAVE: Record<Role, number> = { kick: 0, percussion: 0, bass: 2, chords: 3, melody: 4, texture: 3 }

const AMBIENT_SOUND: Partial<Record<AmbientCue, string>> = {
  rain: 'gm_fx_rain',
  surf: 'gm_seashore',
  birds: 'gm_bird_tweet',
}

// Spatial canvas coupling: x -> stereo pan (0.15..0.85), y -> brightness/reverb depth (-1..1).
const CANVAS_HALF_W = 460
const CANVAS_HALF_H = 520

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v))
}

export function panFromPos(pos?: { x: number; y: number }): number | null {
  if (!pos || !Number.isFinite(pos.x)) return null
  const norm = clamp((pos.x + CANVAS_HALF_W) / (2 * CANVAS_HALF_W), 0, 1)
  return Math.round((0.15 + norm * 0.7) * 20) / 20 // 0.05 steps so micro-drags don't spam re-eval
}

function depthFromPos(pos?: { x: number; y: number }): number {
  if (!pos || !Number.isFinite(pos.y)) return 0
  // Higher on the fridge (negative y) -> brighter/airier (+1); lower (positive y) -> warmer/drier (-1).
  return clamp(-pos.y / CANVAS_HALF_H, -1, 1)
}

function rhythmFor(role: 'kick' | 'percussion' | 'bass' | 'chords', e: number, synco: number, meter: MeterFeel): string {
  if (meter === '3/4' || meter === '6/8' || meter === '7/8') {
    return METER_RHYTHM[meter][role][e]
  }
  return RHYTHM[role][e][synco]
}

// The melody traces the gesture's whole shape across the bar, adapted to the active meter.
function melodySteps(r: Reading, e: number, meter: MeterFeel) {
  const full = R(MELODY_RHYTHM[e][ORDER.indexOf(r.gist.order)]).split(' ')
  const len = meter === '3/4' || meter === '6/8' ? 12 : meter === '7/8' ? 14 : 16
  const slots = full.slice(0, len)
  if (!slots.includes('x')) slots[0] = 'x'
  const count = slots.filter((s) => s === 'x').length
  const contour = CONTOUR[r.gist.gesture].map((n) => Math.round(n * SPREAD[r.gist.space]))
  let k = 0
  const steps = slots.map((s) => (s === 'x' ? contour[count > 1 ? Math.round((k++ * 7) / (count - 1)) : 0] : s))
  return steps.join(' ')
}

function chordsFor(r: Reading, roots: readonly number[]) {
  const voicing = new Set(VOICING[r.gist.light])
  if ((r.pixels.clash ?? 0) > 0.6) voicing.add(1) // clashing colours add a rub
  if (r.brief?.emotion_primary === 'nostalgic' || r.brief?.emotion_primary === 'romantic') voicing.add(6)
  const notes = [...voicing].sort((a, b) => a - b)
  return `<${roots.map((root) => `[${notes.map((n) => n + root).join(',')}]`).join(' ')}>`
}

export function instrumentFor(r: Reading): Sound {
  return pickInstrument(r)
}

export function pickProgression(mood: Mood, region?: CulturalRegion, emotion?: Emotion): readonly number[] {
  if (region === 'south_asian') {
    return mood === 'festive' || emotion === 'euphoric' || emotion === 'joyful' ? [0, 0, 3, 4] : [0, 4, 0, 3]
  }
  if (region === 'east_asian') return [0, 3, 4, 0]
  if (region === 'middle_eastern' || mood === 'tense' || emotion === 'tense') return [0, 1, 0, 6]
  if (region === 'jazz_urban') return [1, 4, 0, 5]
  if (region === 'latin_caribbean' || region === 'african') return [0, 3, 4, 3]
  if (emotion === 'romantic') return [0, 2, 5, 4]
  if (mood === 'festive' || mood === 'happy' || emotion === 'euphoric' || emotion === 'joyful') return [0, 3, 4, 3]
  if (mood === 'calm' || emotion === 'peaceful' || emotion === 'reverent') return [0, 3, 0, 4]
  return DEFAULT_ROOTS
}

export function partFor(r: Reading, scale: string, opts: PartOptions = {}): string {
  const { name: inst, hits = [0] } = instrumentFor(r)
  const g = r.gist
  const key = opts.key ?? DEFAULT_KEY
  const roots = opts.roots ?? DEFAULT_ROOTS
  const rootsStr = `<${roots.join(' ')}>`
  const meter: MeterFeel = opts.meter ?? r.brief?.meter_feel ?? '4/4_straight'
  const fillEvery = opts.fillEvery ?? 4
  const hit = hits[Math.abs(Math.floor(r.pixels.hue || 0)) % hits.length] ?? hits[0] ?? 0
  const e = clamp(r.energy - 1, 0, 4)
  // Ordered photos play straight, chaotic ones syncopated.
  const synco = g.order === 'ordered' ? 0 : g.order === 'chaotic' ? 1 : r.pixels.busyness > 0.45 ? 1 : 0
  const b = r.pixels.brightness
  const depth = depthFromPos(opts.pos)
  const rawLpf = 500 + b * 4500 + depth * 900
  const lpf = Math.round(clamp(rawLpf, 350, 6200) / 50) * 50
  // Bright, light photos play higher; dark, heavy, night photos lower.
  const lift = (b > 0.7 ? 1 : b < 0.25 ? -1 : 0) + (g.weight === 'light' ? 1 : g.weight === 'heavy' ? -1 : 0) + (g.light === 'night' ? -1 : 0)
  const shift = Math.max(-1, Math.min(1, lift))
  const at = (role: Role) => `${key}${OCTAVE[role] + shift}:${scale}`
  const still = g.motion === 'still'
  const notes = (s: string) => (still ? hold(s) : R(s))

  const baseRoom = r.brief?.space_depth ? SPACE_ROOM[r.brief.space_depth] : ROOM[g.space]
  const room = Math.round(clamp(baseRoom + depth * 0.15, 0.05, 0.85) * 100) / 100
  const pan = panFromPos(opts.pos)
  const panChain = pan !== null ? `.pan(${pan})` : ''
  const swing = meter === '4/4_swung' ? '.swingBy(0.18, 4)' : ''
  const isWide = r.brief?.space_depth === 'wide' || r.brief?.space_depth === 'cathedral' || g.space === 'open'
  const delayChain = isWide ? '.delay(0.25).delaytime(0.375).delayfeedback(0.3)' : ''

  // Rough surfaces sound gritty; soft-edged photos swell in.
  const grit = g.surface === 'rough' ? '.crush(8)' : ''
  const swell = (r.pixels.sharpness ?? 0.5) < 0.3 ? '.attack(0.06)' : ''
  // Many subjects play in harmony; a few, every other bar.
  const voices = g.focus === 'many' ? '.add("[0,2]")' : g.focus === 'few' ? '.add("<0 [0,2]>")' : ''

  switch (r.role) {
    case 'kick': {
      const fill = e >= 3 ? `.every(${fillEvery}, x => x.ply(2))` : ''
      return `s("${inst}").n(${hit}).struct("${R(rhythmFor('kick', e, synco, meter))}")${fill}${grit}${panChain}.gain(1)`
    }
    case 'percussion': {
      const vel = meter === '3/4' || meter === '6/8' ? '[1 .6 .75]*4' : meter === '7/8' ? '[1 .6 .8 .6 .85 .6 .75]*2' : '[1 .6 .8 .6]*4'
      const fill = e >= 2 ? `.every(${fillEvery}, x => x.fast(2))` : ''
      const ghost = e >= 3 || g.order === 'chaotic' ? '.sometimesBy(0.2, x => x.gain(0.35))' : ''
      return `s("${inst}").n(${hit}).struct("${R(rhythmFor('percussion', e, synco, meter))}").velocity("${vel}")${swing}${fill}${grit}.room(${Math.round((room / 2) * 100) / 100})${panChain}.gain(0.7)${ghost}`
    }
    case 'bass':
      return `n("${rootsStr}").struct("${notes(rhythmFor('bass', e, synco, meter))}").scale("${at('bass')}").s("${inst}").lpf(${Math.min(lpf, 1800)})${swing}${grit}${panChain}.gain(0.9)`
    case 'chords': {
      const lo = Math.max(300, Math.round((lpf * 0.55) / 50) * 50)
      const hi = Math.min(6000, Math.round((lpf * 1.15) / 50) * 50)
      const filter = isWide || still ? `.lpf(sine.range(${lo}, ${hi}).slow(8))` : `.lpf(${lpf})`
      return `n("${chordsFor(r, roots)}").struct("${notes(rhythmFor('chords', e, synco, meter))}").scale("${at('chords')}").s("${inst}").velocity("[.95 .75 .85 .7]")${filter}.decay(0.3).sustain(0.4)${swing}${swell}${grit}.room(${room})${delayChain}${panChain}.gain(0.5)`
    }
    case 'melody': {
      // .add sits on the pattern, after n() closes. A harmony inside the quotes is not valid Strudel.
      const clip = still ? '' : '.clip(0.6)'
      const phrase = e >= 1 ? (g.gesture === 'falling' ? `.every(${fillEvery}, x => x.rev())` : `.every(${fillEvery}, x => x.add(2))`) : ''
      return `n("${notes(melodySteps(r, e, meter))}")${voices}${clip}.scale("${at('melody')}").s("${inst}").velocity("[1 .78 .9 .72]*2").lpf(${lpf})${swing}${phrase}${swell}${grit}.room(${room})${delayChain}${panChain}.gain(${g.focus === 'one' ? 0.75 : 0.6})`
    }
    case 'texture': {
      const lo = Math.max(250, Math.round((lpf * 0.45) / 50) * 50)
      const hi = Math.min(5500, Math.round((lpf * 1.1) / 50) * 50)
      return `n("${chordsFor(r, roots)}").struct("${e >= 3 || !still ? 'x ~ x ~' : 'x'}").scale("${at('texture')}").s("${inst}").attack(0.6).release(2).lpf(sine.range(${lo}, ${hi}).slow(8))${grit}.room(${Math.max(room, 0.35)})${delayChain}${panChain}.gain(0.4)`
    }
  }
}

const COLOUR_VOTE = 0.6

function topVote<T extends string>(votes: Partial<Record<T, number>>): T | undefined {
  const entries = Object.entries(votes) as [T, number][]
  if (!entries.length) return undefined
  entries.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  return entries[0][0]
}

export function mixFor(cards: PlayingCard[]) {
  if (cards.length === 0) return { code: '', bpm: 0, scale: '', mood: undefined, meter: undefined, region: undefined }

  const avg = cards.reduce((s, c) => s + c.reading.energy, 0) / cards.length
  const bpm = Math.round(80 + ((avg - 1) / 4) * 48)

  const moodVotes: Partial<Record<Mood, number>> = {}
  const regionVotes: Partial<Record<CulturalRegion, number>> = {}
  const scaleVotes: Partial<Record<string, number>> = {}
  const meterVotes: Partial<Record<MeterFeel, number>> = {}
  const emotionVotes: Partial<Record<Emotion, number>> = {}
  const ambientVotes: Partial<Record<AmbientCue, number>> = {}

  // The model's mood, colours' mood, and Musical Brief all vote deterministically.
  for (const c of cards) {
    const r = c.reading
    moodVotes[r.mood] = (moodVotes[r.mood] ?? 0) + (r.moodProb || 0.5)
    moodVotes[r.colourMood] = (moodVotes[r.colourMood] ?? 0) + COLOUR_VOTE

    const region = r.brief?.cultural_region ?? r.exif?.coarse_region
    if (region && region !== 'global') {
      regionVotes[region] = (regionVotes[region] ?? 0) + (r.brief ? 1.5 : 0.75)
    }
    if (r.brief) {
      const normalizedScale = r.brief.suggested_scale === 'double:harmonic' ? 'double:harmonic:major' : r.brief.suggested_scale
      if (ALLOWED_SCALES.has(normalizedScale)) {
        scaleVotes[normalizedScale] = (scaleVotes[normalizedScale] ?? 0) + 1
      }
      meterVotes[r.brief.meter_feel] = (meterVotes[r.brief.meter_feel] ?? 0) + 1
      emotionVotes[r.brief.emotion_primary] = (emotionVotes[r.brief.emotion_primary] ?? 0) + 1
      if (r.brief.ambient_cue && AMBIENT_SOUND[r.brief.ambient_cue]) {
        ambientVotes[r.brief.ambient_cue] = (ambientVotes[r.brief.ambient_cue] ?? 0) + 1
      }
    }
  }

  const mood = (topVote(moodVotes) ?? 'calm') as Mood
  const region = topVote(regionVotes)
  const emotion = topVote(emotionVotes)
  const meter: MeterFeel = topVote(meterVotes) ?? '4/4_straight'
  const scale = topVote(scaleVotes) ?? (region && REGION_SCALE[region]?.[mood]) ?? SCALE[mood]

  const keyPool = region ? REGION_KEYS[region] : REGION_KEYS.global
  const hueSum = cards.reduce((s, c) => s + Math.abs(Math.floor(c.reading.pixels.hue || 0)), 0)
  const key = region || cards.some((c) => c.reading.brief) ? (keyPool[hueSum % keyPool.length] ?? DEFAULT_KEY) : DEFAULT_KEY
  const roots = pickProgression(mood, region, emotion)

  // Cards with the same role take turns, 2 bars each.
  const byRole = new Map<Role, PlayingCard[]>()
  for (const c of cards) byRole.set(c.reading.role, [...(byRole.get(c.reading.role) ?? []), c])

  const parts = cards.map((c) => {
    const group = byRole.get(c.reading.role)!
    let code = partFor(c.reading, scale, { key, roots, meter, pos: c.pos, fillEvery: group.length > 1 ? 2 : 4 })
    if (group.length > 1) {
      const i = group.indexOf(c)
      const slots = group.flatMap((_, j) => (j === i ? ['1', '1'] : ['0', '0']))
      code += `.mask("<${slots.join(' ')}>")`
    }
    // Single quotes: in Strudel code, double-quoted strings become patterns.
    return `  ${code}.onTrigger(hit('${c.id}'), false)`
  })

  // Optional subtle location/weather ambient texture bed when a Musical Brief requests one.
  const ambient = topVote(ambientVotes)
  const ambientSound = ambient ? AMBIENT_SOUND[ambient] : undefined
  if (ambientSound) {
    parts.push(`  n("0").scale("${key}3:${scale}").s("${ambientSound}").slow(4).room(0.7).gain(0.12)`)
  }

  const beatsPerBar = meter === '6/8' ? 2 : meter === '3/4' ? 3 : meter === '7/8' ? 3.5 : 4
  const cpm = Math.round((bpm / beatsPerBar) * 100) / 100
  const code = `stack(\n${parts.join(',\n')}\n).cpm(${cpm})`
  return { code, bpm, scale: `${key} ${scale.replace(/:/g, ' ')}`, mood, meter, region }
}
