// Optional Kado / deepseek-flash Musical Brief JSON layer: extracts cultural region, emotion,
// setting, scale, meter, and space depth, cached deterministically in R2 by photo hash.

const DEFAULT_KADO_BASE_URL = "https://api.kado.so/v1";
const DEFAULT_KADO_MODEL = "kado";
const DEFAULT_DEEPSEEK_BASE_URL = "https://api.deepseek.com/v1";
const DEFAULT_DEEPSEEK_MODEL = "deepseek-flash";
const BRIEF_PROMPT_VERSION = "v2";

export function resolveBriefProvider(env) {
  if (env?.KADO_API_KEY) {
    return {
      provider: "kado",
      apiKey: env.KADO_API_KEY,
      baseUrl: (env.KADO_BASE_URL || DEFAULT_KADO_BASE_URL).replace(/\/$/, ""),
      model: env.KADO_MODEL || DEFAULT_KADO_MODEL,
    };
  }
  if (env?.DEEPSEEK_API_KEY) {
    return {
      provider: "deepseek",
      apiKey: env.DEEPSEEK_API_KEY,
      baseUrl: (env.DEEPSEEK_BASE_URL || DEFAULT_DEEPSEEK_BASE_URL).replace(/\/$/, ""),
      model: env.DEEPSEEK_MODEL || DEFAULT_DEEPSEEK_MODEL,
    };
  }
  return null;
}

// Strict allow-lists so every field compiles deterministically to valid Strudel output.
const BRIEF_SETTINGS = new Set(["festival", "street", "indoor", "coast", "forest", "transit", "crowd", "nature", "nightlife"]);
const BRIEF_REGIONS = new Set([
  "south_asian",
  "east_asian",
  "middle_eastern",
  "latin_caribbean",
  "african",
  "mediterranean",
  "celtic_folk",
  "jazz_urban",
  "electronic_club",
  "ambient_cinematic",
  "global",
]);
const BRIEF_EMOTIONS = new Set([
  "joyful",
  "euphoric",
  "peaceful",
  "nostalgic",
  "solitary",
  "reverent",
  "tense",
  "chaotic",
  "romantic",
  "playful",
]);
const BRIEF_TIMES = new Set(["dawn", "day", "golden", "night"]);
const BRIEF_WEATHER = new Set(["clear", "rain", "fog", "wind", "snow", "hot", "unknown"]);
const BRIEF_SCALES = new Set([
  "major",
  "minor",
  "major:pentatonic",
  "minor:pentatonic",
  "dorian",
  "phrygian",
  "lydian",
  "mixolydian",
  "double:harmonic:major",
  "harmonic:minor",
  "hirajoshi",
  "in-sen",
  "pelog",
  "blues",
  "flamenco",
  "persian",
]);
const BRIEF_METERS = new Set(["4/4_straight", "4/4_swung", "3/4", "6/8", "7/8"]);
const BRIEF_SPACES = new Set(["intimate", "room", "wide", "cathedral"]);
const BRIEF_AMBIENT = new Set(["none", "rain", "surf", "birds", "crowd"]);

const BRIEF_SYSTEM_PROMPT = `You are a music director for Thaalam, a photo-to-music synesthesia app.
Inspect the photo and return ONLY a strict JSON object describing its cultural, geographic, and emotional musical brief.
Match energy accurately: energetic Indian festivals like Holi or street parades MUST have energy_level 4 or 5, emotion_primary "euphoric" or "joyful", meter_feel "6/8" or "4/4_straight", and suggested_scale "mixolydian" or "major" (never calm/meditative).
Allowed values:
- setting: festival | street | indoor | coast | forest | transit | crowd | nature | nightlife
- cultural_region: south_asian | east_asian | middle_eastern | latin_caribbean | african | mediterranean | celtic_folk | jazz_urban | electronic_club | ambient_cinematic | global
- musical_tradition: short 2-5 word label (e.g. "North Indian Holi dhol", "Kerala monsoon folk", "Japanese lo-fi")
- emotion_primary: joyful | euphoric | peaceful | nostalgic | solitary | reverent | tense | chaotic | romantic | playful
- emotion_secondary: same enum or null
- time_of_day: dawn | day | golden | night
- weather: clear | rain | fog | wind | snow | hot | unknown
- suggested_scale: major | minor | major:pentatonic | minor:pentatonic | dorian | phrygian | lydian | mixolydian | double:harmonic:major | harmonic:minor | hirajoshi | in-sen | pelog | blues | flamenco | persian
- meter_feel: 4/4_straight | 4/4_swung | 3/4 | 6/8 | 7/8
- energy_level: integer 1..5
- space_depth: intimate | room | wide | cathedral
- ambient_cue: none | rain | surf | birds | crowd (use "surf" for rivers/backwaters/coasts, "rain" for rain/wet scenes, "birds" for forests/gardens, "crowd" for festivals/markets, "none" otherwise)`;

export function validateBrief(raw) {
  if (!raw || typeof raw !== "object") return null;
  const pick = (set, v, fallback) => (typeof v === "string" && set.has(v) ? v : fallback);
  const cultural_region = pick(BRIEF_REGIONS, raw.cultural_region, null);
  const emotion_primary = pick(BRIEF_EMOTIONS, raw.emotion_primary, null);
  if (!cultural_region || !emotion_primary) return null;

  const energyNum = Math.round(Number(raw.energy_level));
  const energy_level = Number.isFinite(energyNum) ? Math.max(1, Math.min(5, energyNum)) : 3;
  const tradition = typeof raw.musical_tradition === "string" ? raw.musical_tradition.trim().slice(0, 60) : "";
  const secondary = typeof raw.emotion_secondary === "string" && BRIEF_EMOTIONS.has(raw.emotion_secondary)
    ? raw.emotion_secondary
    : undefined;

  return {
    setting: pick(BRIEF_SETTINGS, raw.setting, "indoor"),
    cultural_region,
    musical_tradition: tradition || cultural_region.replace(/_/g, " "),
    emotion_primary,
    ...(secondary ? { emotion_secondary: secondary } : {}),
    time_of_day: pick(BRIEF_TIMES, raw.time_of_day, "day"),
    weather: pick(BRIEF_WEATHER, raw.weather, "unknown"),
    suggested_scale: pick(BRIEF_SCALES, raw.suggested_scale, "major"),
    meter_feel: pick(BRIEF_METERS, raw.meter_feel, "4/4_straight"),
    energy_level,
    space_depth: pick(BRIEF_SPACES, raw.space_depth, "room"),
    ambient_cue: pick(BRIEF_AMBIENT, raw.ambient_cue, "none"),
  };
}

export function parseExifHint(raw) {
  if (!raw || typeof raw !== "string") return null;
  try {
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== "object") return null;
    const out = {};
    if (typeof obj.hour === "number" && Number.isFinite(obj.hour) && obj.hour >= 0 && obj.hour <= 23) {
      out.hour = Math.floor(obj.hour);
    }
    if (typeof obj.time_of_day === "string" && BRIEF_TIMES.has(obj.time_of_day)) {
      out.time_of_day = obj.time_of_day;
    }
    if (typeof obj.coarse_region === "string" && BRIEF_REGIONS.has(obj.coarse_region)) {
      out.coarse_region = obj.coarse_region;
    }
    if (obj.hemisphere === "north" || obj.hemisphere === "south") {
      out.hemisphere = obj.hemisphere;
    }
    return Object.keys(out).length ? out : null;
  } catch {
    return null;
  }
}

export async function photoHash(buf, exifHint, modelTag = "") {
  const bytes = new Uint8Array(buf);
  const meta = [];
  if (exifHint) meta.push(JSON.stringify(exifHint));
  if (modelTag) meta.push(modelTag);
  const suffix = meta.length ? new TextEncoder().encode(meta.join("|")) : new Uint8Array(0);
  const combined = new Uint8Array(bytes.length + suffix.length);
  combined.set(bytes, 0);
  combined.set(suffix, bytes.length);
  const digest = await crypto.subtle.digest("SHA-256", combined);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function askDeepSeekBrief(buf, b64, exifHint, env, fetchImpl = fetch) {
  const cfg = resolveBriefProvider(env);
  if (!cfg) return { brief: null, cached: false };
  const { apiKey, baseUrl, model } = cfg;
  const hash = await photoHash(buf, exifHint, `${baseUrl}#${model}#${BRIEF_PROMPT_VERSION}`);
  const cacheKey = `briefs/${hash}.json`;

  if (env.PHOTOS?.get) {
    try {
      const hit = await env.PHOTOS.get(cacheKey);
      if (hit) {
        const cachedBrief = validateBrief(await hit.json());
        if (cachedBrief) return { brief: cachedBrief, cached: true };
      }
    } catch (e) {
      console.warn({ event: "brief.cache_read_error", error: String(e) });
    }
  }

  const userText = exifHint
    ? `[photo:${hash.slice(0, 12)}] Analyze this photo and return the Musical Brief JSON. Coarse EXIF hints (privacy-safe): ${JSON.stringify(exifHint)}`
    : `[photo:${hash.slice(0, 12)}] Analyze this photo and return the Musical Brief JSON.`;

  try {
    const res = await fetchImpl(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: BRIEF_SYSTEM_PROMPT },
          {
            role: "user",
            content: [
              { type: "text", text: userText },
              { type: "image_url", image_url: { url: `data:image/jpeg;base64,${b64}` } },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) {
      console.warn({ event: "brief.error", status: res.status, body: (await res.text()).slice(0, 200) });
      return { brief: null, cached: false };
    }
    const payload = await res.json();
    const content = payload?.choices?.[0]?.message?.content;
    if (typeof content !== "string") return { brief: null, cached: false };
    const cleaned = content.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
    const brief = validateBrief(JSON.parse(cleaned));
    if (!brief) {
      console.warn({ event: "brief.invalid_schema", body: cleaned.slice(0, 200) });
      return { brief: null, cached: false };
    }
    if (env.PHOTOS?.put) {
      try {
        await env.PHOTOS.put(cacheKey, JSON.stringify(brief), {
          httpMetadata: { contentType: "application/json" },
        });
      } catch (e) {
        console.warn({ event: "brief.cache_write_error", error: String(e) });
      }
    }
    return { brief, cached: false };
  } catch (e) {
    console.warn({ event: "brief.unreachable", error: String(e) });
    return { brief: null, cached: false };
  }
}
