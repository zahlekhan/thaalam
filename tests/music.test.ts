import test from "node:test";
import assert from "node:assert/strict";
import gm from "../web/node_modules/@strudel/soundfonts/gm.mjs";
import { combine, parseExifBytes, regionFromCoords, timeOfDayFromHour, type Pixels, type Reading } from "../web/src/reading.ts";
import { DEFAULT_INSTRUMENT, INSTRUMENT_CATALOG, pickInstrument } from "../web/src/instruments.ts";
import { mixFor, panFromPos, partFor, pickProgression } from "../web/src/music.ts";

const DIRT_KITS = new Set(["jazz", "808bd", "bd", "clubkick", "kicklinn", "east", "tabla", "linnhats", "808", "gretsch"]);
const WAVEFORMS = new Set(["sine", "triangle", "sawtooth", "square"]);

function basePixels(overrides: Partial<Pixels> = {}): Pixels {
  return {
    brightness: 0.65,
    warmth: 0.4,
    busyness: 0.6,
    palette: ["#ff3366", "#ffcc00", "#33ccff"],
    hue: 1,
    saturation: 0.7,
    clash: 0.4,
    sharpness: 0.6,
    ...overrides,
  };
}

function makeReading(overrides: Partial<Reading> = {}): Reading {
  return {
    role: "melody",
    mood: "festive",
    energy: 5,
    texture: "wooden",
    gist: {
      space: "open",
      gesture: "rising",
      order: "chaotic",
      weight: "medium",
      focus: "many",
      light: "day",
      motion: "moving",
      surface: "rough",
    },
    colour: { valence: 0.8, arousal: 0.9 },
    colourMood: "festive",
    moodProb: 0.95,
    model: "jev",
    guessed: false,
    pixels: basePixels(),
    ...overrides,
  };
}

// Build a minimal valid JPEG with a little-endian EXIF APP1 block containing DateTimeOriginal + GPS.
function buildSyntheticExifJpeg(dateStr: string, latDeg: number, latRef: "N" | "S", lonDeg: number, lonRef: "E" | "W"): Uint8Array {
  const buf = new ArrayBuffer(256);
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);
  // JPEG SOI + APP1 marker
  bytes[0] = 0xff;
  bytes[1] = 0xd8;
  bytes[2] = 0xff;
  bytes[3] = 0xe1;
  // APP1 length placeholder at [4..5]
  const exifHeader = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00]; // "Exif\0\0"
  bytes.set(exifHeader, 6);
  const tiff = 12;
  // Little-endian TIFF header ("II", 42, IFD0 offset = 8)
  bytes[tiff] = 0x49;
  bytes[tiff + 1] = 0x49;
  view.setUint16(tiff + 2, 42, true);
  view.setUint32(tiff + 4, 8, true);

  // IFD0 at tiff + 8: 2 entries (ExifIFDPointer 0x8769, GPSInfoIFDPointer 0x8825)
  const ifd0 = tiff + 8;
  view.setUint16(ifd0, 2, true);
  const exifIfdRel = 8 + 2 + 2 * 12 + 4; // 38
  const gpsIfdRel = exifIfdRel + 2 + 12 + 4; // 56
  // Entry 0: ExifIFD
  view.setUint16(ifd0 + 2, 0x8769, true);
  view.setUint16(ifd0 + 4, 4, true);
  view.setUint32(ifd0 + 6, 1, true);
  view.setUint32(ifd0 + 10, exifIfdRel, true);
  // Entry 1: GPSIFD
  view.setUint16(ifd0 + 14, 0x8825, true);
  view.setUint16(ifd0 + 16, 4, true);
  view.setUint32(ifd0 + 18, 1, true);
  view.setUint32(ifd0 + 22, gpsIfdRel, true);
  view.setUint32(ifd0 + 26, 0, true);

  // ExifIFD: 1 entry (DateTimeOriginal 0x9003)
  const exifIfd = tiff + exifIfdRel;
  const dateRel = gpsIfdRel + 2 + 4 * 12 + 4;
  view.setUint16(exifIfd, 1, true);
  view.setUint16(exifIfd + 2, 0x9003, true);
  view.setUint16(exifIfd + 4, 2, true);
  view.setUint32(exifIfd + 6, dateStr.length + 1, true);
  view.setUint32(exifIfd + 10, dateRel, true);
  view.setUint32(exifIfd + 14, 0, true);

  // GPSIFD: 4 entries (LatRef, Lat, LonRef, Lon)
  const gpsIfd = tiff + gpsIfdRel;
  const latRel = dateRel + 24;
  const lonRel = latRel + 24;
  view.setUint16(gpsIfd, 4, true);
  // LatRef (ASCII, count 2, inline)
  view.setUint16(gpsIfd + 2, 0x0001, true);
  view.setUint16(gpsIfd + 4, 2, true);
  view.setUint32(gpsIfd + 6, 2, true);
  bytes[gpsIfd + 10] = latRef.charCodeAt(0);
  bytes[gpsIfd + 11] = 0;
  // Lat (RATIONAL, count 3)
  view.setUint16(gpsIfd + 14, 0x0002, true);
  view.setUint16(gpsIfd + 16, 5, true);
  view.setUint32(gpsIfd + 18, 3, true);
  view.setUint32(gpsIfd + 22, latRel, true);
  // LonRef (ASCII, count 2, inline)
  view.setUint16(gpsIfd + 26, 0x0003, true);
  view.setUint16(gpsIfd + 28, 2, true);
  view.setUint32(gpsIfd + 30, 2, true);
  bytes[gpsIfd + 34] = lonRef.charCodeAt(0);
  bytes[gpsIfd + 35] = 0;
  // Lon (RATIONAL, count 3)
  view.setUint16(gpsIfd + 38, 0x0004, true);
  view.setUint16(gpsIfd + 40, 5, true);
  view.setUint32(gpsIfd + 42, 3, true);
  view.setUint32(gpsIfd + 46, lonRel, true);
  view.setUint32(gpsIfd + 50, 0, true);

  // Date string
  for (let i = 0; i < dateStr.length; i++) bytes[tiff + dateRel + i] = dateStr.charCodeAt(i);
  bytes[tiff + dateRel + dateStr.length] = 0;

  // Lat DMS rationals
  view.setUint32(tiff + latRel, Math.floor(latDeg), true);
  view.setUint32(tiff + latRel + 4, 1, true);
  view.setUint32(tiff + latRel + 8, Math.round((latDeg % 1) * 60), true);
  view.setUint32(tiff + latRel + 12, 1, true);
  view.setUint32(tiff + latRel + 16, 0, true);
  view.setUint32(tiff + latRel + 20, 1, true);

  // Lon DMS rationals
  view.setUint32(tiff + lonRel, Math.floor(lonDeg), true);
  view.setUint32(tiff + lonRel + 4, 1, true);
  view.setUint32(tiff + lonRel + 8, Math.round((lonDeg % 1) * 60), true);
  view.setUint32(tiff + lonRel + 12, 1, true);
  view.setUint32(tiff + lonRel + 16, 0, true);
  view.setUint32(tiff + lonRel + 20, 1, true);

  const end = tiff + lonRel + 24;
  view.setUint16(4, end - 4, false);
  // JPEG EOI
  bytes[end] = 0xff;
  bytes[end + 1] = 0xd9;
  return bytes.slice(0, end + 2);
}

test("every instrument in catalog and defaults is a verified Strudel soundfont, dirt kit, or waveform", () => {
  const validName = (name: string) => name in gm || DIRT_KITS.has(name) || WAVEFORMS.has(name);
  for (const entry of INSTRUMENT_CATALOG) {
    assert.ok(validName(entry.name), `Unknown sound in INSTRUMENT_CATALOG: ${entry.name}`);
  }
  for (const role of Object.values(DEFAULT_INSTRUMENT)) {
    for (const slot of Object.values(role)) {
      const sounds = "name" in slot ? [slot] : slot;
      for (const s of sounds) {
        assert.ok(validName(s.name), `Unknown sound in DEFAULT_INSTRUMENT: ${s.name}`);
      }
    }
  }
});

test("parseExifBytes extracts coarse time_of_day and cultural_region without keeping raw GPS", () => {
  // Kochi, Kerala at golden hour
  const jpeg = buildSyntheticExifJpeg("2026:03:14 18:15:00", 9.93, "N", 76.26, "E");
  const hints = parseExifBytes(jpeg);
  assert.deepEqual(hints, {
    hour: 18,
    time_of_day: "golden",
    hemisphere: "north",
    coarse_region: "south_asian",
  });
  assert.equal("lat" in (hints as Record<string, unknown>), false);
  assert.equal("lon" in (hints as Record<string, unknown>), false);

  assert.equal(parseExifBytes(new Uint8Array([0, 1, 2, 3])), null);
  assert.equal(regionFromCoords(35.67, 139.65), "east_asian");
  assert.equal(timeOfDayFromHour(6), "dawn");
  assert.equal(timeOfDayFromHour(23), "night");
});

test("Holi (south_asian, energy 5) picks energetic Indian instruments and NEVER sitar", () => {
  const holiBrief = {
    setting: "festival" as const,
    cultural_region: "south_asian" as const,
    musical_tradition: "North Indian Holi dhol & shehnai",
    emotion_primary: "euphoric" as const,
    time_of_day: "day" as const,
    weather: "clear" as const,
    suggested_scale: "mixolydian",
    meter_feel: "6/8" as const,
    energy_level: 5,
    space_depth: "wide" as const,
    ambient_cue: "crowd" as const,
  };
  for (const texture of ["wooden", "organic", "metallic", "electronic", "airy"] as const) {
    for (const weight of ["heavy", "medium", "light"] as const) {
      const r = makeReading({
        role: "melody",
        energy: 5,
        texture,
        gist: { ...makeReading().gist, weight },
        brief: holiBrief,
      });
      const inst = pickInstrument(r);
      assert.notEqual(inst.name, "gm_sitar", `Sitar must not be picked for energetic Holi (${texture}/${weight})`);
      assert.ok(["gm_shanai", "gm_fiddle"].includes(inst.name), `Expected energetic South Asian melody, got ${inst.name}`);
    }
  }

  const holiPerc = pickInstrument(makeReading({ role: "percussion", energy: 5, texture: "airy", brief: holiBrief }));
  assert.ok(["tabla", "east"].includes(holiPerc.name));

  // Calm meditative South Asian photo CAN pick sitar or bansuri.
  const calmReading = makeReading({
    role: "melody",
    mood: "calm",
    energy: 1,
    texture: "wooden",
    gist: { ...makeReading().gist, weight: "heavy" },
    brief: { ...holiBrief, emotion_primary: "reverent", energy_level: 1 },
  });
  assert.equal(pickInstrument(calmReading).name, "gm_sitar");
});

test("music.ts emits expressive Strudel with dynamic key, 6/8 meter, fills, velocity, delay, LFO, and spatial pan", () => {
  const holi = makeReading({
    role: "percussion",
    energy: 5,
    brief: {
      setting: "festival",
      cultural_region: "south_asian",
      musical_tradition: "North Indian Holi dhol & shehnai",
      emotion_primary: "euphoric",
      time_of_day: "day",
      weather: "clear",
      suggested_scale: "mixolydian",
      meter_feel: "6/8",
      energy_level: 5,
      space_depth: "wide",
      ambient_cue: "none",
    },
  });
  const melody = makeReading({
    role: "melody",
    energy: 5,
    brief: holi.brief,
  });
  const chords = makeReading({
    role: "chords",
    energy: 4,
    brief: holi.brief,
  });

  const mix = mixFor([
    { id: "c1", reading: holi, pos: { x: -400, y: -300 } },
    { id: "c2", reading: melody, pos: { x: 400, y: 300 } },
    { id: "c3", reading: chords, pos: { x: 0, y: 0 } },
  ]);

  assert.match(mix.scale, /mixolydian/);
  assert.equal(mix.meter, "6/8");
  assert.equal(mix.region, "south_asian");
  assert.ok(mix.code.includes(".every(4,"), "Expected multi-bar 4-bar fill");
  assert.ok(mix.code.includes(".velocity("), "Expected velocity contour");
  assert.ok(mix.code.includes(".delay(0.25)"), "Expected wide space delay");
  assert.ok(mix.code.includes("sine.range("), "Expected LFO filter sweep");
  assert.ok(mix.code.includes(".pan(0.2)"), "Expected left pan for x=-400");
  assert.ok(mix.code.includes(".pan(0.8)"), "Expected right pan for x=400");
  assert.ok(mix.code.includes(".pan(0.5)"), "Expected center pan for x=0");
});

test("music.ts supports swing, 7/8 tala, rain ambient cue, and legacy cards without brief/pos", () => {
  const swung = partFor(makeReading({ role: "melody", energy: 3 }), "dorian", { meter: "4/4_swung" });
  assert.ok(swung.includes(".swingBy(0.18, 4)"));

  const rupak = partFor(makeReading({ role: "percussion", energy: 3 }), "lydian", { meter: "7/8" });
  const structMatch = rupak.match(/\.struct\("([^"]+)"\)/);
  assert.ok(structMatch);
  assert.equal(structMatch[1].split(" ").length, 14);

  const rainMix = mixFor([
    {
      id: "r1",
      reading: makeReading({
        role: "texture",
        energy: 2,
        brief: {
          setting: "indoor",
          cultural_region: "ambient_cinematic",
          musical_tradition: "Monsoon window",
          emotion_primary: "solitary",
          time_of_day: "day",
          weather: "rain",
          suggested_scale: "dorian",
          meter_feel: "4/4_straight",
          energy_level: 2,
          space_depth: "intimate",
          ambient_cue: "rain",
        },
      }),
    },
  ]);
  assert.ok(rainMix.code.includes('s("gm_fx_rain")'));

  // Legacy card without brief, exif, or pos
  const legacy = combine(null, basePixels());
  const legacyMix = mixFor([{ id: "old", reading: legacy }]);
  assert.ok(legacyMix.code.startsWith("stack("));
  assert.equal(legacyMix.code.includes(".pan("), false);
  assert.equal(panFromPos({ x: -460, y: 0 }), 0.15);
  assert.equal(panFromPos({ x: 460, y: 0 }), 0.85);
  assert.deepEqual(pickProgression("calm", "jazz_urban"), [1, 4, 0, 5]);
});

test("review regressions: double:harmonic:major, 6/8 CPM, ghost-note order, crowd tie-break, alternating fills, Houston EXIF", () => {
  // 1. double:harmonic is normalized to Strudel-recognized double:harmonic:major
  const dhMix = mixFor([
    {
      id: "dh",
      reading: makeReading({
        role: "melody",
        mood: "tense",
        brief: {
          setting: "street",
          cultural_region: "south_asian",
          musical_tradition: "Tense raga",
          emotion_primary: "tense",
          time_of_day: "night",
          weather: "clear",
          suggested_scale: "double:harmonic",
          meter_feel: "4/4_straight",
          energy_level: 3,
          space_depth: "room",
          ambient_cue: "none",
        },
      }),
    },
  ]);
  assert.ok(dhMix.code.includes(":double:harmonic:major"));

  // 2. 6/8 CPM uses 2 dotted-quarter beats per bar (128 BPM -> 64 CPM)
  const sixEight = mixFor([
    {
      id: "h1",
      reading: makeReading({
        role: "percussion",
        energy: 5,
        brief: {
          setting: "festival",
          cultural_region: "south_asian",
          musical_tradition: "Holi dhol",
          emotion_primary: "euphoric",
          time_of_day: "day",
          weather: "clear",
          suggested_scale: "mixolydian",
          meter_feel: "6/8",
          energy_level: 5,
          space_depth: "wide",
          ambient_cue: "crowd",
        },
      }),
    },
  ]);
  assert.ok(sixEight.code.includes(".cpm(64)"), `Expected .cpm(64), got:\n${sixEight.code}`);

  // 3. Percussion ghost-note attenuation runs AFTER base .gain(0.7)
  const gainIdx = sixEight.code.indexOf(".gain(0.7)");
  const ghostIdx = sixEight.code.indexOf(".sometimesBy(0.2, x => x.gain(0.35))");
  assert.ok(gainIdx > 0 && ghostIdx > gainIdx);

  // 4. Silent crowd cue does not suppress rain when tied, and alternating same-role cards use .every(2, ...)
  const tiedMix = mixFor([
    {
      id: "p1",
      reading: makeReading({
        role: "percussion",
        energy: 5,
        brief: {
          setting: "festival",
          cultural_region: "south_asian",
          musical_tradition: "Holi dhol",
          emotion_primary: "euphoric",
          time_of_day: "day",
          weather: "clear",
          suggested_scale: "mixolydian",
          meter_feel: "6/8",
          energy_level: 5,
          space_depth: "wide",
          ambient_cue: "crowd",
        },
      }),
    },
    {
      id: "p2",
      reading: makeReading({
        role: "percussion",
        energy: 3,
        brief: {
          setting: "indoor",
          cultural_region: "ambient_cinematic",
          musical_tradition: "Rain",
          emotion_primary: "solitary",
          time_of_day: "day",
          weather: "rain",
          suggested_scale: "dorian",
          meter_feel: "4/4_straight",
          energy_level: 3,
          space_depth: "room",
          ambient_cue: "rain",
        },
      }),
    },
  ]);
  assert.ok(tiedMix.code.includes('s("gm_fx_rain")'));
  assert.ok(tiedMix.code.includes(".every(2, x => x.fast(2))"));

  // 5. Houston (29.76N, -95.37W) maps to global, not latin_caribbean
  assert.equal(regionFromCoords(29.76, -95.37), "global");
  assert.equal(regionFromCoords(19.43, -99.13), "latin_caribbean");
});
