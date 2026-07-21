from .constants import MICROSECONDS_PER_SECOND


def sec_to_us(seconds: float) -> int:
    return int(seconds * MICROSECONDS_PER_SECOND)


def us_to_sec(microseconds: int) -> float:
    return microseconds / MICROSECONDS_PER_SECOND


def make_source_timerange(duration_us: int, start_us: int = 0) -> dict:
    return {"duration": duration_us, "start": start_us}


def make_target_timerange(duration_us: int, start_us: int) -> dict:
    return {"duration": duration_us, "start": start_us}
