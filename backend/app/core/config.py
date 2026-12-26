"""Application configuration powered by Pydantic Settings."""

from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Typed application settings loaded from environment variables."""

    APP_NAME: str = "PDF Editor"
    APP_ENV: str = "development"
    DEBUG: bool = False
    SECRET_KEY: str = "dev-only-insecure-secret-key-replace-in-production-64chars"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 10080  # 7 days

    BASE_PATH: str = "/pdfeditor"
    API_PREFIX: str = "/api/v1"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173,https://shashankbisht.com"

    DATABASE_URL: str = "sqlite+aiosqlite:///./storage/pdfeditor.db"

    STORAGE_BACKEND: str = "local"  # "local" or "s3"
    STORAGE_ROOT: str = "./storage"
    MAX_UPLOAD_SIZE_MB: int = 100
    TEMP_FILE_TTL_HOURS: int = 24

    S3_ENDPOINT_URL: str = ""
    S3_BUCKET: str = ""
    S3_ACCESS_KEY_ID: str = ""
    S3_SECRET_ACCESS_KEY: str = ""
    S3_REGION: str = "us-east-1"

    RATE_LIMIT_REQUESTS: int = 240
    RATE_LIMIT_WINDOW_SECONDS: int = 60

    ADMIN_USERNAME: str = "shashankbisht"
    ADMIN_PASSWORD: str = "shashank9868b"
    ADMIN_TOKEN_EXPIRE_MINUTES: int = 720

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def max_upload_bytes(self) -> int:
        return self.MAX_UPLOAD_SIZE_MB * 1024 * 1024

    @property
    def storage_path(self) -> Path:
        return Path(self.STORAGE_ROOT).resolve()


@lru_cache
def get_settings() -> Settings:
    return Settings()
