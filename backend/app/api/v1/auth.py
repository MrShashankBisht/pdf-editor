"""Authentication endpoints supporting instant guest workspaces and registered accounts."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import check_rate_limit, get_current_user, record_audit
from app.core.database import get_db
from app.core.security import create_access_token, hash_password, verify_password
from app.models.models import User
from app.schemas.pdf import AuthResponse, LoginRequest, RegisterRequest, UserOut

router = APIRouter(prefix="/auth", tags=["auth"], dependencies=[Depends(check_rate_limit)])


def _to_user_out(user: User) -> UserOut:
    return UserOut(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        is_guest=user.is_guest,
        created_at=user.created_at,
    )


@router.post("/guest", response_model=AuthResponse)
async def create_guest_session(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    """Provision an isolated guest workspace token so users can edit immediately."""
    user = User(display_name="Workspace Guest", is_guest=True)
    db.add(user)
    await db.commit()
    await db.refresh(user)
    await record_audit(db, "auth.guest_created", user_id=user.id, request=request)
    token = create_access_token(user.id, {"guest": True})
    return AuthResponse(access_token=token, user=_to_user_out(user))


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def register(
    body: RegisterRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    guest_user_id: Optional[str] = None,
) -> AuthResponse:
    """Create a registered user account (or upgrade an existing guest workspace)."""
    existing = await db.execute(select(User).where(User.email == body.email.lower()))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="An account with this email already exists")

    user: Optional[User] = None
    if guest_user_id:
        res = await db.execute(select(User).where(User.id == guest_user_id, User.is_guest.is_(True)))
        user = res.scalar_one_or_none()

    if user:
        user.email = body.email.lower()
        user.display_name = body.display_name
        user.password_hash = hash_password(body.password)
        user.is_guest = False
    else:
        user = User(
            email=body.email.lower(),
            display_name=body.display_name,
            password_hash=hash_password(body.password),
            is_guest=False,
        )
        db.add(user)

    await db.commit()
    await db.refresh(user)
    await record_audit(db, "auth.register", user_id=user.id, request=request)
    token = create_access_token(user.id, {"guest": False})
    return AuthResponse(access_token=token, user=_to_user_out(user))


@router.post("/login", response_model=AuthResponse)
async def login(
    body: LoginRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    """Authenticate an existing registered user."""
    result = await db.execute(select(User).where(User.email == body.email.lower()))
    user = result.scalar_one_or_none()
    if not user or not user.password_hash or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    await record_audit(db, "auth.login", user_id=user.id, request=request)
    token = create_access_token(user.id, {"guest": False})
    return AuthResponse(access_token=token, user=_to_user_out(user))


@router.get("/me", response_model=UserOut)
async def me(current_user: User = Depends(get_current_user)) -> UserOut:
    """Return the authenticated user's profile."""
    return _to_user_out(current_user)
