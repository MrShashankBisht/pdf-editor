"""FastAPI dependencies for authentication, ownership checks, and audit logging."""

from __future__ import annotations

import hmac
from typing import Any, Dict, Optional

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import SlidingWindowRateLimiter, decode_access_token
from app.models.models import AuditLog, Document, User

bearer_scheme = HTTPBearer(auto_error=False)
rate_limiter = SlidingWindowRateLimiter()


def check_rate_limit(request: Request) -> None:
    rate_limiter.check(request)


async def get_current_admin(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> str:
    """Authenticate an admin user via Bearer JWT token with explicit admin role."""
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Admin authentication credentials required",
        )
    payload = decode_access_token(credentials.credentials)
    if payload.get("role") != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin privileges required",
        )
    settings = get_settings()
    subject = str(payload.get("sub") or "")
    expected_subject = f"admin:{settings.ADMIN_USERNAME}"
    if not hmac.compare_digest(subject, expected_subject):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid admin session",
        )
    return settings.ADMIN_USERNAME


async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Authenticate user via Bearer JWT token."""
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials required",
        )
    payload = decode_access_token(credentials.credentials)
    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token payload",
        )
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User session not found",
        )
    return user


async def get_owned_document(
    doc_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Document:
    """Fetch document ensuring strict owner-only access."""
    result = await db.execute(
        select(Document).where(
            Document.id == doc_id,
            Document.owner_id == current_user.id,
            Document.is_deleted.is_(False),
        )
    )
    doc = result.scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    return doc


async def record_audit(
    db: AsyncSession,
    action: str,
    user_id: Optional[str] = None,
    document_id: Optional[str] = None,
    details: Optional[Dict[str, Any]] = None,
    request: Optional[Request] = None,
) -> None:
    """Append an entry to the audit log."""
    ip_addr = None
    if request:
        forwarded = request.headers.get("X-Forwarded-For", "").split(",")[0].strip()
        ip_addr = forwarded or (request.client.host if request.client else None)
    entry = AuditLog(
        user_id=user_id,
        document_id=document_id,
        action=action,
        details_json=details or {},
        ip_address=ip_addr,
    )
    db.add(entry)
    await db.commit()
