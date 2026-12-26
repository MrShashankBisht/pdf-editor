"""Private object storage abstraction (local filesystem or S3-compatible)."""

from __future__ import annotations

import time
import uuid
from pathlib import Path
from typing import Optional

from fastapi import HTTPException

from app.core.config import get_settings


class StorageService:
    """Private document storage with path-traversal protection and cleanup."""

    def __init__(self, root: Optional[Path] = None) -> None:
        settings = get_settings()
        self.backend = settings.STORAGE_BACKEND.lower()
        self.root = (root or settings.storage_path).resolve()
        if self.backend == "local":
            for sub in ("originals", "working", "versions", "temp"):
                (self.root / sub).mkdir(parents=True, exist_ok=True)
        elif self.backend == "s3":
            import boto3

            self._s3 = boto3.client(
                "s3",
                endpoint_url=settings.S3_ENDPOINT_URL or None,
                aws_access_key_id=settings.S3_ACCESS_KEY_ID or None,
                aws_secret_access_key=settings.S3_SECRET_ACCESS_KEY or None,
                region_name=settings.S3_REGION,
            )
            self._bucket = settings.S3_BUCKET

    def _safe_local_path(self, key: str) -> Path:
        clean_key = key.lstrip("/").replace("..", "")
        candidate = (self.root / clean_key).resolve()
        if self.root not in candidate.parents and candidate != self.root:
            raise HTTPException(status_code=400, detail="Invalid storage key")
        candidate.parent.mkdir(parents=True, exist_ok=True)
        return candidate

    def make_key(self, namespace: str, doc_id: str, ext: str = "pdf") -> str:
        safe_ns = "".join(c for c in namespace if c.isalnum() or c in ("_", "-"))
        return f"{safe_ns}/{doc_id}/{uuid.uuid4().hex}.{ext}"

    def put_bytes(self, key: str, data: bytes) -> str:
        if self.backend == "s3":
            self._s3.put_object(Bucket=self._bucket, Key=key, Body=data)
            return key
        path = self._safe_local_path(key)
        path.write_bytes(data)
        return key

    def get_bytes(self, key: str) -> bytes:
        if self.backend == "s3":
            resp = self._s3.get_object(Bucket=self._bucket, Key=key)
            return resp["Body"].read()
        path = self._safe_local_path(key)
        if not path.is_file():
            raise HTTPException(status_code=404, detail="Stored document artifact not found")
        return path.read_bytes()

    def delete_key(self, key: str) -> None:
        if not key:
            return
        if self.backend == "s3":
            self._s3.delete_object(Bucket=self._bucket, Key=key)
            return
        path = self._safe_local_path(key)
        if path.is_file():
            path.unlink(missing_ok=True)

    def cleanup_expired_temp_files(self, ttl_hours: int = 24) -> int:
        if self.backend != "local":
            return 0
        temp_dir = self.root / "temp"
        if not temp_dir.exists():
            return 0
        cutoff = time.time() - ttl_hours * 3600
        removed = 0
        for item in temp_dir.rglob("*"):
            if item.is_file() and item.stat().st_mtime < cutoff:
                item.unlink(missing_ok=True)
                removed += 1
        return removed


def get_storage() -> StorageService:
    return StorageService()
