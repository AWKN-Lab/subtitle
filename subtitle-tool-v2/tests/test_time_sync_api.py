"""Run from subtitle-tool-v2: python -m unittest discover -s tests -p test_time_sync_api.py."""
import unittest
from unittest.mock import patch

import httpx
import time_sync


class TimeSyncApiTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        provider = patch.object(time_sync.LLMConfig, "get_available_provider", return_value=None)
        provider.start()
        self.addCleanup(provider.stop)
        self.api = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=time_sync.app), base_url="http://test"
        )
        self.addAsyncCleanup(self.api.aclose)

    async def test_empty_batch(self):
        response = await self.api.post("/adapt-timing", json={"segments": []})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json(), {"success": True, "segments": [], "provider": "none"})

    async def test_single_caption_keeps_text_and_time(self):
        cue = {"id": "a", "start": 9, "end": 12, "duration": 3, "text": "保持原句"}
        response = await self.api.post("/adapt-timing", json={"segments": [cue]})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["segments"], [
            {**cue, "speed_factor": 1.0, "method": "original", "overflow": 0.0}
        ])

    async def test_two_captions_run_the_batch_in_order(self):
        cues = [
            {"id": "a", "start": 2, "end": 4, "duration": 2, "text": "第一条"},
            {"id": "b", "start": 6, "end": 8, "duration": 2, "text": "第二条"},
        ]
        response = await self.api.post("/adapt-timing", json={"segments": cues})
        self.assertEqual(response.status_code, 200, response.text)
        rows = response.json()["segments"]
        self.assertEqual([(r["id"], r["text"]) for r in rows], [("a", "第一条"), ("b", "第二条")])
        self.assertAlmostEqual(rows[0]["duration"], 2.4)
        self.assertEqual(rows[0]["method"], "original+padding")
        self.assertEqual(rows[1]["duration"], 2.0)

    async def test_offline_long_caption(self):
        cue = {"id": "l", "start": 1, "end": 2, "duration": 1, "text": "abcdefghijkl"}
        response = await self.api.post("/adapt-timing", json={"segments": [cue]})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["provider"], "none")
        self.assertEqual(response.json()["segments"][0]["text"], "abcdefgh")

    async def test_missing_duration_stays_invalid(self):
        cue = {"id": "x", "start": 0, "end": 1, "text": "缺少时长"}
        response = await self.api.post("/adapt-timing", json={"segments": [cue]})
        self.assertEqual(response.status_code, 422)
        self.assertIn(["body", "segments", 0, "duration"], [e["loc"] for e in response.json()["detail"]])

    async def test_missing_segments_stays_invalid(self):
        response = await self.api.post("/adapt-timing", json={})
        self.assertEqual(response.status_code, 422)

    async def test_effective_duration_preview(self):
        response = await self.api.post("/calculate-effective-durations", json=[
            {"start": 9, "end": 12, "duration": 3}
        ])
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["segments"][0]["effective_duration"], 3)

    async def test_metadata_without_provider(self):
        root = await self.api.get("/")
        health = await self.api.get("/health")
        self.assertEqual(root.status_code, 200)
        self.assertEqual(health.status_code, 200)
        self.assertEqual(root.json()["llm_provider"], "none")
        self.assertEqual(health.json()["status"], "degraded")
