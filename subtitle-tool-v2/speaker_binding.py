"""
Speaker-Subtitle Binding Module
基于 pyvideotrans 的 overlap 算法实现说话人与字幕的绑定

核心算法：
1. 遍历每个字幕 segment
2. 对每个说话人 diarization 片段计算 overlap
3. 累加每个 speaker 的 overlap 时长
4. 选择 overlap 最大的 speaker 作为该字幕的归属
"""

from typing import List, Dict, Tuple, Optional
from dataclasses import dataclass

@dataclass
class SubtitleSegment:
    """字幕段"""
    id: int
    start: float
    end: float
    text: str

@dataclass
class DiarizationSegment:
    """说话人识别段"""
    start: float
    end: float
    speaker: str

@dataclass
class BoundSegment:
    """绑定后的字幕段（含 speaker）"""
    id: int
    start: float
    end: float
    text: str
    speaker: str
    overlap_ratio: float = 0.0

def calculate_overlap(s1_start: float, s1_end: float, s2_start: float, s2_end: float) -> float:
    """
    计算两个时间段的重叠部分

    基于 pyvideotrans prepare_audio.py 的 overlap 计算逻辑
    """
    overlap_start = max(s1_start, s2_start)
    overlap_end = min(s1_end, s2_end)
    overlap = max(0, overlap_end - overlap_start)
    return overlap

def bind_speakers_to_subtitles(
    subtitles: List[SubtitleSegment],
    diarizations: List[DiarizationSegment]
) -> List[BoundSegment]:
    """
    将说话人绑定到字幕段

    算法（基于 pyvideotrans overlap 算法）：
    1. 对每个字幕，计算与所有 diarization 段的 overlap
    2. 累加每个 speaker 的 overlap 时长
    3. 选择 overlap 最大的 speaker

    Args:
        subtitles: 字幕段列表
        diarizations: 说话人识别段列表（来自 pyannote.audio）

    Returns:
        绑定后的字幕段列表
    """
    if not subtitles:
        return []

    if not diarizations:
        # 没有说话人识别结果，默认全部为 SPEAKER_00
        return [
            BoundSegment(
                id=sub.id,
                start=sub.start,
                end=sub.end,
                text=sub.text,
                speaker="SPEAKER_00",
                overlap_ratio=0.0
            )
            for sub in subtitles
        ]

    bound_segments = []

    for sub in subtitles:
        s_start, s_end = sub.start, sub.end
        s_duration = s_end - s_start

        if s_duration <= 0:
            bound_segments.append(BoundSegment(
                id=sub.id,
                start=sub.start,
                end=sub.end,
                text=sub.text,
                speaker="SPEAKER_00",
                overlap_ratio=0.0
            ))
            continue

        # 计算每个 speaker 的 overlap
        overlaps = {}  # speaker -> total overlap (sum if multiple segments)

        for dia in diarizations:
            if dia.start >= dia.end:
                continue

            d_start, d_end = dia.start, dia.end

            # 计算 overlap
            overlap = calculate_overlap(s_start, s_end, d_start, d_end)

            if overlap > 0:
                if dia.speaker in overlaps:
                    overlaps[dia.speaker] += overlap
                else:
                    overlaps[dia.speaker] = overlap

        if not overlaps:
            # 没有 overlap，默认 SPEAKER_00
            bound_segments.append(BoundSegment(
                id=sub.id,
                start=sub.start,
                end=sub.end,
                text=sub.text,
                speaker="SPEAKER_00",
                overlap_ratio=0.0
            ))
            continue

        # 多 speaker 情况：选择 overlap 最大的
        num_unique_speakers = len(overlaps)
        max_overlap = max(overlaps.values())
        best_speaker = max(overlaps, key=overlaps.get)

        if num_unique_speakers > 1:
            # 多个 speaker，选择 overlap 最大的
            bound_segments.append(BoundSegment(
                id=sub.id,
                start=sub.start,
                end=sub.end,
                text=sub.text,
                speaker=best_speaker,
                overlap_ratio=max_overlap / s_duration
            ))
        else:
            # 单个 speaker，检查阈值（>20% duration）
            if max_overlap > 0.2 * s_duration:
                bound_segments.append(BoundSegment(
                    id=sub.id,
                    start=sub.start,
                    end=sub.end,
                    text=sub.text,
                    speaker=best_speaker,
                    overlap_ratio=max_overlap / s_duration
                ))
            else:
                # overlap 太小，降级为 SPEAKER_00
                bound_segments.append(BoundSegment(
                    id=sub.id,
                    start=sub.start,
                    end=sub.end,
                    text=sub.text,
                    speaker="SPEAKER_00",
                    overlap_ratio=max_overlap / s_duration
                ))

    return bound_segments

def group_segments_by_speaker(bound_segments: List[BoundSegment]) -> Dict[str, List[BoundSegment]]:
    """
    将绑定后的字幕按 speaker 分组

    用于后续分别为每个 speaker 生成 TTS
    """
    groups = {}
    for seg in bound_segments:
        if seg.speaker not in groups:
            groups[seg.speaker] = []
        groups[seg.speaker].append(seg)

    # 按 start 时间排序
    for speaker in groups:
        groups[speaker].sort(key=lambda x: x.start)

    return groups

def get_speaker_statistics(bound_segments: List[BoundSegment]) -> Dict[str, Dict]:
    """
    获取说话人统计信息

    Returns:
        speaker -> {count, total_duration, total_text_len}
    """
    stats = {}

    for seg in bound_segments:
        if seg.speaker not in stats:
            stats[seg.speaker] = {
                "count": 0,
                "total_duration": 0.0,
                "total_text_len": 0,
                "first_start": seg.start,
                "last_end": seg.end
            }

        stats[seg.speaker]["count"] += 1
        stats[seg.speaker]["total_duration"] += (seg.end - seg.start)
        stats[seg.speaker]["total_text_len"] += len(seg.text)
        stats[seg.speaker]["last_end"] = max(stats[seg.speaker]["last_end"], seg.end)

    return stats

def reencode_speaker_labels(bound_segments: List[BoundSegment]) -> List[BoundSegment]:
    """
    重新编码 speaker 标签为标准的 SPEAKER_XX 格式

    如果原始标签是 pyannote 的原始格式（如 SPEAKER_00, SPEAKER_01），保持不变
    如果有其他格式，进行标准化
    """
    # 获取所有唯一的 speaker
    unique_speakers = sorted(set(seg.speaker for seg in bound_segments))

    # 创建映射
    speaker_mapping = {
        old: f"SPEAKER_{i:02d}"
        for i, old in enumerate(unique_speakers)
    }

    # 应用映射
    for seg in bound_segments:
        seg.speaker = speaker_mapping.get(seg.speaker, seg.speaker)

    return bound_segments

def format_as_srt(bound_segments: List[BoundSegment]) -> str:
    """
    将绑定后的字幕格式化为 SRT 格式（带 speaker 标签）
    """
    lines = []
    for i, seg in enumerate(bound_segments, 1):
        start_ts = format_timestamp(seg.start)
        end_ts = format_timestamp(seg.end)
        # 在字幕文本前添加 speaker 标签
        lines.append(f"{i}")
        lines.append(f"{start_ts} --> {end_ts}")
        lines.append(f"[{seg.speaker}]{seg.text}")
        lines.append("")
    return "\n".join(lines)

def format_timestamp(seconds: float) -> str:
    """将秒数格式化为 SRT 时间戳格式 (HH:MM:SS,mmm)"""
    hours = int(seconds // 3600)
    minutes = int((seconds % 3600) // 60)
    secs = int(seconds % 60)
    millis = int((seconds % 1) * 1000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{millis:03d}"

# 测试
if __name__ == "__main__":
    # 测试数据
    subtitles = [
        SubtitleSegment(id=1, start=0.0, end=5.0, text="Hello, how are you?"),
        SubtitleSegment(id=2, start=5.5, end=10.0, text="I'm fine, thank you."),
        SubtitleSegment(id=3, start=10.5, end=15.0, text="What about you?"),
        SubtitleSegment(id=4, start=15.5, end=20.0, text="I'm doing great!"),
    ]

    diarizations = [
        DiarizationSegment(start=0.0, end=5.0, speaker="SPEAKER_00"),
        DiarizationSegment(start=5.5, end=10.0, speaker="SPEAKER_01"),
        DiarizationSegment(start=10.5, end=15.0, speaker="SPEAKER_00"),
        DiarizationSegment(start=15.5, end=20.0, speaker="SPEAKER_01"),
    ]

    # 执行绑定
    bound = bind_speakers_to_subtitles(subtitles, diarizations)

    # 输出结果
    for seg in bound:
        print(f"Subtitle {seg.id}: [{seg.speaker}] {seg.text} ({seg.start:.1f}-{seg.end:.1f})")

    # 按 speaker 分组
    groups = group_segments_by_speaker(bound)
    print(f"\nSpeaker 统计:")
    for speaker, segs in groups.items():
        print(f"  {speaker}: {len(segs)} segments")