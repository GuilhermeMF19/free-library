from dataclasses import dataclass
from datetime import UTC, datetime, timedelta


@dataclass(frozen=True)
class Sm2Result:
    """Computed next state for an SM-2 spaced-repetition card."""

    ease_factor: float
    interval_days: int
    repetitions: int
    next_review_at: datetime


def calculate_next_sm2(
    ease_factor: float,
    interval_days: int,
    repetitions: int,
    quality: int,
    now: datetime | None = None,
) -> Sm2Result:
    """Compute the next SM-2 ease factor, interval, repetitions, and review timestamp."""
    if not 0 <= quality <= 5:
        raise ValueError("quality must be between 0 and 5")

    current = now or datetime.now(UTC)

    if quality < 3:
        new_repetitions = 0
        new_interval = 1
    else:
        if repetitions == 0:
            new_interval = 1
        elif repetitions == 1:
            new_interval = 6
        else:
            new_interval = max(1, round(interval_days * ease_factor))
        new_repetitions = repetitions + 1

    new_ef = ease_factor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02))
    new_ef = round(max(1.3, new_ef), 4)

    return Sm2Result(
        ease_factor=new_ef,
        interval_days=new_interval,
        repetitions=new_repetitions,
        next_review_at=current + timedelta(days=new_interval),
    )
