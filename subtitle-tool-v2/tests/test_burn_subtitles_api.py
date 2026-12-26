"""Integration tests for the recovery backend. Requires FFmpeg with libass."""
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
import unittest

from fastapi.testclient import TestClient

import backend_api


SRT = "1\n00:00:00,500 --> 00:00:01,500\nBurn test\n"


def ffmpeg(*args):
    return subprocess.check_output(["ffmpeg", "-v", "error", "-nostdin", *args])


class BurnSubtitleTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        uploads = cls.enterClassContext(TemporaryDirectory(dir=backend_api.UPLOAD_DIR))
        output = cls.enterClassContext(TemporaryDirectory(dir=backend_api.OUTPUT_DIR))
        cls.clip = Path(uploads) / "clip.mp4"
        cls.output = Path(output)
        cls.client = cls.enterClassContext(TestClient(backend_api.app))
        ffmpeg("-f", "lavfi", "-i", "color=black:size=320x180:rate=10:duration=2",
               "-c:v", "mpeg4", cls.clip)

    def burn(self, source, srt=SRT, target=None):
        if target is None:
            target = self.output / f"{self._testMethodName}.mp4"
        return self.client.post("/api/burn-subtitles", json={
            "video_path": str(source), "subtitle_content": srt, "output_path": str(target),
        })

    def assert_burned(self, response):
        self.assertEqual(response.status_code, 200, response.text)
        path = Path(response.json()["output_path"])
        for moment, has_subtitle in [("0.2", False), ("0.9", True), ("1.7", False)]:
            frame = ffmpeg("-ss", moment, "-i", path, "-frames:v", "1",
                           "-f", "rawvideo", "-pix_fmt", "gray", "-")
            self.assertEqual(len(frame), 320 * 180)
            self.assertEqual(max(frame) > 50, has_subtitle, f"frame at {moment}s")

    def test_burn_from_output(self):
        # Use a unique upload name because replace-audio names its output after the video.
        stem = self.clip.parent.name
        source = backend_api.OUTPUT_DIR / f"{stem}_dubbed.mp4"
        self.addCleanup(source.unlink, missing_ok=True)
        silence = self.clip.with_suffix(".wav")
        ffmpeg("-f", "lavfi", "-i", "anullsrc=r=16000:cl=mono", "-t", "2", silence)
        with self.clip.open("rb") as video, silence.open("rb") as audio:
            produced = self.client.post("/api/replace-audio", files={
                "video": (f"{stem}.mp4", video, "video/mp4"),
                "audio": ("silence.wav", audio, "audio/wav"),
            })
        self.assertEqual(produced.status_code, 200, produced.text)
        self.assertEqual(produced.json()["output_path"], f"/output/{source.name}")
        self.assert_burned(self.burn(source))

    def test_burn_from_uploads(self):
        self.assert_burned(self.burn(self.clip))

    def test_missing_video_in_output(self):
        self.assertEqual(self.burn(self.output / "missing.mp4").status_code, 404)

    def test_video_outside_both_directories(self):
        with TemporaryDirectory() as directory:
            source = Path(directory) / "clip.mp4"
            shutil.copyfile(self.clip, source)
            self.assertEqual(self.burn(source).status_code, 400)

    def test_empty_subtitles(self):
        self.assertEqual(self.burn(self.clip, srt="").status_code, 422)

    def test_destination_must_be_in_output(self):
        target = self.clip.with_name("result.mp4")
        self.assertEqual(self.burn(self.clip, target=target).status_code, 400)
        self.assertFalse(target.exists())
