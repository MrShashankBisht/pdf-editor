"""Admin panel API endpoints for remote inspection and management."""

from __future__ import annotations

import hmac
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Type

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import check_rate_limit, get_current_admin, record_audit
from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import create_access_token
from app.models.models import AuditLog, Document, DocumentVersion, User
from app.schemas.pdf import (
    AdminAuditLogOut,
    AdminAuthResponse,
    AdminCleanupOut,
    AdminDatabaseTableOut,
    AdminDocumentDetailOut,
    AdminDocumentOut,
    AdminLoginRequest,
    AdminMeOut,
    AdminOverviewOut,
    AdminStorageObjectOut,
    AdminStorageSummaryOut,
    AdminTableRowsOut,
    AdminUserOut,
    AdminVersionOut,
)
from app.services.storage import get_storage

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(check_rate_limit)])

_ALLOWED_STORAGE_NAMESPACES = ("originals/", "working/", "versions/", "temp/")

_DB_TABLE_MODELS: Dict[str, Type[Any]] = {
    "users": User,
    "documents": Document,
    "document_versions": DocumentVersion,
    "audit_logs": AuditLog,
}


def _safe_filename(name: str) -> str:
    base = Path(name or "document.pdf").name
    return base if base.lower().endswith(".pdf") else f"{base}.pdf"


def _doc_to_admin_out(doc: Document, owner: Optional[User]) -> AdminDocumentOut:
    return AdminDocumentOut(
        id=doc.id,
        owner_id=doc.owner_id,
        owner_email=owner.email if owner else None,
        owner_display_name=owner.display_name if owner else "Unknown",
        title=doc.title,
        original_filename=doc.original_filename,
        original_storage_key=doc.original_storage_key,
        working_storage_key=doc.working_storage_key,
        file_size=doc.file_size,
        page_count=doc.page_count,
        is_encrypted=doc.is_encrypted,
        is_deleted=doc.is_deleted,
        current_version=doc.current_version,
        metadata_json=doc.metadata_json or {},
        created_at=doc.created_at,
        updated_at=doc.updated_at,
    )


async def _referenced_storage_keys(db: AsyncSession) -> set[str]:
    doc_keys_res = await db.execute(
        select(Document.original_storage_key, Document.working_storage_key)
    )
    ver_keys_res = await db.execute(select(DocumentVersion.storage_key))
    keys: set[str] = set()
    for orig_key, work_key in doc_keys_res.all():
        if orig_key:
            keys.add(orig_key)
        if work_key:
            keys.add(work_key)
    for (ver_key,) in ver_keys_res.all():
        if ver_key:
            keys.add(ver_key)
    return keys


def _serialize_cell(value: Any, col_name: str) -> Any:
    if col_name == "password_hash" and value is not None:
        return "***redacted***"
    if isinstance(value, datetime):
        return value.isoformat()
    return value


@router.post("/login", response_model=AdminAuthResponse)
async def admin_login(
    body: AdminLoginRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> AdminAuthResponse:
    """Authenticate an administrator using configured credentials."""
    settings = get_settings()
    user_ok = hmac.compare_digest(body.username.strip(), settings.ADMIN_USERNAME)
    pass_ok = hmac.compare_digest(body.password, settings.ADMIN_PASSWORD)
    if not (user_ok and pass_ok):
        await record_audit(
            db,
            "admin.login_failed",
            details={"username": body.username.strip()},
            request=request,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid admin username or password",
        )

    await record_audit(
        db,
        "admin.login",
        details={"username": settings.ADMIN_USERNAME},
        request=request,
    )
    token = create_access_token(
        subject=f"admin:{settings.ADMIN_USERNAME}",
        extra={"role": "admin"},
        expires_minutes=settings.ADMIN_TOKEN_EXPIRE_MINUTES,
    )
    return AdminAuthResponse(access_token=token, username=settings.ADMIN_USERNAME)


@router.get("/me", response_model=AdminMeOut)
async def admin_me(admin_user: str = Depends(get_current_admin)) -> AdminMeOut:
    """Verify active admin session."""
    return AdminMeOut(username=admin_user)


@router.get("/overview", response_model=AdminOverviewOut)
async def admin_overview(
    _: str = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminOverviewOut:
    """Return aggregate database, storage, and configuration metrics."""
    settings = get_settings()
    storage = get_storage()

    total_users = (await db.execute(select(func.count(User.id)))).scalar_one()
    guest_users = (
        await db.execute(select(func.count(User.id)).where(User.is_guest.is_(True)))
    ).scalar_one()
    total_docs = (await db.execute(select(func.count(Document.id)))).scalar_one()
    deleted_docs = (
        await db.execute(select(func.count(Document.id)).where(Document.is_deleted.is_(True)))
    ).scalar_one()
    total_versions = (await db.execute(select(func.count(DocumentVersion.id)))).scalar_one()
    total_audits = (await db.execute(select(func.count(AuditLog.id)))).scalar_one()
    total_doc_bytes = (
        await db.execute(select(func.coalesce(func.sum(Document.file_size), 0)))
    ).scalar_one()

    objects = storage.list_objects()
    referenced = await _referenced_storage_keys(db)
    orphaned_count = sum(1 for obj in objects if obj["key"] not in referenced)
    storage_total_bytes = sum(obj["size_bytes"] for obj in objects)

    dialect = settings.DATABASE_URL.split(":", 1)[0].split("+", 1)[0]
    storage_location = (
        f"s3://{settings.S3_BUCKET}" if storage.backend == "s3" else str(storage.root)
    )

    return AdminOverviewOut(
        total_users=total_users,
        registered_users=total_users - guest_users,
        guest_users=guest_users,
        total_documents=total_docs,
        active_documents=total_docs - deleted_docs,
        deleted_documents=deleted_docs,
        total_versions=total_versions,
        total_audit_logs=total_audits,
        total_document_bytes=int(total_doc_bytes or 0),
        storage_backend=storage.backend,
        storage_location=storage_location,
        storage_object_count=len(objects),
        storage_total_bytes=storage_total_bytes,
        orphaned_object_count=orphaned_count,
        database_dialect=dialect,
        max_upload_size_mb=settings.MAX_UPLOAD_SIZE_MB,
    )


@router.get("/users", response_model=List[AdminUserOut])
async def admin_list_users(
    q: Optional[str] = Query(default=None, max_length=200),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    _: str = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> List[AdminUserOut]:
    """List all users with document counts and storage totals."""
    stmt = (
        select(
            User,
            func.count(Document.id).label("doc_count"),
            func.coalesce(func.sum(Document.file_size), 0).label("total_size"),
        )
        .outerjoin(Document, Document.owner_id == User.id)
        .group_by(User.id)
        .order_by(User.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    if q:
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                User.id.ilike(pattern),
                User.email.ilike(pattern),
                User.display_name.ilike(pattern),
            )
        )

    rows = (await db.execute(stmt)).all()
    return [
        AdminUserOut(
            id=user.id,
            email=user.email,
            display_name=user.display_name,
            is_guest=user.is_guest,
            document_count=int(doc_count or 0),
            total_file_size=int(total_size or 0),
            created_at=user.created_at,
        )
        for user, doc_count, total_size in rows
    ]


@router.delete("/users/{user_id}", status_code=204)
async def admin_delete_user(
    user_id: str,
    request: Request,
    admin_user: str = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Delete a user and purge all their documents and stored PDFs."""
    user_res = await db.execute(select(User).where(User.id == user_id))
    user = user_res.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    docs_res = await db.execute(select(Document).where(Document.owner_id == user_id))
    docs = docs_res.scalars().all()
    doc_ids = [d.id for d in docs]

    keys_to_delete: set[str] = set()
    for d in docs:
        keys_to_delete.add(d.original_storage_key)
        keys_to_delete.add(d.working_storage_key)
    if doc_ids:
        ver_res = await db.execute(
            select(DocumentVersion.storage_key).where(DocumentVersion.document_id.in_(doc_ids))
        )
        for (k,) in ver_res.all():
            keys_to_delete.add(k)

    storage = get_storage()
    for key in keys_to_delete:
        storage.delete_key(key)

    await db.delete(user)
    await db.commit()
    await record_audit(
        db,
        "admin.user_deleted",
        user_id=user_id,
        details={"admin": admin_user, "deleted_documents": len(docs)},
        request=request,
    )
    return Response(status_code=204)


@router.get("/documents", response_model=List[AdminDocumentOut])
async def admin_list_documents(
    q: Optional[str] = Query(default=None, max_length=200),
    owner_id: Optional[str] = Query(default=None),
    include_deleted: bool = Query(default=True),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    _: str = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> List[AdminDocumentOut]:
    """List documents across all users, optionally including soft-deleted items."""
    stmt = (
        select(Document, User)
        .outerjoin(User, User.id == Document.owner_id)
        .order_by(Document.updated_at.desc())
        .limit(limit)
        .offset(offset)
    )
    if not include_deleted:
        stmt = stmt.where(Document.is_deleted.is_(False))
    if owner_id:
        stmt = stmt.where(Document.owner_id == owner_id)
    if q:
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                Document.id.ilike(pattern),
                Document.title.ilike(pattern),
                Document.original_filename.ilike(pattern),
                User.email.ilike(pattern),
                User.display_name.ilike(pattern),
            )
        )

    rows = (await db.execute(stmt)).all()
    return [_doc_to_admin_out(doc, owner) for doc, owner in rows]


@router.get("/documents/{doc_id}", response_model=AdminDocumentDetailOut)
async def admin_get_document(
    doc_id: str,
    _: str = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminDocumentDetailOut:
    """Inspect a single document's metadata, editor state, and versions."""
    row = (
        await db.execute(
            select(Document, User)
            .outerjoin(User, User.id == Document.owner_id)
            .where(Document.id == doc_id)
        )
    ).first()
    if not row:
        raise HTTPException(status_code=404, detail="Document not found")
    doc, owner = row

    ver_rows = (
        await db.execute(
            select(DocumentVersion)
            .where(DocumentVersion.document_id == doc_id)
            .order_by(DocumentVersion.version_number.desc())
        )
    ).scalars().all()

    base = _doc_to_admin_out(doc, owner).model_dump()
    return AdminDocumentDetailOut(
        **base,
        editor_state_json=doc.editor_state_json or {},
        versions=[
            AdminVersionOut(
                id=v.id,
                document_id=v.document_id,
                version_number=v.version_number,
                label=v.label,
                storage_key=v.storage_key,
                file_size=v.file_size,
                created_by=v.created_by,
                created_at=v.created_at,
            )
            for v in ver_rows
        ],
    )


@router.get("/documents/{doc_id}/file")
async def admin_download_document_file(
    doc_id: str,
    source: str = Query(default="working", pattern="^(working|original)$"),
    version_id: Optional[str] = Query(default=None),
    _: str = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Stream any document's working, original, or specific version PDF for admin review."""
    doc = (await db.execute(select(Document).where(Document.id == doc_id))).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    if version_id:
        ver = (
            await db.execute(
                select(DocumentVersion).where(
                    DocumentVersion.id == version_id,
                    DocumentVersion.document_id == doc_id,
                )
            )
        ).scalar_one_or_none()
        if not ver:
            raise HTTPException(status_code=404, detail="Version not found")
        key = ver.storage_key
        filename = _safe_filename(f"{doc.title}-v{ver.version_number}.pdf")
    else:
        key = doc.original_storage_key if source == "original" else doc.working_storage_key
        suffix = "-original" if source == "original" else ""
        filename = _safe_filename(f"{doc.title}{suffix}.pdf")

    storage = get_storage()
    data = storage.get_bytes(key)
    return Response(
        content=data,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )


@router.post("/documents/{doc_id}/restore", response_model=AdminDocumentOut)
async def admin_restore_document(
    doc_id: str,
    request: Request,
    admin_user: str = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminDocumentOut:
    """Restore a soft-deleted document."""
    row = (
        await db.execute(
            select(Document, User)
            .outerjoin(User, User.id == Document.owner_id)
            .where(Document.id == doc_id)
        )
    ).first()
    if not row:
        raise HTTPException(status_code=404, detail="Document not found")
    doc, owner = row
    doc.is_deleted = False
    await db.commit()
    await db.refresh(doc)
    await record_audit(
        db,
        "admin.document_restored",
        document_id=doc.id,
        details={"admin": admin_user},
        request=request,
    )
    return _doc_to_admin_out(doc, owner)


@router.delete("/documents/{doc_id}", status_code=204)
async def admin_delete_document(
    doc_id: str,
    request: Request,
    hard: bool = Query(default=False),
    admin_user: str = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Soft-delete or permanently purge a document and its stored files."""
    doc = (await db.execute(select(Document).where(Document.id == doc_id))).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    if not hard:
        doc.is_deleted = True
        await db.commit()
        await record_audit(
            db,
            "admin.document_soft_deleted",
            document_id=doc.id,
            details={"admin": admin_user},
            request=request,
        )
        return Response(status_code=204)

    ver_keys_res = await db.execute(
        select(DocumentVersion.storage_key).where(DocumentVersion.document_id == doc_id)
    )
    keys = {doc.original_storage_key, doc.working_storage_key}
    keys.update(k for (k,) in ver_keys_res.all() if k)

    storage = get_storage()
    for key in keys:
        storage.delete_key(key)

    await db.delete(doc)
    await db.commit()
    await record_audit(
        db,
        "admin.document_purged",
        document_id=doc_id,
        details={"admin": admin_user, "deleted_keys": len(keys)},
        request=request,
    )
    return Response(status_code=204)


@router.get("/storage", response_model=AdminStorageSummaryOut)
async def admin_list_storage(
    _: str = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminStorageSummaryOut:
    """Inspect all objects in storage and highlight orphaned files."""
    settings = get_settings()
    storage = get_storage()
    objects = storage.list_objects()
    referenced = await _referenced_storage_keys(db)

    out_objects = [
        AdminStorageObjectOut(
            key=obj["key"],
            namespace=obj["namespace"],
            size_bytes=obj["size_bytes"],
            modified_at=obj["modified_at"],
            orphaned=obj["key"] not in referenced,
        )
        for obj in objects
    ]
    location = f"s3://{settings.S3_BUCKET}" if storage.backend == "s3" else str(storage.root)
    return AdminStorageSummaryOut(
        backend=storage.backend,
        location=location,
        total_objects=len(out_objects),
        total_bytes=sum(o.size_bytes for o in out_objects),
        orphaned_count=sum(1 for o in out_objects if o.orphaned),
        objects=out_objects,
    )


@router.post("/storage/cleanup-temp", response_model=AdminCleanupOut)
async def admin_cleanup_temp(
    request: Request,
    ttl_hours: int = Query(default=24, ge=0, le=8760),
    admin_user: str = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminCleanupOut:
    """Delete expired temporary files from local storage."""
    storage = get_storage()
    removed = storage.cleanup_expired_temp_files(ttl_hours=ttl_hours)
    await record_audit(
        db,
        "admin.temp_cleanup",
        details={"admin": admin_user, "ttl_hours": ttl_hours, "removed": removed},
        request=request,
    )
    return AdminCleanupOut(removed_files=removed)


@router.delete("/storage/object", status_code=204)
async def admin_delete_storage_object(
    request: Request,
    key: str = Query(min_length=1, max_length=512),
    admin_user: str = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Delete a specific object inside a managed storage namespace."""
    normalized = key.lstrip("/")
    if not normalized.startswith(_ALLOWED_STORAGE_NAMESPACES):
        raise HTTPException(
            status_code=400,
            detail="Only objects under originals/, working/, versions/, or temp/ can be deleted",
        )
    storage = get_storage()
    storage.delete_key(normalized)
    await record_audit(
        db,
        "admin.storage_object_deleted",
        details={"admin": admin_user, "key": normalized},
        request=request,
    )
    return Response(status_code=204)


@router.get("/audit-logs", response_model=List[AdminAuditLogOut])
async def admin_list_audit_logs(
    action: Optional[str] = Query(default=None, max_length=120),
    user_id: Optional[str] = Query(default=None, max_length=64),
    document_id: Optional[str] = Query(default=None, max_length=64),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    _: str = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> List[AdminAuditLogOut]:
    """List audit trail entries newest-first with optional filters."""
    stmt = select(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit).offset(offset)
    if action:
        stmt = stmt.where(AuditLog.action.ilike(f"%{action.strip()}%"))
    if user_id:
        stmt = stmt.where(AuditLog.user_id == user_id.strip())
    if document_id:
        stmt = stmt.where(AuditLog.document_id == document_id.strip())

    logs = (await db.execute(stmt)).scalars().all()
    return [
        AdminAuditLogOut(
            id=entry.id,
            user_id=entry.user_id,
            document_id=entry.document_id,
            action=entry.action,
            details_json=entry.details_json or {},
            ip_address=entry.ip_address,
            created_at=entry.created_at,
        )
        for entry in logs
    ]


@router.get("/database/tables", response_model=List[AdminDatabaseTableOut])
async def admin_list_database_tables(
    _: str = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> List[AdminDatabaseTableOut]:
    """Return metadata and row counts for all database tables."""
    tables: List[AdminDatabaseTableOut] = []
    for name, model in _DB_TABLE_MODELS.items():
        count = (await db.execute(select(func.count()).select_from(model))).scalar_one()
        columns = [col.name for col in model.__table__.columns]
        tables.append(AdminDatabaseTableOut(name=name, row_count=int(count), columns=columns))
    return tables


@router.get("/database/tables/{table_name}", response_model=AdminTableRowsOut)
async def admin_read_database_table(
    table_name: str,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    _: str = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminTableRowsOut:
    """Inspect rows of an allowlisted database table."""
    model = _DB_TABLE_MODELS.get(table_name)
    if not model:
        raise HTTPException(status_code=404, detail="Table not found")

    columns = [col.name for col in model.__table__.columns]
    total_rows = (await db.execute(select(func.count()).select_from(model))).scalar_one()

    stmt = select(model)
    if hasattr(model, "created_at"):
        stmt = stmt.order_by(model.created_at.desc())
    stmt = stmt.limit(limit).offset(offset)

    records = (await db.execute(stmt)).scalars().all()
    rows = [
        {col: _serialize_cell(getattr(rec, col), col) for col in columns}
        for rec in records
    ]
    return AdminTableRowsOut(
        table=table_name,
        total_rows=int(total_rows),
        columns=columns,
        rows=rows,
    )
