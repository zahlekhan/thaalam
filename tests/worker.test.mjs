import test from "node:test";
import assert from "node:assert/strict";
import { validateBrief, parseExifHint, photoHash, askDeepSeekBrief, resolveBriefProvider } from "../worker/brief.js";

test("validateBrief accepts a valid Holi Musical Brief", () => {
  const brief = validateBrief({
    setting: "festival",
    cultural_region: "south_asian",
    musical_tradition: "North Indian Holi dhol & shehnai",
    emotion_primary: "euphoric",
    emotion_secondary: "joyful",
    time_of_day: "day",
    weather: "clear",
    suggested_scale: "mixolydian",
    meter_feel: "6/8",
    energy_level: 5,
    space_depth: "wide",
    ambient_cue: "crowd",
  });
  assert.ok(brief);
  assert.equal(brief.cultural_region, "south_asian");
  assert.equal(brief.emotion_primary, "euphoric");
  assert.equal(brief.energy_level, 5);
  assert.equal(brief.meter_feel, "6/8");
  assert.equal(brief.suggested_scale, "mixolydian");
});

test("validateBrief rejects missing/invalid region or emotion and clamps energy", () => {
  assert.equal(validateBrief(null), null);
  assert.equal(validateBrief({ cultural_region: "mars", emotion_primary: "joyful" }), null);
  assert.equal(validateBrief({ cultural_region: "south_asian", emotion_primary: "unknown_feeling" }), null);

  const sanitized = validateBrief({
    cultural_region: "south_asian",
    emotion_primary: "joyful",
    energy_level: 99,
    suggested_scale: "not_a_scale",
    meter_feel: "11/16",
  });
  assert.ok(sanitized);
  assert.equal(sanitized.energy_level, 5);
  assert.equal(sanitized.suggested_scale, "major");
  assert.equal(sanitized.meter_feel, "4/4_straight");
});

test("parseExifHint keeps only privacy-safe coarse fields", () => {
  const hint = parseExifHint(
    JSON.stringify({
      hour: 18,
      time_of_day: "golden",
      coarse_region: "south_asian",
      hemisphere: "north",
      lat: 9.9312,
      lon: 76.2673,
    })
  );
  assert.deepEqual(hint, {
    hour: 18,
    time_of_day: "golden",
    coarse_region: "south_asian",
    hemisphere: "north",
  });
  assert.equal(parseExifHint("not json"), null);
  assert.equal(parseExifHint(JSON.stringify({ hour: 99 })), null);
});

test("photoHash is deterministic and sensitive to photo bytes and EXIF hints", async () => {
  const a = new Uint8Array([1, 2, 3, 4]).buffer;
  const b = new Uint8Array([1, 2, 3, 5]).buffer;
  const h1 = await photoHash(a, null);
  const h2 = await photoHash(a, null);
  const h3 = await photoHash(b, null);
  const h4 = await photoHash(a, { time_of_day: "night" });
  assert.equal(h1, h2);
  assert.equal(h1.length, 64);
  assert.notEqual(h1, h3);
  assert.notEqual(h1, h4);
});

test("askDeepSeekBrief cleanly falls back when DEEPSEEK_API_KEY is unset", async () => {
  let called = false;
  const res = await askDeepSeekBrief(new Uint8Array([1, 2, 3]).buffer, "AQID", null, {}, async () => {
    called = true;
    throw new Error("should not call fetch");
  });
  assert.deepEqual(res, { brief: null, cached: false });
  assert.equal(called, false);
});

test("askDeepSeekBrief caches Musical Brief by photo hash in R2", async () => {
  const store = new Map();
  const env = {
    DEEPSEEK_API_KEY: "test-key",
    PHOTOS: {
      async get(key) {
        if (!store.has(key)) return null;
        return { async json() { return JSON.parse(store.get(key)); } };
      },
      async put(key, val) {
        store.set(key, val);
      },
    },
  };
  let calls = 0;
  const mockFetch = async () => {
    calls++;
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                setting: "festival",
                cultural_region: "south_asian",
                musical_tradition: "Holi dhol & shehnai",
                emotion_primary: "euphoric",
                time_of_day: "day",
                weather: "clear",
                suggested_scale: "mixolydian",
                meter_feel: "6/8",
                energy_level: 5,
                space_depth: "wide",
                ambient_cue: "crowd",
              }),
            },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  const buf = new Uint8Array([9, 8, 7, 6]).buffer;
  const first = await askDeepSeekBrief(buf, "CQgHBg==", null, env, mockFetch);
  assert.equal(first.cached, false);
  assert.equal(first.brief?.cultural_region, "south_asian");
  assert.equal(calls, 1);

  const second = await askDeepSeekBrief(buf, "CQgHBg==", null, env, mockFetch);
  assert.equal(second.cached, true);
  assert.deepEqual(second.brief, first.brief);
  assert.equal(calls, 1);

  // Changing DEEPSEEK_MODEL invalidates the cache key.
  const third = await askDeepSeekBrief(buf, "CQgHBg==", null, { ...env, DEEPSEEK_MODEL: "deepseek-v3" }, mockFetch);
  assert.equal(third.cached, false);
  assert.equal(calls, 2);
});

test("askDeepSeekBrief cleanly falls back on DeepSeek HTTP error", async () => {
  const res = await askDeepSeekBrief(
    new Uint8Array([4, 5, 6]).buffer,
    "BAUG",
    null,
    { DEEPSEEK_API_KEY: "test-key" },
    async () => new Response("rate limited", { status: 429 })
  );
  assert.deepEqual(res, { brief: null, cached: false });
});

test("resolveBriefProvider supports KADO_API_KEY with https://api.kado.so/v1 and model kado", async () => {
  assert.deepEqual(resolveBriefProvider({ KADO_API_KEY: "kado-key" }), {
    provider: "kado",
    apiKey: "kado-key",
    baseUrl: "https://api.kado.so/v1",
    model: "kado",
  });
  assert.equal(resolveBriefProvider({}), null);

  let seenUrl = "";
  let seenModel = "";
  const res = await askDeepSeekBrief(
    new Uint8Array([7, 7, 7]).buffer,
    "BwcH",
    null,
    { KADO_API_KEY: "kado-key" },
    async (url, init) => {
      seenUrl = url;
      seenModel = JSON.parse(init.body).model;
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  setting: "nightlife",
                  cultural_region: "east_asian",
                  musical_tradition: "Tokyo neon city pop",
                  emotion_primary: "playful",
                  time_of_day: "night",
                  weather: "clear",
                  suggested_scale: "dorian",
                  meter_feel: "4/4_straight",
                  energy_level: 4,
                  space_depth: "room",
                  ambient_cue: "none",
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
  );
  assert.equal(seenUrl, "https://api.kado.so/v1/chat/completions");
  assert.equal(seenModel, "kado");
  assert.equal(res.brief?.cultural_region, "east_asian");
});
