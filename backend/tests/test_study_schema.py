from app.config import Settings
from app.models import Base
from app.plans import PLAN_LIMITS


def test_study_tables_exist_in_metadata() -> None:
    """Verify all 4 Second Brain study tables are registered in SQLAlchemy metadata."""
    tables = Base.metadata.tables
    assert "pomodoro_sessions" in tables
    assert "study_cards" in tables
    assert "study_review_logs" in tables
    assert "user_study_preferences" in tables

    study_cards_cols = set(tables["study_cards"].columns.keys())
    assert {
        "id",
        "user_id",
        "book_id",
        "heading_context",
        "prompt",
        "answer",
        "card_type",
        "ease_factor",
        "interval_days",
        "repetitions",
        "next_review_at",
        "last_reviewed_at",
        "created_at",
    }.issubset(study_cards_cols)


def test_plan_limits_include_study_and_ai_quotas() -> None:
    """Verify Free and Premium plans define max_study_cards and max_daily_ai_messages."""
    free = PLAN_LIMITS["free"]
    premium = PLAN_LIMITS["premium"]

    assert free.max_study_cards == 50
    assert premium.max_study_cards == 1000
    assert free.max_daily_ai_messages == 15
    assert premium.max_daily_ai_messages == 150


def test_settings_include_llm_and_smtp_defaults() -> None:
    """Verify Settings exposes LLM and SMTP configuration fields with safe defaults."""
    settings = Settings()
    assert settings.llm_provider in {"local_gguf", "openai_compatible", "mock"}
    assert settings.llm_idle_unload_seconds == 300
    assert settings.smtp_port == 587
    assert settings.smtp_host is None or isinstance(settings.smtp_host, str)
