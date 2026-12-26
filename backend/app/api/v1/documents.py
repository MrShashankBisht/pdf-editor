"""Document upload, inspection, session persistence, versioning, and export routes."""

from __future__ import annotations

import re
import uuid
from pathlib import Path
from typing import List, Optional

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
)
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import check_rate_limit, get_current_user, get_owned_document, record_audit
from app.core.database import get_db
from app.core.security import PDFValidationError, validate_pdf_bytes
from app.models.models import Document, DocumentVersion, User
from app.schemas.pdf import (
    DocumentDetailOut,
    DocumentInspectionOut,
    DocumentOut,
    DocumentRenameRequest,
    ExportRequest,
    RedactionVerifyResult,
    SaveSessionRequest,
    SearchResponse,
    VersionOut,
)
from app.services.pdf_exporter import export_pdf_bytes
from app.services.pdf_inspector import inspect_document, search_text
from app.services.pdf_operations import unlock_pdf_bytes
from app.services.pdf_redactor import verify_redactions
from app.services.storage import get_storage

router = APIRouter(prefix="/documents", tags=["documents"], dependencies=[Depends(check_rate_limit)])


def _safe_filename(name: str) -> str:
    base = Path(name or "document.pdf").name
    cleaned = re.sub(r"[^A-Za-z0-9._ -]", "_", base).strip()
    if not cleaned.lower().endswith(".pdf"):
        cleaned = f"{cleaned}.pdf"
    return cleaned[:200] or "document.pdf"


def _doc_out(doc: Document) -> DocumentOut:
    return DocumentOut(
        id=doc.id,
        title=doc.title,
        original_filename=doc.original_filename,
        file_size=doc.file_size,
        page_count=doc.page_count,
        is_encrypted=doc.is_encrypted,
        current_version=doc.current_version,
        metadata_json=doc.metadata_json or {},
        created_at=doc.created_at,
        updated_at=doc.updated_at,
    )


def _doc_detail_out(doc: Document) -> DocumentDetailOut:
    return DocumentDetailOut(
        **_doc_out(doc).model_dump(),
        editor_state_json=doc.editor_state_json or {},
    )


async def create_version_snapshot(
    db: AsyncSession,
    doc: Document,
    pdf_bytes: bytes,
    label: str,
    user_id: str,
) -> DocumentVersion:
    storage = get_storage()
    next_ver = doc.current_version + 1
    ver_key = storage.make_key("versions", doc.id)
    storage.put_bytes(ver_key, pdf_bytes)

    doc.current_version = next_ver
    doc.file_size = len(pdf_bytes)
    version = DocumentVersion(
        document_id=doc.id,
        version_number=next_ver,
        label=label,
        storage_key=ver_key,
        file_size=len(pdf_bytes),
        editor_state_json=doc.editor_state_json or {},
        created_by=user_id,
    )
    db.add(version)
    return version


@router.post("/upload", response_model=DocumentDetailOut, status_code=201)
async def upload_pdf(
    request: Request,
    file: UploadFile = File(...),
    password: Optional[str] = Form(default=None),
    title: Optional[str] = Form(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DocumentDetailOut:
    """Upload and validate a PDF, preserving the original copy and creating a working copy."""
    raw_bytes = await file.read()
    try:
        page_count, was_encrypted, sec_report = validate_pdf_bytes(raw_bytes, password=password)
    except PDFValidationError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"code": exc.code, "message": exc.message},
        ) from exc

    working_bytes = raw_bytes
    if was_encrypted and password:
        working_bytes = unlock_pdf_bytes(raw_bytes, password)

    doc_id = str(uuid.uuid4())
    storage = get_storage()
    orig_key = storage.make_key("originals", doc_id)
    work_key = storage.make_key("working", doc_id)
    ver_key = storage.make_key("versions", doc_id)

    storage.put_bytes(orig_key, raw_bytes)
    storage.put_bytes(work_key, working_bytes)
    storage.put_bytes(ver_key, working_bytes)

    safe_name = _safe_filename(file.filename or "document.pdf")
    doc_title = (title or Path(safe_name).stem or "Untitled PDF").strip()[:255]

    doc = Document(
        id=doc_id,
        owner_id=current_user.id,
        title=doc_title,
        original_filename=safe_name,
        original_storage_key=orig_key,
        working_storage_key=work_key,
        file_size=len(working_bytes),
        page_count=page_count,
        is_encrypted=was_encrypted,
        current_version=1,
        metadata_json=sec_report,
        editor_state_json={"layers": [], "textEdits": [], "imageEdits": [], "redactions": []},
    )
    db.add(doc)

    v1 = DocumentVersion(
        document_id=doc_id,
        version_number=1,
        label="Initial upload",
        storage_key=ver_key,
        file_size=len(working_bytes),
        editor_state_json=doc.editor_state_json,
        created_by=current_user.id,
    )
    db.add(v1)
    await db.commit()
    await db.refresh(doc)

    await record_audit(
        db,
        "document.uploaded",
        user_id=current_user.id,
        document_id=doc.id,
        details={"filename": safe_name, "page_count": page_count, "size": len(raw_bytes)},
        request=request,
    )
    return _doc_detail_out(doc)


@router.get("", response_model=List[DocumentOut])
async def list_documents(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> List[DocumentOut]:
    """List documents owned by the authenticated user."""
    result = await db.execute(
        select(Document)
        .where(Document.owner_id == current_user.id, Document.is_deleted.is_(False))
        .order_by(Document.updated_at.desc())
    )
    return [_doc_out(d) for d in result.scalars().all()]


@router.get("/{doc_id}", response_model=DocumentDetailOut)
async def get_document(doc: Document = Depends(get_owned_document)) -> DocumentDetailOut:
    return _doc_detail_out(doc)


@router.patch("/{doc_id}/rename", response_model=DocumentOut)
async def rename_document(
    body: DocumentRenameRequest,
    doc: Document = Depends(get_owned_document),
    db: AsyncSession = Depends(get_db),
) -> DocumentOut:
    doc.title = body.title.strip()
    await db.commit()
    await db.refresh(doc)
    return _doc_out(doc)


@router.delete("/{doc_id}", status_code=204)
async def delete_document(
    request: Request,
    doc: Document = Depends(get_owned_document),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    doc.is_deleted = True
    await db.commit()
    await record_audit(
        db, "document.deleted", user_id=current_user.id, document_id=doc.id, request=request
    )
    return Response(status_code=204)


@router.get("/{doc_id}/file")
async def download_document_file(
    source: str = Query(default="working", pattern="^(working|original)$"),
    doc: Document = Depends(get_owned_document),
) -> Response:
    """Stream the working PDF (or untouched recoverable original) for viewing/download."""
    storage = get_storage()
    key = doc.original_storage_key if source == "original" else doc.working_storage_key
    data = storage.get_bytes(key)
    filename = _safe_filename(f"{doc.title}.pdf")
    return Response(
        content=data,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )


@router.post("/{doc_id}/restore-original", response_model=DocumentDetailOut)
async def restore_original_pdf(
    request: Request,
    doc: Document = Depends(get_owned_document),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DocumentDetailOut:
    """Recover the untouched original PDF back into the active working document."""
    storage = get_storage()
    orig_bytes = storage.get_bytes(doc.original_storage_key)
    page_count, _, _ = validate_pdf_bytes(orig_bytes)

    new_work_key = storage.make_key("working", doc.id)
    storage.put_bytes(new_work_key, orig_bytes)
    doc.working_storage_key = new_work_key
    doc.page_count = page_count
    doc.editor_state_json = {"layers": [], "textEdits": [], "imageEdits": [], "redactions": []}

    await create_version_snapshot(db, doc, orig_bytes, "Restored from original", current_user.id)
    await db.commit()
    await db.refresh(doc)
    await record_audit(
        db, "document.restored_original", user_id=current_user.id, document_id=doc.id, request=request
    )
    return _doc_detail_out(doc)


@router.get("/{doc_id}/inspect", response_model=DocumentInspectionOut)
async def inspect_pdf(doc: Document = Depends(get_owned_document)) -> DocumentInspectionOut:
    """Return content-aware page geometry, editable text blocks, fonts, and embedded images."""
    storage = get_storage()
    pdf_bytes = storage.get_bytes(doc.working_storage_key)
    return inspect_document(pdf_bytes, doc.id)


@router.get("/{doc_id}/search", response_model=SearchResponse)
async def search_pdf(
    q: str = Query(min_length=1, max_length=200),
    doc: Document = Depends(get_owned_document),
) -> SearchResponse:
    """Search for text occurrences across all pages."""
    storage = get_storage()
    pdf_bytes = storage.get_bytes(doc.working_storage_key)
    return search_text(pdf_bytes, q)


@router.put("/{doc_id}/session", response_model=DocumentDetailOut)
async def save_editing_session(
    body: SaveSessionRequest,
    doc: Document = Depends(get_owned_document),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DocumentDetailOut:
    """Save interactive editing session state (layers, edits) and optionally create a version snapshot."""
    doc.editor_state_json = body.editor_state_json
    if body.create_version:
        storage = get_storage()
        work_bytes = storage.get_bytes(doc.working_storage_key)
        await create_version_snapshot(
            db,
            doc,
            work_bytes,
            body.version_label or f"Saved session v{doc.current_version + 1}",
            current_user.id,
        )
    await db.commit()
    await db.refresh(doc)
    return _doc_detail_out(doc)


@router.get("/{doc_id}/versions", response_model=List[VersionOut])
async def list_versions(
    doc: Document = Depends(get_owned_document),
    db: AsyncSession = Depends(get_db),
) -> List[VersionOut]:
    result = await db.execute(
        select(DocumentVersion)
        .where(DocumentVersion.document_id == doc.id)
        .order_by(DocumentVersion.version_number.desc())
    )
    return [
        VersionOut(
            id=v.id,
            document_id=v.document_id,
            version_number=v.version_number,
            label=v.label,
            file_size=v.file_size,
            created_at=v.created_at,
        )
        for v in result.scalars().all()
    ]


@router.post("/{doc_id}/versions/{version_id}/restore", response_model=DocumentDetailOut)
async def restore_version(
    version_id: str,
    doc: Document = Depends(get_owned_document),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DocumentDetailOut:
    result = await db.execute(
        select(DocumentVersion).where(
            DocumentVersion.id == version_id, DocumentVersion.document_id == doc.id
        )
    )
    ver = result.scalar_one_or_none()
    if not ver:
        raise HTTPException(status_code=404, detail="Version not found")

    storage = get_storage()
    ver_bytes = storage.get_bytes(ver.storage_key)
    page_count, _, _ = validate_pdf_bytes(ver_bytes)

    new_work_key = storage.make_key("working", doc.id)
    storage.put_bytes(new_work_key, ver_bytes)
    doc.working_storage_key = new_work_key
    doc.page_count = page_count
    doc.editor_state_json = ver.editor_state_json or {}

    await create_version_snapshot(
        db, doc, ver_bytes, f"Restored v{ver.version_number}", current_user.id
    )
    await db.commit()
    await db.refresh(doc)
    return _doc_detail_out(doc)


@router.post("/{doc_id}/export")
async def export_pdf(
    body: ExportRequest,
    request: Request,
    doc: Document = Depends(get_owned_document),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """
    Export the edited PDF preserving vector graphics and unaffected content.
    Optionally commits the exported PDF as the new working version.
    """
    storage = get_storage()
    source_bytes = storage.get_bytes(doc.working_storage_key)
    exported_bytes = export_pdf_bytes(source_bytes, body)

    redaction_verified = "n/a"
    if body.redactions and not body.security.encrypt_password:
        v_res = verify_redactions(
            exported_bytes,
            body.redactions,
            check_metadata_scrubbed=body.security.scrub_metadata,
        )
        redaction_verified = "true" if v_res.verified else "false"

    if body.commit_to_working and not body.security.encrypt_password:
        new_work_key = storage.make_key("working", doc.id)
        storage.put_bytes(new_work_key, exported_bytes)
        doc.working_storage_key = new_work_key
        await create_version_snapshot(
            db,
            doc,
            exported_bytes,
            body.version_label or "Applied edits",
            current_user.id,
        )
        await db.commit()

    await record_audit(
        db,
        "document.exported",
        user_id=current_user.id,
        document_id=doc.id,
        details={
            "text_replacements": len(body.text_replacements),
            "overlays": len(body.overlays),
            "redactions": len(body.redactions),
            "encrypted": bool(body.security.encrypt_password),
            "redaction_verified": redaction_verified,
        },
        request=request,
    )

    filename = _safe_filename(f"{doc.title}-edited.pdf")
    return Response(
        content=exported_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Redaction-Verified": redaction_verified,
            "Cache-Control": "no-store",
        },
    )


@router.post("/{doc_id}/verify-redaction", response_model=RedactionVerifyResult)
async def verify_document_redactions(
    body: ExportRequest,
    doc: Document = Depends(get_owned_document),
) -> RedactionVerifyResult:
    """Apply redactions to a preview export and verify zero recoverable text remains."""
    storage = get_storage()
    source_bytes = storage.get_bytes(doc.working_storage_key)
    exported_bytes = export_pdf_bytes(source_bytes, body)
    return verify_redactions(
        exported_bytes,
        body.redactions,
        check_metadata_scrubbed=body.security.scrub_metadata,
    )
