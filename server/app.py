"""Thaalam server: photo in, reading out.

The model only answers closed questions about the photo. Everything musical
happens in the browser. Pick the model with THAALAM_PROVIDER=vegaml|jev.
"""

import base64
import hashlib
import importlib.util
import io
import json
import logging
import os
import re
import time
import uuid

import httpx
from fastapi import FastAPI, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image, ImageOps

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("thaalam")

PROVIDER = os.environ.get("THAALAM_PROVIDER", "jev")  # default model
JEV_URL = "https://api.typesafe.ai/v1/systemone"
JEV_MODEL = os.environ.get("JEV_MODEL", "jev-latest")
DEFAULT_KADO_BASE_URL = "https://api.kado.so/v1"
DEFAULT_KADO_MODEL = "kado"
DEFAULT_DEEPSEEK_BASE_URL = "https://api.deepseek.com/v1"
DEFAULT_DEEPSEEK_MODEL = "deepseek-flash"
BRIEF_PROMPT_VERSION = "v2"


def resolve_brief_provider() -> tuple[str, str, str] | None:
    """Return (api_key, base_url, model) for Kado or DeepSeek, or None if unconfigured."""
    kado_key = os.environ.get("KADO_API_KEY")
    if kado_key:
        return (
            kado_key,
            os.environ.get("KADO_BASE_URL", DEFAULT_KADO_BASE_URL).rstrip("/"),
            os.environ.get("KADO_MODEL", DEFAULT_KADO_MODEL),
        )
    ds_key = os.environ.get("DEEPSEEK_API_KEY")
    if ds_key:
        return (
            ds_key,
            os.environ.get("DEEPSEEK_BASE_URL", DEFAULT_DEEPSEEK_BASE_URL).rstrip("/"),
            os.environ.get("DEEPSEEK_MODEL", DEFAULT_DEEPSEEK_MODEL),
        )
    return None

BRIEF_SETTINGS = {"festival", "street", "indoor", "coast", "forest", "transit", "crowd", "nature", "nightlife"}
BRIEF_REGIONS = {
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
}
BRIEF_EMOTIONS = {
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
}
BRIEF_TIMES = {"dawn", "day", "golden", "night"}
BRIEF_WEATHER = {"clear", "rain", "fog", "wind", "snow", "hot", "unknown"}
BRIEF_SCALES = {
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
}
BRIEF_METERS = {"4/4_straight", "4/4_swung", "3/4", "6/8", "7/8"}
BRIEF_SPACES = {"intimate", "room", "wide", "cathedral"}
BRIEF_AMBIENT = {"none", "rain", "surf", "birds", "crowd"}

BRIEF_SYSTEM_PROMPT = """You are a music director for Thaalam, a photo-to-music synesthesia app.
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
- ambient_cue: none | rain | surf | birds | crowd (use "surf" for rivers/backwaters/coasts, "rain" for rain/wet scenes, "birds" for forests/gardens, "crowd" for festivals/markets, "none" otherwise)"""

_BRIEF_CACHE: dict[str, dict] = {}
_BRIEF_CACHE_MAX = 512


def validate_brief(raw: object) -> dict | None:
    if not isinstance(raw, dict):
        return None
    region = raw.get("cultural_region")
    emotion = raw.get("emotion_primary")
    if region not in BRIEF_REGIONS or emotion not in BRIEF_EMOTIONS:
        return None
    try:
        energy = max(1, min(5, round(float(raw.get("energy_level", 3)))))
    except (TypeError, ValueError):
        energy = 3
    tradition = raw.get("musical_tradition")
    tradition = tradition.strip()[:60] if isinstance(tradition, str) and tradition.strip() else region.replace("_", " ")
    out = {
        "setting": raw.get("setting") if raw.get("setting") in BRIEF_SETTINGS else "indoor",
        "cultural_region": region,
        "musical_tradition": tradition,
        "emotion_primary": emotion,
        "time_of_day": raw.get("time_of_day") if raw.get("time_of_day") in BRIEF_TIMES else "day",
        "weather": raw.get("weather") if raw.get("weather") in BRIEF_WEATHER else "unknown",
        "suggested_scale": raw.get("suggested_scale") if raw.get("suggested_scale") in BRIEF_SCALES else "major",
        "meter_feel": raw.get("meter_feel") if raw.get("meter_feel") in BRIEF_METERS else "4/4_straight",
        "energy_level": energy,
        "space_depth": raw.get("space_depth") if raw.get("space_depth") in BRIEF_SPACES else "room",
        "ambient_cue": raw.get("ambient_cue") if raw.get("ambient_cue") in BRIEF_AMBIENT else "none",
    }
    secondary = raw.get("emotion_secondary")
    if secondary in BRIEF_EMOTIONS:
        out["emotion_secondary"] = secondary
    return out


def parse_exif_hint(raw: str | None) -> dict | None:
    if not raw or not isinstance(raw, str):
        return None
    try:
        obj = json.loads(raw)
    except ValueError:
        return None
    if not isinstance(obj, dict):
        return None
    out: dict = {}
    hour = obj.get("hour")
    if isinstance(hour, (int, float)) and not isinstance(hour, bool) and 0 <= hour <= 23:
        out["hour"] = int(hour)
    if obj.get("time_of_day") in BRIEF_TIMES:
        out["time_of_day"] = obj["time_of_day"]
    if obj.get("coarse_region") in BRIEF_REGIONS:
        out["coarse_region"] = obj["coarse_region"]
    if obj.get("hemisphere") in ("north", "south"):
        out["hemisphere"] = obj["hemisphere"]
    return out or None


def photo_hash(jpeg_bytes: bytes, exif_hint: dict | None = None, model_tag: str = "") -> str:
    h = hashlib.sha256(jpeg_bytes)
    if exif_hint:
        h.update(json.dumps(exif_hint, sort_keys=True, separators=(",", ":")).encode())
    if model_tag:
        h.update(model_tag.encode())
    return h.hexdigest()


def ask_deepseek_brief(jpeg_bytes: bytes, exif_hint: dict | None = None) -> tuple[dict | None, bool]:
    cfg = resolve_brief_provider()
    if not cfg:
        return None, False
    key, base_url, model = cfg
    digest = photo_hash(jpeg_bytes, exif_hint, f"{base_url}#{model}#{BRIEF_PROMPT_VERSION}")
    if digest in _BRIEF_CACHE:
        return _BRIEF_CACHE[digest], True

    b64 = base64.b64encode(jpeg_bytes).decode()
    user_text = (
        f"[photo:{digest[:12]}] Analyze this photo and return the Musical Brief JSON. Coarse EXIF hints (privacy-safe): {json.dumps(exif_hint)}"
        if exif_hint
        else f"[photo:{digest[:12]}] Analyze this photo and return the Musical Brief JSON."
    )
    try:
        r = httpx.post(
            f"{base_url}/chat/completions",
            headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
            json={
                "model": model,
                "temperature": 0,
                "response_format": {"type": "json_object"},
                "messages": [
                    {"role": "system", "content": BRIEF_SYSTEM_PROMPT},
                    {
                        "role": "user",
                        "content": [
                            {"type": "text", "text": user_text},
                            {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{b64}"}},
                        ],
                    },
                ],
            },
            timeout=12,
        )
    except httpx.HTTPError as e:
        log.warning("deepseek brief request failed: %r", e)
        return None, False
    if r.status_code != 200:
        log.warning("deepseek brief returned %s: %s", r.status_code, r.text[:200])
        return None, False
    try:
        content = r.json()["choices"][0]["message"]["content"]
        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", content.strip(), flags=re.IGNORECASE)
        brief = validate_brief(json.loads(cleaned))
    except (ValueError, KeyError, IndexError, TypeError, AttributeError) as e:
        log.warning("deepseek brief bad reply (%r): %s", e, r.text[:200])
        return None, False
    if brief:
        if len(_BRIEF_CACHE) >= _BRIEF_CACHE_MAX:
            _BRIEF_CACHE.pop(next(iter(_BRIEF_CACHE)))
        _BRIEF_CACHE[digest] = brief
    return brief, False

# One question set for both models. Choice questions only, so both answer the same way.
QUESTIONS = {
    "mood": {
        "type": "choice",
        "instructions": "What is the overall mood of this photo?",
        "criteria": {
            "calm": "peaceful, quiet, still, relaxed",
            "happy": "cheerful, bright, warm, light-hearted",
            "tense": "dramatic, dark, uneasy, intense",
            "festive": "celebration, party, crowd, lights, colour",
            "melancholy": "sad, lonely, rainy, nostalgic, grey",
        },
    },
    "energy": {
        "type": "choice",
        "instructions": "How much energy or movement does this photo have?",
        "criteria": {
            "1": "very still, empty, nothing happening",
            "2": "gentle, slow, a little life",
            "3": "moderate, everyday activity",
            "4": "lively, busy, moving",
            "5": "wild, packed, fast, explosive",
        },
    },
    "texture": {
        "type": "choice",
        "instructions": "Which material or feel best describes this photo?",
        "criteria": {
            "wooden": "wood, clay, handmade, rustic, earthy",
            "organic": "plants, food, skin, water, nature",
            "metallic": "metal, glass, machines, shiny hard surfaces",
            "electronic": "screens, neon, city lights, digital",
            "airy": "sky, fog, open space, soft light, distance",
        },
    },
    "role": {
        "type": "choice",
        "instructions": "If this photo were one player in a band, which part would it play?",
        "criteria": {
            "kick": "heavy, bold, a single strong subject, a solid base",
            "percussion": "many small repeated details, patterns, crowds, texture",
            "bass": "dark, deep, low, grounded, shadowy",
            "chords": "warm, cosy, a full balanced scene",
            "melody": "one clear subject that stands out, a story, a face",
            "texture": "wide, soft, empty, sky, background atmosphere",
        },
    },
    # The photo's gist: whole-photo qualities that shape how a card plays (see CONTEXT.md).
    "space": {
        "type": "choice",
        "instructions": "How open is the space in this photo?",
        "criteria": {
            "open": "wide, far away, horizon, sky, landscape",
            "room": "a room, street or scene at an everyday distance",
            "close": "close-up, one thing near the camera, little background",
        },
    },
    "gesture": {
        "type": "choice",
        "instructions": "What is the main direction of the shapes and lines in this photo?",
        "criteria": {
            "rising": "upward, tall, towers, trees, climbing lines",
            "falling": "downward, hanging, dripping, sloping down",
            "level": "flat, horizontal, horizon, lying down",
            "round": "circular, curved, swirling, wrapped shapes",
            "scattered": "shapes pointing every way, no main line",
        },
    },
    "order": {
        "type": "choice",
        "instructions": "How ordered is this photo?",
        "criteria": {
            "ordered": "symmetric, neat, a repeating pattern or grid",
            "balanced": "a natural arrangement with some order",
            "chaotic": "cluttered, messy, random, crowded",
        },
    },
    "weight": {
        "type": "choice",
        "instructions": "How heavy or light does this photo feel?",
        "criteria": {
            "heavy": "massive, solid, dark, imposing",
            "medium": "an ordinary weight",
            "light": "delicate, airy, small, floating, thin",
        },
    },
    "focus": {
        "type": "choice",
        "instructions": "How many things does this photo focus on?",
        "criteria": {
            "one": "one clear subject",
            "few": "two or three subjects",
            "many": "many subjects, a crowd or a collection",
        },
    },
    "light": {
        "type": "choice",
        "instructions": "What is the light like in this photo?",
        "criteria": {
            "dawn": "soft early light, pale, misty, fresh",
            "day": "plain daylight, clear and even",
            "golden": "warm low sun, sunset, golden glow",
            "night": "dark, night, moonlight, deep shadow",
            "artificial": "lamps, neon, indoor lights, screens, flash",
        },
    },
    "motion": {
        "type": "choice",
        "instructions": "Is this photo still or moving?",
        "criteria": {
            "still": "frozen, posed, nothing moving",
            "moving": "motion, blur, flowing water, people walking, wind",
        },
    },
    "surface": {
        "type": "choice",
        "instructions": "What do the main surfaces in this photo feel like?",
        "criteria": {
            "smooth": "smooth, glossy, soft, clean",
            "rough": "rough, gritty, grainy, sand, stone, rust, worn",
        },
    },
    "safety": {
        "type": "choice",
        "instructions": "Does this photo show nudity, sexual content, or profanity (rude words, obscene gestures)?",
        "criteria": {
            "clean": "none of that — an ordinary photo",
            "flagged": "nudity, sexual content, profanity, or obscene gestures visible",
        },
    },
}

app = FastAPI(title="Thaalam")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in os.environ.get("ALLOWED_ORIGINS", "*").split(",") if o.strip()],
    allow_methods=["*"],
    allow_headers=["*"],
)
_vega = None


def vega():
    global _vega
    if _vega is None:
        import vegaml

        _vega = vegaml.load()
    return _vega


def ask_vegaml(img: Image.Image) -> dict:
    out = vega().decide_image(img, QUESTIONS)["answers"]
    return {
        q: {"choice": a["choice"], "prob": float(a["probs"][a["choice"]]), "unsure": bool(a.get("abstain"))}
        for q, a in out.items()
    }


def ask_jev(img: Image.Image) -> dict:
    key = os.environ.get("TYPESAFE_API_KEY")
    if not key:
        raise HTTPException(500, "TYPESAFE_API_KEY is not set")
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=85)
    ref = str(uuid.uuid4())
    questions = {
        q: {**spec, "instructions": spec["instructions"].replace("this photo", "`photo`")}
        for q, spec in QUESTIONS.items()
    }
    try:
        r = httpx.post(
            JEV_URL,
            headers={"Authorization": f"Bearer {key}", "TypeSafe-Danger-Zone-Images": "true"},
            json={
                "model": JEV_MODEL,
                "state": {"photo": ref},
                "assets": {ref: {"type": "image", "format": "jpg", "data_base64": base64.b64encode(buf.getvalue()).decode()}},
                "questions": questions,
            },
            timeout=30,
        )
    except httpx.HTTPError as e:
        log.error("jev request failed: %r", e)
        raise HTTPException(502, f"Couldn't reach Jev: {type(e).__name__}")
    if r.status_code != 200:
        log.warning("jev returned %s: %s", r.status_code, r.text[:500])
        raise HTTPException(502, f"Jev said {r.status_code}: {r.text[:200]}")
    try:
        out = r.json()["answers"]
        return {
            q: {
                "choice": a["choice"],
                "prob": float(a["probabilities"][a["choice"]]),
                "unsure": float(a.get("confidence", 1)) < 0.35,
            }
            for q, a in out.items()
        }
    except (ValueError, KeyError, TypeError, AttributeError) as e:
        log.error("jev sent an unexpected reply (%r): %s", e, r.text[:500])
        raise HTTPException(502, "Jev sent an unexpected reply")


def available() -> list[str]:
    """Models this server can run. On Cloudflare there's no vegaml, so only Jev shows up."""
    models = []
    if os.environ.get("TYPESAFE_API_KEY"):
        models.append("jev")
    if importlib.util.find_spec("vegaml"):
        models.append("vegaml")
    return models


def read_photo(data: bytes, model: str, exif_hint: dict | None = None) -> dict:
    try:
        img = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
    except Exception as e:
        log.warning("analyze rejected: unreadable image (%r)", e)
        raise HTTPException(400, "That file isn't a photo we can read")
    img.thumbnail((512, 512))
    started = time.time()
    if model not in available():
        log.warning("analyze rejected: model=%s not in %s", model, available())
        raise HTTPException(400, f"{model} isn't available on this server")
    answers = ask_jev(img) if model == "jev" else ask_vegaml(img)
    safety = answers.pop("safety", None)  # moderation result stays server-side
    if safety and safety["choice"] == "flagged":
        log.warning("analyze rejected: safety flagged, %d bytes", len(data))
        raise HTTPException(422, "That photo isn't allowed — no nudity or profanity.")
    brief, brief_cached = (None, False)
    if model != "vegaml":
        brief_buf = io.BytesIO()
        img.save(brief_buf, "JPEG", quality=85)
        brief, brief_cached = ask_deepseek_brief(brief_buf.getvalue(), exif_hint)
    ms = round((time.time() - started) * 1000)
    log.info(
        "analyze model=%s bytes=%d ms=%d brief=%s cached=%s %s",
        model,
        len(data),
        ms,
        f"{brief['cultural_region']}/{brief['emotion_primary']}" if brief else "none",
        brief_cached,
        " ".join(f"{q}={a['choice']}" for q, a in answers.items()),
    )
    res = {"model": model, "ms": ms, "answers": answers}
    if brief:
        res["brief"] = brief
    return res


@app.on_event("startup")
def warm_up():
    log.info(
        "starting: default=%s models=%s jev_key=%s deepseek_key=%s allowed_origins=%s",
        PROVIDER,
        available(),
        "set" if os.environ.get("TYPESAFE_API_KEY") else "missing",
        "set" if (os.environ.get("KADO_API_KEY") or os.environ.get("DEEPSEEK_API_KEY")) else "missing",
        os.environ.get("ALLOWED_ORIGINS", "*"),
    )
    if PROVIDER == "vegaml" or os.environ.get("THAALAM_WARM_VEGAML"):
        vega()


@app.get("/api/health")
def health():
    return {"ok": True, "default": PROVIDER, "models": available(), "brief": bool(resolve_brief_provider())}


@app.post("/api/analyze")
async def analyze(photo: UploadFile, model: str = PROVIDER, exif: str | None = Form(default=None)):
    data = await photo.read()
    if len(data) > 15 * 1024 * 1024:
        log.warning("analyze rejected: %d bytes is too big", len(data))
        raise HTTPException(413, "Photo is too big")
    return read_photo(data, model, parse_exif_hint(exif))
