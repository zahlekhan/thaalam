// Verified Strudel instrument catalog tagged by role, cultural region, texture, weight, and energy range.
// Every sound name is a General MIDI soundfont in @strudel/soundfonts, a dirt-samples drum kit,
// or a built-in Strudel waveform.

import type { CulturalRegion, Reading, Role, Texture } from './reading'

export type Sound = { name: string; label: string; hits?: readonly number[] }
export type Trio = readonly [Sound, Sound, Sound]
export type Slot = Sound | Trio

export type CatalogEntry = Sound & {
  roles: readonly Role[]
  regions: readonly CulturalRegion[]
  energy: readonly [number, number] // inclusive 1..5
  textures?: readonly Texture[]
  weight?: 'heavy' | 'medium' | 'light'
}

const tone = (heavy: Sound, medium: Sound, light: Sound): Trio => [heavy, medium, light]

// Default texture x role fallback table (used when no regional brief or EXIF region is present).
export const DEFAULT_INSTRUMENT: Record<Role, Record<Texture, Slot>> = {
  kick: {
    wooden: { name: 'jazz', label: 'Kit kick', hits: [0] },
    organic: { name: '808bd', label: 'Round kick', hits: [0, 1] },
    metallic: { name: 'bd', label: 'Punchy kick', hits: [0, 1] },
    electronic: { name: 'clubkick', label: 'Club kick', hits: [0, 1] },
    airy: { name: 'kicklinn', label: 'Retro kick', hits: [0] },
  },
  percussion: {
    wooden: { name: 'east', label: 'Wood block', hits: [0] },
    organic: { name: 'tabla', label: 'Tabla', hits: [0, 1, 2, 3, 4] },
    metallic: { name: 'linnhats', label: 'Hi-hats', hits: [0, 1] },
    electronic: { name: '808', label: 'Drum machine', hits: [1, 4] },
    airy: { name: 'gretsch', label: 'Brushes', hits: [2, 3] },
  },
  bass: {
    wooden: tone(
      { name: 'gm_contrabass', label: 'Contrabass' },
      { name: 'gm_acoustic_bass', label: 'Upright bass' },
      { name: 'gm_electric_bass_finger', label: 'Finger bass' },
    ),
    organic: tone(
      { name: 'gm_cello', label: 'Cello' },
      { name: 'gm_fretless_bass', label: 'Fretless bass' },
      { name: 'gm_pizzicato_strings', label: 'Pizzicato' },
    ),
    metallic: tone(
      { name: 'gm_slap_bass_1', label: 'Slap bass' },
      { name: 'gm_electric_bass_pick', label: 'Picked bass' },
      { name: 'gm_slap_bass_2', label: 'Pop bass' },
    ),
    electronic: tone(
      { name: 'gm_synth_bass_1', label: 'Deep synth bass' },
      { name: 'sawtooth', label: 'Synth bass' },
      { name: 'square', label: 'Square bass' },
    ),
    airy: tone(
      { name: 'sine', label: 'Round bass' },
      { name: 'triangle', label: 'Soft synth bass' },
      { name: 'gm_synth_bass_2', label: 'Analog bass' },
    ),
  },
  chords: {
    wooden: tone(
      { name: 'gm_acoustic_guitar_steel', label: 'Steel guitar' },
      { name: 'gm_acoustic_guitar_nylon', label: 'Nylon guitar' },
      { name: 'gm_guitar_harmonics', label: 'Harmonics' },
    ),
    organic: tone(
      { name: 'gm_epiano2', label: 'Hard keys' },
      { name: 'gm_epiano1', label: 'Soft keys' },
      { name: 'gm_orchestral_harp', label: 'Harp' },
    ),
    metallic: tone(
      { name: 'gm_electric_guitar_jazz', label: 'Jazz guitar' },
      { name: 'gm_steel_drums', label: 'Steel drums' },
      { name: 'gm_clavinet', label: 'Clavinet' },
    ),
    electronic: tone(
      { name: 'gm_synth_brass_1', label: 'Synth brass' },
      { name: 'square', label: 'Synth stabs' },
      { name: 'gm_percussive_organ', label: 'Perc organ' },
    ),
    airy: tone(
      { name: 'gm_accordion', label: 'Accordion' },
      { name: 'gm_reed_organ', label: 'Reed organ' },
      { name: 'gm_drawbar_organ', label: 'Drawbar organ' },
    ),
  },
  melody: {
    wooden: tone(
      { name: 'gm_banjo', label: 'Banjo' },
      { name: 'gm_marimba', label: 'Marimba' },
      { name: 'gm_dulcimer', label: 'Dulcimer' },
    ),
    organic: tone(
      { name: 'gm_clarinet', label: 'Clarinet' },
      { name: 'gm_kalimba', label: 'Kalimba' },
      { name: 'gm_ocarina', label: 'Ocarina' },
    ),
    metallic: tone(
      { name: 'gm_electric_guitar_muted', label: 'Muted guitar' },
      { name: 'gm_celesta', label: 'Celesta' },
      { name: 'gm_music_box', label: 'Music box' },
    ),
    electronic: tone(
      { name: 'gm_lead_2_sawtooth', label: 'Saw lead' },
      { name: 'triangle', label: 'Synth beeps' },
      { name: 'gm_lead_4_chiff', label: 'Soft lead' },
    ),
    airy: tone(
      { name: 'gm_shakuhachi', label: 'Shakuhachi' },
      { name: 'gm_flute', label: 'Flute' },
      { name: 'gm_blown_bottle', label: 'Blown bottle' },
    ),
  },
  texture: {
    wooden: tone(
      { name: 'gm_string_ensemble_1', label: 'Strings' },
      { name: 'gm_pad_bowed', label: 'Bowed pad' },
      { name: 'gm_string_ensemble_2', label: 'Soft strings' },
    ),
    organic: tone(
      { name: 'gm_synth_strings_1', label: 'Synth strings' },
      { name: 'gm_pad_warm', label: 'Warm pad' },
      { name: 'gm_pad_new_age', label: 'New age pad' },
    ),
    metallic: tone(
      { name: 'gm_fx_crystal', label: 'Crystal' },
      { name: 'gm_pad_metallic', label: 'Metal pad' },
      { name: 'gm_pad_sweep', label: 'Sweep pad' },
    ),
    electronic: tone(
      { name: 'gm_synth_strings_2', label: 'Digital strings' },
      { name: 'gm_pad_poly', label: 'Synth pad' },
      { name: 'gm_fx_atmosphere', label: 'Atmosphere' },
    ),
    airy: tone(
      { name: 'gm_pad_choir', label: 'Choir pad' },
      { name: 'gm_pad_halo', label: 'Halo pad' },
      { name: 'gm_voice_oohs', label: 'Soft voices' },
    ),
  },
}

// Region + energy-tagged catalog. High-energy cultural events (e.g. Holi = south_asian, energy 4-5)
// get driving festival instruments (shehnai, tabla, dhol/taiko, harmonium) rather than meditative sitar.
export const INSTRUMENT_CATALOG: readonly CatalogEntry[] = [
  // --- South Asian ---
  { name: 'gm_shanai', label: 'Shehnai', roles: ['melody'], regions: ['south_asian'], energy: [3, 5], textures: ['wooden', 'organic', 'airy', 'metallic'], weight: 'medium' },
  { name: 'gm_fiddle', label: 'Carnatic violin', roles: ['melody'], regions: ['south_asian'], energy: [3, 5], textures: ['wooden', 'organic'], weight: 'light' },
  { name: 'gm_flute', label: 'Bansuri', roles: ['melody'], regions: ['south_asian'], energy: [1, 3], textures: ['airy', 'organic', 'wooden'], weight: 'light' },
  { name: 'gm_dulcimer', label: 'Santoor', roles: ['melody', 'chords'], regions: ['south_asian', 'middle_eastern'], energy: [2, 4], textures: ['wooden', 'metallic', 'organic'], weight: 'medium' },
  { name: 'gm_sitar', label: 'Sitar', roles: ['melody'], regions: ['south_asian'], energy: [1, 2], textures: ['wooden', 'metallic'], weight: 'heavy' },
  { name: 'tabla', label: 'Tabla', hits: [0, 1, 2, 3, 4], roles: ['percussion'], regions: ['south_asian', 'middle_eastern'], energy: [1, 3], textures: ['organic', 'wooden', 'airy', 'metallic'] },
  { name: 'tabla', label: 'Dhol & Tabla', hits: [2, 3, 4], roles: ['percussion'], regions: ['south_asian'], energy: [3, 5], textures: ['wooden', 'organic', 'airy', 'metallic'] },
  { name: 'east', label: 'Wood block', hits: [0], roles: ['percussion'], regions: ['east_asian'], energy: [1, 5], textures: ['wooden', 'organic', 'airy'] },
  { name: 'gm_taiko_drum', label: 'Dhol bass', roles: ['kick'], regions: ['south_asian'], energy: [3, 5], textures: ['wooden', 'organic', 'airy', 'metallic'] },
  { name: 'gm_reed_organ', label: 'Harmonium', roles: ['chords', 'texture'], regions: ['south_asian'], energy: [1, 5], textures: ['wooden', 'organic', 'airy'], weight: 'medium' },
  { name: 'gm_cello', label: 'Tanpura cello', roles: ['bass'], regions: ['south_asian'], energy: [1, 3], textures: ['wooden', 'organic', 'airy'], weight: 'heavy' },
  { name: 'gm_electric_bass_finger', label: 'Festival bass', roles: ['bass'], regions: ['south_asian'], energy: [3, 5], textures: ['organic', 'electronic', 'metallic'], weight: 'medium' },
  { name: 'gm_pad_warm', label: 'Tanpura drone', roles: ['texture'], regions: ['south_asian'], energy: [1, 4], textures: ['organic', 'airy', 'wooden'] },
  { name: 'gm_string_ensemble_1', label: 'Filmi strings', roles: ['texture'], regions: ['south_asian'], energy: [3, 5], textures: ['wooden', 'organic', 'airy'] },

  // --- East Asian ---
  { name: 'gm_koto', label: 'Koto', roles: ['melody', 'chords'], regions: ['east_asian'], energy: [1, 4], textures: ['wooden', 'organic', 'airy'], weight: 'medium' },
  { name: 'gm_shamisen', label: 'Shamisen', roles: ['melody', 'chords'], regions: ['east_asian'], energy: [3, 5], textures: ['wooden', 'metallic'], weight: 'heavy' },
  { name: 'gm_shakuhachi', label: 'Shakuhachi', roles: ['melody'], regions: ['east_asian'], energy: [1, 3], textures: ['airy', 'organic'], weight: 'light' },
  { name: 'gm_taiko_drum', label: 'Taiko', roles: ['kick', 'percussion'], regions: ['east_asian'], energy: [2, 5], textures: ['wooden', 'organic', 'metallic'] },
  { name: 'gm_woodblock', label: 'Hyoshigi', roles: ['percussion'], regions: ['east_asian'], energy: [2, 5], textures: ['wooden', 'airy'] },
  { name: 'gm_glockenspiel', label: 'Chime bells', roles: ['melody'], regions: ['east_asian'], energy: [1, 3], textures: ['metallic', 'airy'], weight: 'light' },
  { name: 'gm_pizzicato_strings', label: 'Plucked bass', roles: ['bass'], regions: ['east_asian'], energy: [1, 4], textures: ['wooden', 'organic'] },
  { name: 'gm_pad_halo', label: 'Mist pad', roles: ['texture'], regions: ['east_asian'], energy: [1, 4], textures: ['airy', 'organic', 'electronic'] },

  // --- Latin & Caribbean ---
  { name: 'gm_steel_drums', label: 'Steel drums', roles: ['melody', 'chords'], regions: ['latin_caribbean'], energy: [3, 5], textures: ['metallic', 'airy', 'organic'], weight: 'medium' },
  { name: 'gm_agogo', label: 'Agogo bells', roles: ['percussion'], regions: ['latin_caribbean', 'african'], energy: [3, 5], textures: ['metallic', 'wooden', 'organic'] },
  { name: 'gm_marimba', label: 'Marimba', roles: ['melody', 'chords'], regions: ['latin_caribbean', 'african'], energy: [2, 5], textures: ['wooden', 'organic'], weight: 'medium' },
  { name: 'gm_acoustic_guitar_nylon', label: 'Nylon guitar', roles: ['chords', 'melody'], regions: ['latin_caribbean', 'mediterranean'], energy: [1, 4], textures: ['wooden', 'organic'], weight: 'light' },
  { name: 'gm_trumpet', label: 'Salsa trumpet', roles: ['melody'], regions: ['latin_caribbean'], energy: [4, 5], textures: ['metallic', 'electronic', 'organic'], weight: 'heavy' },
  { name: 'gm_brass_section', label: 'Brass section', roles: ['chords'], regions: ['latin_caribbean'], energy: [4, 5], textures: ['metallic', 'wooden'], weight: 'heavy' },
  { name: 'gm_bandoneon', label: 'Bandoneon', roles: ['chords', 'melody'], regions: ['latin_caribbean'], energy: [1, 3], textures: ['wooden', 'airy'], weight: 'heavy' },
  { name: 'gm_acoustic_bass', label: 'Tumbao bass', roles: ['bass'], regions: ['latin_caribbean', 'jazz_urban'], energy: [1, 5], textures: ['wooden', 'organic'] },

  // --- African ---
  { name: 'gm_kalimba', label: 'Kalimba', roles: ['melody'], regions: ['african'], energy: [1, 4], textures: ['wooden', 'organic', 'airy'], weight: 'light' },
  { name: 'gm_slap_bass_1', label: 'Afrobeat bass', roles: ['bass'], regions: ['african'], energy: [3, 5], textures: ['metallic', 'organic', 'electronic'] },
  { name: 'gm_electric_guitar_muted', label: 'Highlife guitar', roles: ['chords', 'melody'], regions: ['african'], energy: [3, 5], textures: ['metallic', 'wooden'] },
  { name: 'gm_tenor_sax', label: 'Afrobeat sax', roles: ['melody'], regions: ['african', 'jazz_urban'], energy: [3, 5], textures: ['metallic', 'organic'], weight: 'heavy' },

  // --- Middle Eastern & Mediterranean ---
  { name: 'gm_clarinet', label: 'Clarinet', roles: ['melody'], regions: ['middle_eastern', 'mediterranean'], energy: [2, 4], textures: ['wooden', 'organic', 'airy'], weight: 'medium' },
  { name: 'gm_oboe', label: 'Zurna oboe', roles: ['melody'], regions: ['middle_eastern'], energy: [3, 5], textures: ['wooden', 'organic'], weight: 'heavy' },
  { name: 'gm_violin', label: 'Violin', roles: ['melody', 'texture'], regions: ['middle_eastern', 'mediterranean'], energy: [2, 5], textures: ['wooden', 'organic'], weight: 'medium' },
  { name: 'gm_accordion', label: 'Accordion', roles: ['chords', 'melody'], regions: ['mediterranean', 'celtic_folk'], energy: [2, 5], textures: ['wooden', 'airy', 'organic'], weight: 'medium' },
  { name: 'gm_fretless_bass', label: 'Fretless bass', roles: ['bass'], regions: ['middle_eastern', 'mediterranean'], energy: [1, 4], textures: ['organic', 'wooden'] },

  // --- Celtic & Folk ---
  { name: 'gm_fiddle', label: 'Fiddle', roles: ['melody'], regions: ['celtic_folk'], energy: [2, 5], textures: ['wooden', 'organic'], weight: 'medium' },
  { name: 'gm_banjo', label: 'Banjo', roles: ['melody', 'chords'], regions: ['celtic_folk'], energy: [3, 5], textures: ['wooden', 'metallic'], weight: 'heavy' },
  { name: 'gm_bagpipe', label: 'Bagpipe', roles: ['melody', 'texture'], regions: ['celtic_folk'], energy: [4, 5], textures: ['airy', 'wooden'], weight: 'heavy' },
  { name: 'gm_orchestral_harp', label: 'Celtic harp', roles: ['chords', 'melody'], regions: ['celtic_folk', 'ambient_cinematic'], energy: [1, 3], textures: ['airy', 'organic', 'wooden'], weight: 'light' },
  { name: 'gm_acoustic_guitar_steel', label: 'Folk guitar', roles: ['chords'], regions: ['celtic_folk'], energy: [2, 5], textures: ['wooden', 'metallic'] },

  // --- Jazz & Urban ---
  { name: 'gm_epiano1', label: 'Rhodes keys', roles: ['chords'], regions: ['jazz_urban'], energy: [1, 3], textures: ['organic', 'airy', 'electronic'], weight: 'light' },
  { name: 'gm_epiano2', label: 'Electric keys', roles: ['chords'], regions: ['jazz_urban'], energy: [3, 5], textures: ['metallic', 'electronic'], weight: 'heavy' },
  { name: 'gm_electric_guitar_jazz', label: 'Jazz guitar', roles: ['chords', 'melody'], regions: ['jazz_urban'], energy: [2, 4], textures: ['wooden', 'metallic'] },
  { name: 'gm_muted_trumpet', label: 'Muted trumpet', roles: ['melody'], regions: ['jazz_urban'], energy: [1, 3], textures: ['metallic', 'airy'], weight: 'light' },
  { name: 'gm_alto_sax', label: 'Alto sax', roles: ['melody'], regions: ['jazz_urban'], energy: [2, 4], textures: ['metallic', 'organic'], weight: 'medium' },
  { name: 'gm_contrabass', label: 'Walking bass', roles: ['bass'], regions: ['jazz_urban'], energy: [1, 4], textures: ['wooden', 'organic'], weight: 'heavy' },
  { name: 'gretsch', label: 'Jazz brushes', hits: [2, 3], roles: ['percussion'], regions: ['jazz_urban'], energy: [1, 3], textures: ['airy', 'wooden', 'organic'] },
  { name: 'jazz', label: 'Jazz kick', hits: [0], roles: ['kick'], regions: ['jazz_urban'], energy: [1, 4], textures: ['wooden', 'organic'] },

  // --- Electronic & Club ---
  { name: 'clubkick', label: 'Club kick', hits: [0, 1], roles: ['kick'], regions: ['electronic_club'], energy: [3, 5], textures: ['electronic', 'metallic'] },
  { name: '808', label: '808 hats', hits: [1, 4], roles: ['percussion'], regions: ['electronic_club'], energy: [2, 5], textures: ['electronic', 'metallic'] },
  { name: 'gm_synth_bass_1', label: 'Acid bass', roles: ['bass'], regions: ['electronic_club'], energy: [2, 5], textures: ['electronic', 'metallic'] },
  { name: 'gm_synth_brass_1', label: 'Synth stabs', roles: ['chords'], regions: ['electronic_club'], energy: [3, 5], textures: ['electronic', 'metallic'] },
  { name: 'gm_lead_2_sawtooth', label: 'Saw lead', roles: ['melody'], regions: ['electronic_club'], energy: [4, 5], textures: ['electronic', 'metallic'], weight: 'heavy' },
  { name: 'gm_lead_4_chiff', label: 'Airy lead', roles: ['melody'], regions: ['electronic_club'], energy: [1, 3], textures: ['electronic', 'airy'], weight: 'light' },
  { name: 'gm_pad_poly', label: 'Poly pad', roles: ['texture'], regions: ['electronic_club'], energy: [1, 5], textures: ['electronic', 'airy'] },

  // --- Ambient & Cinematic ---
  { name: 'gm_celesta', label: 'Celesta', roles: ['melody'], regions: ['ambient_cinematic'], energy: [1, 3], textures: ['metallic', 'airy'], weight: 'light' },
  { name: 'gm_pad_choir', label: 'Choir pad', roles: ['texture'], regions: ['ambient_cinematic'], energy: [1, 4], textures: ['airy', 'organic'] },
  { name: 'gm_fx_atmosphere', label: 'Atmosphere', roles: ['texture'], regions: ['ambient_cinematic'], energy: [1, 3], textures: ['electronic', 'airy'] },
  { name: 'gm_string_ensemble_2', label: 'Cinema strings', roles: ['chords', 'texture'], regions: ['ambient_cinematic'], energy: [1, 4], textures: ['wooden', 'organic', 'airy'] },
  { name: 'sine', label: 'Sub bass', roles: ['bass'], regions: ['ambient_cinematic'], energy: [1, 3], textures: ['airy', 'electronic'] },
  { name: 'gretsch', label: 'Soft brushes', hits: [2, 3], roles: ['percussion'], regions: ['ambient_cinematic', 'latin_caribbean'], energy: [1, 3], textures: ['airy', 'organic', 'wooden'] },
  { name: 'kicklinn', label: 'Soft kick', hits: [0], roles: ['kick'], regions: ['ambient_cinematic'], energy: [1, 3], textures: ['airy', 'organic', 'electronic'] },
]

const WEIGHT_INDEX = { heavy: 0, medium: 1, light: 2 } as const

function defaultInstrumentFor(r: Reading): Sound {
  const slot = DEFAULT_INSTRUMENT[r.role][r.texture]
  if ('name' in slot) return slot
  return slot[WEIGHT_INDEX[r.gist.weight]]
}

// Deterministically pick an instrument from the region+energy catalog when a cultural region
// is known (from Musical Brief or coarse EXIF), falling back cleanly to DEFAULT_INSTRUMENT.
export function pickInstrument(r: Reading): Sound {
  const region = r.brief?.cultural_region ?? r.exif?.coarse_region
  if (!region || region === 'global') return defaultInstrumentFor(r)

  const candidates = INSTRUMENT_CATALOG.filter((e) => e.roles.includes(r.role) && e.regions.includes(region))
  if (!candidates.length) return defaultInstrumentFor(r)

  const inEnergy = candidates.filter((e) => r.energy >= e.energy[0] && r.energy <= e.energy[1])
  const pool = inEnergy.length ? inEnergy : candidates

  let best = pool[0]
  let bestScore = -Infinity
  for (let i = 0; i < pool.length; i++) {
    const e = pool[i]
    let score = 0
    // Energy fit: prefer entries whose midpoint sits close to the card's energy.
    const mid = (e.energy[0] + e.energy[1]) / 2
    score -= Math.abs(mid - r.energy) * 2
    if (r.energy >= e.energy[0] && r.energy <= e.energy[1]) score += 10
    if (e.textures?.includes(r.texture)) score += 3
    if (e.weight && e.weight === r.gist.weight) score += 2
    // Deterministic hue tie-breaker so distinct photos in the same region get variety.
    if (pool.length > 1 && i === Math.abs(Math.floor(r.pixels.hue || 0)) % pool.length) score += 0.5
    if (score > bestScore) {
      bestScore = score
      best = e
    }
  }
  return best.hits ? { name: best.name, label: best.label, hits: best.hits } : { name: best.name, label: best.label }
}
