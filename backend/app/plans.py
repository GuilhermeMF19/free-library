from dataclasses import dataclass


@dataclass(frozen=True)
class PlanLimits:
    """Quota limits enforced by the backend for a Freemium plan tier."""

    max_books: int
    max_bookcases: int
    max_shelves: int
    max_furniture_items: int
    max_themes: int
    allowed_themes: frozenset[str]
    max_study_cards: int
    max_daily_ai_messages: int


PLAN_LIMITS: dict[str, PlanLimits] = {
    "free": PlanLimits(
        max_books=15,
        max_bookcases=1,
        max_shelves=4,
        max_furniture_items=2,
        max_themes=1,
        allowed_themes=frozenset({"nogueira_classica"}),
        max_study_cards=50,
        max_daily_ai_messages=15,
    ),
    "premium": PlanLimits(
        max_books=300,
        max_bookcases=4,
        max_shelves=16,
        max_furniture_items=99,
        max_themes=5,
        allowed_themes=frozenset(
            {
                "nogueira_classica",
                "estudio_carvalho",
                "biblioteca_noturna",
                "jardim_botanico",
                "atelier_minimalista",
            }
        ),
        max_study_cards=1000,
        max_daily_ai_messages=150,
    ),
}


def get_plan_limits(plan_tier: str) -> PlanLimits:
    """Return the PlanLimits configuration for a given plan tier."""
    return PLAN_LIMITS.get(plan_tier, PLAN_LIMITS["free"])


class PlanLimitExceededError(Exception):
    """Raised when an operation exceeds the user's Freemium plan quota."""

    def __init__(self, resource: str, limit: int, current_plan: str) -> None:
        self.resource = resource
        self.limit = limit
        self.current_plan = current_plan
        super().__init__(
            f"Plan limit reached for {resource} (limit={limit}, plan={current_plan})"
        )
