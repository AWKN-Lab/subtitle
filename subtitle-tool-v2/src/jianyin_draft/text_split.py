import re
from typing import Any


def split_text_by_punctuation(
    text: str,
    max_chars: int = 8,
    min_chars: int = 2,
) -> list[str]:
    if not text or not text.strip():
        return []

    segments = re.split(r"[。！？；，,.!?;]", text)
    segments = [s.strip() for s in segments if s.strip()]

    if not segments:
        return [text]

    merged: list[str] = []
    temp = ""

    for segment in segments:
        if temp and len(temp) + len(segment) > max_chars:
            merged.append(temp)
            temp = segment
        else:
            temp = temp + segment if temp else segment

    if temp:
        merged.append(temp)

    for i in range(len(merged) - 1, 0, -1):
        if len(merged[i]) < min_chars:
            merged[i - 1] = merged[i - 1] + merged[i]
            merged.pop(i)

    return merged


def distribute_duration(
    segments: list[str],
    total_duration_us: int,
) -> list[int]:
    if not segments:
        return []

    punctuation_pattern = re.compile(r"[。！？；，,.!?;""''\"]")
    char_counts = [len(punctuation_pattern.sub("", s)) for s in segments]
    total_chars = sum(char_counts)

    if total_chars == 0:
        equal = total_duration_us // len(segments)
        return [equal] * len(segments)

    durations: list[int] = []
    allocated = 0

    for i, count in enumerate(char_counts):
        if i == len(char_counts) - 1:
            durations.append(total_duration_us - allocated)
        else:
            d = round(total_duration_us * count / total_chars)
            durations.append(d)
            allocated += d

    return durations


def split_text_with_timing(
    text: str,
    start_us: int,
    duration_us: int,
    max_chars: int = 8,
    min_chars: int = 2,
) -> list[dict[str, Any]]:
    segments = split_text_by_punctuation(text, max_chars, min_chars)

    if len(segments) <= 1:
        return [
            {
                "text": text,
                "start_us": start_us,
                "duration_us": duration_us,
            }
        ]

    durations = distribute_duration(segments, duration_us)

    result: list[dict[str, Any]] = []
    current_start = start_us

    for seg_text, seg_duration in zip(segments, durations):
        result.append(
            {
                "text": seg_text,
                "start_us": current_start,
                "duration_us": seg_duration,
            }
        )
        current_start += seg_duration

    return result
