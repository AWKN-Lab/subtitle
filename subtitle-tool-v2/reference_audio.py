"""
Speaker Reference Audio Extractor
基于 SoniTranslate 的最佳实践，为每个 speaker 自动提取 7-12 秒参考音频

核心策略：
1. 跳过前 4 个 segment（去除开头不稳定部分）
2. 寻找 7-12 秒的稳定 segment
3. 加 1 秒 buffer 避免首尾不稳定
4. 使用 FFmpeg 截取音频
"""

import os
import subprocess
from pathlib import Path
from typing import List, Dict, Optional, Tuple
from dataclasses import dataclass
import soundfile as sf
import numpy as np

@dataclass
class SpeakerRefResult:
    """Speaker 参考音频提取结果"""
    speaker: str
    audio_path: str
    duration: float
    start_time: float
    end_time: float
    source_segment_id: int

class ReferenceAudioExtractor:
    """
    Speaker 参考音频提取器

    基于 SoniTranslate 的策略：
    - 跳过前 4 个 segment
    - 选择 7-12 秒的稳定段
    - 加 1 秒 buffer
    """

    # 配置
    MIN_SKIP_SEGMENTS = 4  # 跳过前 N 个 segment
    TARGET_DURATION_MIN = 7.0  # 目标时长最小值（秒）
    TARGET_DURATION_MAX = 12.0  # 目标时长最大值（秒）
    BUFFER_SECONDS = 1.0  # 首尾 buffer（秒）
    TARGET_SAMPLE_RATE = 22050  # XTTS 需要的采样率

    def __init__(self, output_dir: str = "references"):
        self.output_dir = Path(output_dir)
        self.output_dir.mkdir(parents=True, exist_ok=True)

    def extract_reference_audio(
        self,
        audio_path: str,
        segments: List[Dict],
        speaker: str
    ) -> Optional[SpeakerRefResult]:
        """
        为指定 speaker 提取参考音频

        Args:
            audio_path: 原始音频文件路径
            segments: 该 speaker 的所有 segment，格式 [{start, end, text}, ...]
            speaker: speaker 名称 (如 SPEAKER_00)

        Returns:
            SpeakerRefResult 或 None（如果无法提取）
        """
        if not segments:
            print(f"[RefAudio] No segments for {speaker}, cannot extract reference")
            return None

        # 按 start 时间排序
        sorted_segments = sorted(segments, key=lambda x: x.get("start", 0))

        # 跳过前 MIN_SKIP_SEGMENTS 个
        candidates = sorted_segments[self.MIN_SKIP_SEGMENTS:] if len(sorted_segments) > self.MIN_SKIP_SEGMENTS else sorted_segments

        if not candidates:
            # 如果 segment 数量不足，使用可用的 segment
            candidates = sorted_segments

        # 寻找 7-12 秒的段
        best_segment = None
        best_duration_diff = float('inf')

        for seg in candidates:
            start = seg.get("start", 0)
            end = seg.get("end", 0)
            duration = end - start

            # 扩展范围到 5-15 秒（如果没找到严格的 7-12）
            if self.TARGET_DURATION_MIN <= duration <= self.TARGET_DURATION_MAX:
                best_segment = seg
                break
            elif 5.0 <= duration <= 15.0:
                # 放宽范围，选择接近目标的
                target_mid = (self.TARGET_DURATION_MIN + self.TARGET_DURATION_MAX) / 2
                duration_diff = abs(duration - target_mid)
                if best_segment is None or duration_diff < best_duration_diff:
                    best_segment = seg
                    best_duration_diff = duration_diff

        if best_segment is None:
            print(f"[RefAudio] No suitable segment found for {speaker}")
            return None

        # 计算带 buffer 的时间范围
        start_time = best_segment.get("start", 0)
        end_time = best_segment.get("end", 0)
        duration = end_time - start_time

        # 加 buffer（但不超过音频边界）
        ref_start = max(0, start_time + self.BUFFER_SECONDS)
        ref_end = end_time - self.BUFFER_SECONDS
        ref_duration = ref_end - ref_start

        # 确保时长在合理范围
        if ref_duration < 5.0:
            ref_start = start_time
            ref_end = end_time
            ref_duration = end_time - start_time

        # 生成输出文件名
        safe_speaker_name = speaker.replace(" ", "_").replace("/", "_")
        output_path = self.output_dir / f"ref_{safe_speaker_name}.wav"

        # 使用 FFmpeg 截取音频
        success = self._extract_audio_segment(
            audio_path,
            str(output_path),
            ref_start,
            ref_end
        )

        if not success:
            print(f"[RefAudio] FFmpeg extraction failed for {speaker}")
            return None

        # 验证输出文件
        if not output_path.exists():
            print(f"[RefAudio] Output file not created for {speaker}")
            return None

        # 获取实际时长
        try:
            audio_data, sr = sf.read(str(output_path))
            actual_duration = len(audio_data) / sr
        except Exception as e:
            print(f"[RefAudio] Error reading output audio: {e}")
            actual_duration = ref_duration

        print(f"[RefAudio] Extracted reference for {speaker}: {output_path} ({actual_duration:.1f}s)")

        return SpeakerRefResult(
            speaker=speaker,
            audio_path=str(output_path),
            duration=actual_duration,
            start_time=ref_start,
            end_time=ref_end,
            source_segment_id=best_segment.get("id", 0)
        )

    def _extract_audio_segment(
        self,
        input_path: str,
        output_path: str,
        start_time: float,
        end_time: float
    ) -> bool:
        """
        使用 FFmpeg 截取音频片段

        基于 SoniTranslate 的实现
        """
        duration = end_time - start_time

        cmd = [
            "ffmpeg", "-y",
            "-ss", str(start_time),
            "-i", input_path,
            "-t", str(duration),
            "-vn",  # 不要视频
            "-acodec", "pcm_s16le",  # WAV 格式
            "-ar", str(self.TARGET_SAMPLE_RATE),  # 22050 Hz
            "-ac", "1",  # 单声道
            output_path
        ]

        try:
            result = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=60
            )

            if result.returncode != 0:
                print(f"[RefAudio] FFmpeg error: {result.stderr}")
                return False

            return True

        except subprocess.TimeoutExpired:
            print(f"[RefAudio] FFmpeg timeout for {input_path}")
            return False
        except FileNotFoundError:
            print("[RefAudio] FFmpeg not found. Please install ffmpeg.")
            return False

    def extract_all_speakers(
        self,
        audio_path: str,
        bound_segments: List[Dict]
    ) -> Dict[str, SpeakerRefResult]:
        """
        为所有 speaker 提取参考音频

        Args:
            audio_path: 原始音频文件路径
            bound_segments: 绑定后的字幕段列表，格式 [{speaker, start, end, text, ...}, ...]

        Returns:
            speaker -> SpeakerRefResult 的映射
        """
        # 按 speaker 分组
        speaker_segments = {}

        for seg in bound_segments:
            speaker = seg.get("speaker", "SPEAKER_00")
            if speaker not in speaker_segments:
                speaker_segments[speaker] = []
            speaker_segments[speaker].append({
                "start": seg.get("start", 0),
                "end": seg.get("end", 0),
                "text": seg.get("text", ""),
                "id": seg.get("id", 0)
            })

        # 为每个 speaker 提取参考音频
        results = {}

        for speaker, segments in speaker_segments.items():
            result = self.extract_reference_audio(audio_path, segments, speaker)
            if result:
                results[speaker] = result

        return results

    def get_reference_audio_info(self, speaker: str) -> Optional[str]:
        """获取指定 speaker 的参考音频路径"""
        safe_speaker_name = speaker.replace(" ", "_").replace("/", "_")
        path = self.output_dir / f"ref_{safe_speaker_name}.wav"
        return str(path) if path.exists() else None


def create_reference_audio_for_clone(
    original_audio_path: str,
    segments: List[Dict],
    speaker: str,
    output_dir: str = "references"
) -> Optional[str]:
    """
    便捷函数：为克隆创建参考音频

    Args:
        original_audio_path: 原始音频路径
        segments: speaker 的 segment 列表
        speaker: speaker 名称
        output_dir: 输出目录

    Returns:
        参考音频文件路径或 None
    """
    extractor = ReferenceAudioExtractor(output_dir=output_dir)
    result = extractor.extract_reference_audio(original_audio_path, segments, speaker)
    return result.audio_path if result else None


# 测试
if __name__ == "__main__":
    # 测试数据
    segments = [
        {"id": 1, "start": 0.0, "end": 5.0, "text": "Hello", "speaker": "SPEAKER_00"},
        {"id": 2, "start": 5.5, "end": 10.0, "text": "World", "speaker": "SPEAKER_00"},
        {"id": 3, "start": 10.5, "end": 15.0, "text": "Test", "speaker": "SPEAKER_00"},
        {"id": 4, "start": 15.5, "end": 20.0, "text": "Audio", "speaker": "SPEAKER_00"},
        {"id": 5, "start": 20.5, "end": 28.0, "text": "This is a longer segment", "speaker": "SPEAKER_00"},
    ]

    extractor = ReferenceAudioExtractor(output_dir="test_ref_output")

    # 注意：需要实际的音频文件才能测试
    # result = extractor.extract_reference_audio("test.wav", segments, "SPEAKER_00")
    # print(f"Result: {result}")

    print("[RefAudio] ReferenceAudioExtractor initialized")
    print(f"  - Skip first {extractor.MIN_SKIP_SEGMENTS} segments")
    print(f"  - Target duration: {extractor.TARGET_DURATION_MIN}-{extractor.TARGET_DURATION_MAX}s")
    print(f"  - Buffer: {extractor.BUFFER_SECONDS}s")