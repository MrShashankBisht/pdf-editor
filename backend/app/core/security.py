"""Security utilities: password hashing, JWT tokens, file validation, rate limiting."""

from __future__ import annotations

import io
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from typing import Any, Deque, Dict, Optional, Tuple

import bcrypt
import jwt
import pikepdf
import pymupdf as fitz
from fastapi import HTTPException, Request, status
from PIL import Image

from app.core.config import get_settings

# Guard against decompression bombs
Image.MAX_IMAGE_PIXELS = 80_000_000

ALGORITHM = "HS256"

ALLOWED_IMAGE_FORMATS = {"PNG", "JPEG", "WEBP"}


class PDFValidationError(Exception):
    """Raised when an uploaded PDF fails structural or security checks."""

    def __init__(self, message: str, code: str = "INVALID_PDF", status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code


def hash_password(password: str) -> str:
    """Hash a plaintext password using bcrypt."""
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored bcrypt hash."""
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except Exception:
        return False


def create_access_token(
    subject: str,
    extra: Optional[Dict[str, Any]] = None,
    expires_minutes: Optional[int] = None,
) -> str:
    """Create a signed JWT access token."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    ttl = expires_minutes or settings.ACCESS_TOKEN_EXPIRE_MINUTES
    payload: Dict[str, Any] = {
        "sub": subject,
        "iat": now,
        "exp": now + timedelta(minutes=ttl),
    }
    if extra:
        payload.update(extra)
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=ALGORITHM)


def decode_access_token(token: str) -> Dict[str, Any]:
    """Decode and validate a JWT token."""
    settings = get_settings()
    try:
        return jwt.decode(token, settings.SECRET_KEY, algorithms=[ALGORITHM])
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session token expired",
        ) from exc
    except jwt.InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token",
        ) from exc


def validate_pdf_bytes(
    data: bytes,
    password: Optional[str] = None,
    max_bytes: Optional[int] = None,
) -> Tuple[int, bool, Dict[str, Any]]:
    """
    Validate raw uploaded bytes as a genuine, readable PDF document.

    Never trusts client-supplied filenames or MIME types.
    Returns (page_count, was_encrypted, security_report).
    """
    settings = get_settings()
    limit = max_bytes or settings.max_upload_bytes

    if not data:
        raise PDFValidationError("Uploaded file is empty.", code="EMPTY_FILE")
    if len(data) > limit:
        raise PDFValidationError(
            f"File exceeds maximum allowed size of {settings.MAX_UPLOAD_SIZE_MB} MB.",
            code="FILE_TOO_LARGE",
            status_code=413,
        )

    # Check %PDF- magic bytes within first 1024 bytes (per PDF spec)
    header_window = data[:1024]
    if b"%PDF-" not in header_window:
        raise PDFValidationError(
            "Invalid file signature. Only genuine PDF documents are supported.",
            code="INVALID_SIGNATURE",
        )

    was_encrypted = False
    has_javascript = False
    has_embedded_files = False

    try:
        with pikepdf.open(io.BytesIO(data), password=password or "") as pdf:
            was_encrypted = pdf.is_encrypted
            page_count = len(pdf.pages)
            if page_count == 0:
                raise PDFValidationError("PDF contains zero pages.", code="EMPTY_PDF")
            root = pdf.Root
            if "/Names" in root:
                names = root["/Names"]
                if "/JavaScript" in names:
                    has_javascript = True
                if "/EmbeddedFiles" in names:
                    has_embedded_files = True
    except pikepdf.PasswordError as exc:
        raise PDFValidationError(
            "This PDF is password-protected. Please provide the document password to unlock it.",
            code="PASSWORD_REQUIRED",
            status_code=422,
        ) from exc
    except PDFValidationError:
        raise
    except Exception as exc:
        raise PDFValidationError(
            f"Corrupted or unsupported PDF structure: {exc}",
            code="CORRUPTED_PDF",
        ) from exc

    # Verify PyMuPDF can also parse it cleanly
    try:
        doc = fitz.open(stream=data, filetype="pdf")
        if doc.needs_pass:
            if not password or not doc.authenticate(password):
                raise PDFValidationError(
                    "Password authentication failed for PDF.",
                    code="PASSWORD_REQUIRED",
                    status_code=422,
                )
        page_count = doc.page_count
        doc.close()
    except PDFValidationError:
        raise
    except Exception as exc:
        raise PDFValidationError(
            f"PDF rendering engine rejected document: {exc}",
            code="UNSUPPORTED_PDF",
        ) from exc

    return page_count, was_encrypted, {
        "has_javascript": has_javascript,
        "has_embedded_files": has_embedded_files,
        "was_encrypted": was_encrypted,
    }


def validate_image_bytes(data: bytes, max_bytes: int = 25 * 1024 * 1024) -> Tuple[str, int, int]:
    """
    Validate image signature and dimensions using Pillow.

    Returns (format_lower, width, height).
    """
    if not data:
        raise HTTPException(status_code=400, detail="Empty image upload")
    if len(data) > max_bytes:
        raise HTTPException(status_code=413, detail="Image exceeds 25 MB limit")

    try:
        with Image.open(io.BytesIO(data)) as img:
            fmt = (img.format or "").upper()
            if fmt not in ALLOWED_IMAGE_FORMATS:
                raise HTTPException(
                    status_code=400,
                    detail=f"Unsupported image format '{fmt}'. Allowed: PNG, JPEG, WebP.",
                )
            img.verify()
        with Image.open(io.BytesIO(data)) as img2:
            width, height = img2.size
        return fmt.lower(), width, height
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid or corrupted image file: {exc}") from exc


class SlidingWindowRateLimiter:
    """In-memory sliding window rate limiter keyed by client IP."""

    def __init__(self, max_requests: int = 240, window_seconds: int = 60) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: Dict[str, Deque[float]] = defaultdict(deque)

    def check(self, request: Request) -> None:
        forwarded = request.headers.get("X-Forwarded-For", "").split(",")[0].strip()
        client_ip = forwarded or (request.client.host if request.client else "unknown")
        now = time.monotonic()
        bucket = self._hits[client_ip]
        cutoff = now - self.window_seconds
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        if len(bucket) >= self.max_requests:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please slow down.",
            )
        bucket.append(now)
