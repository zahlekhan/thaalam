import json
import os
import unittest
from unittest.mock import MagicMock, patch

from server import app as server_app


class MusicalBriefTests(unittest.TestCase):
    def setUp(self):
        server_app._BRIEF_CACHE.clear()

    def test_validate_brief_valid_holi(self):
        brief = server_app.validate_brief(
            {
                "setting": "festival",
                "cultural_region": "south_asian",
                "musical_tradition": "North Indian Holi dhol & shehnai",
                "emotion_primary": "euphoric",
                "emotion_secondary": "joyful",
                "time_of_day": "day",
                "weather": "clear",
                "suggested_scale": "mixolydian",
                "meter_feel": "6/8",
                "energy_level": 5,
                "space_depth": "wide",
                "ambient_cue": "crowd",
            }
        )
        self.assertIsNotNone(brief)
        self.assertEqual(brief["cultural_region"], "south_asian")
        self.assertEqual(brief["energy_level"], 5)
        self.assertEqual(brief["meter_feel"], "6/8")

    def test_validate_brief_rejects_invalid_and_clamps(self):
        self.assertIsNone(server_app.validate_brief(None))
        self.assertIsNone(server_app.validate_brief({"cultural_region": "bad", "emotion_primary": "joyful"}))
        sanitized = server_app.validate_brief(
            {
                "cultural_region": "east_asian",
                "emotion_primary": "peaceful",
                "energy_level": -5,
                "suggested_scale": "invalid",
            }
        )
        self.assertEqual(sanitized["energy_level"], 1)
        self.assertEqual(sanitized["suggested_scale"], "major")

    def test_parse_exif_hint_strips_raw_coords(self):
        hint = server_app.parse_exif_hint(
            json.dumps(
                {
                    "hour": 6,
                    "time_of_day": "dawn",
                    "coarse_region": "south_asian",
                    "hemisphere": "north",
                    "lat": 9.93,
                    "lon": 76.26,
                }
            )
        )
        self.assertEqual(
            hint,
            {"hour": 6, "time_of_day": "dawn", "coarse_region": "south_asian", "hemisphere": "north"},
        )
        self.assertIsNone(server_app.parse_exif_hint("bad-json"))

    def test_ask_deepseek_brief_fallback_when_key_missing(self):
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("KADO_API_KEY", None)
            os.environ.pop("DEEPSEEK_API_KEY", None)
            with patch.object(server_app.httpx, "post") as mock_post:
                brief, cached = server_app.ask_deepseek_brief(b"fake-jpg")
                self.assertIsNone(brief)
                self.assertFalse(cached)
                mock_post.assert_not_called()

    def test_resolve_brief_provider_supports_kado(self):
        with patch.dict(os.environ, {"KADO_API_KEY": "kado-test"}, clear=False):
            os.environ.pop("KADO_BASE_URL", None)
            os.environ.pop("KADO_MODEL", None)
            self.assertEqual(
                server_app.resolve_brief_provider(),
                ("kado-test", "https://api.kado.so/v1", "kado"),
            )

    def test_ask_deepseek_brief_caches_by_photo_hash(self):
        fake_resp = MagicMock(status_code=200)
        fake_resp.json.return_value = {
            "choices": [
                {
                    "message": {
                        "content": json.dumps(
                            {
                                "setting": "festival",
                                "cultural_region": "south_asian",
                                "musical_tradition": "Holi dhol & shehnai",
                                "emotion_primary": "euphoric",
                                "time_of_day": "day",
                                "weather": "clear",
                                "suggested_scale": "mixolydian",
                                "meter_feel": "6/8",
                                "energy_level": 5,
                                "space_depth": "wide",
                                "ambient_cue": "crowd",
                            }
                        )
                    }
                }
            ]
        }
        with patch.dict(os.environ, {"DEEPSEEK_API_KEY": "test-key"}):
            with patch.object(server_app.httpx, "post", return_value=fake_resp) as mock_post:
                b1, c1 = server_app.ask_deepseek_brief(b"same-photo-bytes")
                b2, c2 = server_app.ask_deepseek_brief(b"same-photo-bytes")
                self.assertIsNotNone(b1)
                self.assertFalse(c1)
                self.assertTrue(c2)
                self.assertEqual(b1, b2)
                self.assertEqual(mock_post.call_count, 1)

    def test_vegaml_never_calls_deepseek(self):
        import io
        from PIL import Image

        buf = io.BytesIO()
        Image.new("RGB", (16, 16), (255, 0, 0)).save(buf, "JPEG")
        fake_answers = {"mood": {"choice": "calm", "prob": 0.9, "unsure": False}}
        with (
            patch.object(server_app, "available", return_value=["vegaml"]),
            patch.object(server_app, "ask_vegaml", return_value=dict(fake_answers)),
            patch.object(server_app, "ask_deepseek_brief") as mock_brief,
        ):
            res = server_app.read_photo(buf.getvalue(), "vegaml")
            self.assertEqual(res["model"], "vegaml")
            self.assertNotIn("brief", res)
            mock_brief.assert_not_called()


if __name__ == "__main__":
    unittest.main()
