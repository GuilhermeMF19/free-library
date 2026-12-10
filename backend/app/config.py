from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    database_url: str = "postgresql+asyncpg://library:library@localhost:5432/library"
    jwt_secret: str = "dev-secret-key-change-in-production!"
    embedding_provider: str = "fastembed"
    embedding_model: str = "intfloat/multilingual-e5-small"
    allow_demo_plan_switch: bool = False
    max_upload_bytes: int = 10_485_760
    uploads_dir: str = "/app/uploads"

    # Free LLM settings (on-demand local GGUF or OpenAI-compatible free endpoint)
    llm_provider: str = "local_gguf"
    llm_model_path: str = "/app/llm_models/Qwen2.5-0.5B-Instruct-Q4_K_M.gguf"
    llm_idle_unload_seconds: int = 300
    llm_base_url: str | None = None
    llm_api_key: str | None = None
    llm_model_name: str = "qwen2.5:0.5b"

    # Optional free SMTP email reminders
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_user: str | None = None
    smtp_password: str | None = None
    smtp_from: str | None = None
    frontend_url: str = "http://localhost"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
