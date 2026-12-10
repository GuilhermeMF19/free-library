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

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
