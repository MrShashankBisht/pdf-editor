"""Page manipulation, find/replace, merge, split, compress, and asset sanitization routes."""

from __future__ import annotations

import base64
from typing import List

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import check_rate_limit, get_current_user, get_owned_document
from app.api.v1.documents import _doc_detail_out, create_version_snapshot
from app.core.database import get_db
from app.core.security import PDFValidationError, validate_image_bytes, validate_pdf_bytes
from app.models.models import Document, User
from app.schemas.pdf import (
    DeletePagesRequest,
    DocumentDetailOut,
    DuplicatePageRequest,
    FindReplaceRequest,
    FindReplaceResponse,
    InsertBlankPageRequest,
    PageLabelsRequest,
    ReorderPagesRequest,
    RotatePagesRequest,
    SplitPdfRequest,
)
from app.services.pdf_operations import (
    compress_pdf,
    delete_pages,
    duplicate_page,
    find_and_replace_text,
    import_pages_from_pdf,
    insert_blank_page,
    merge_pdfs,
    reorder_pages,
    rotate_pages,
    set_page_labels,
    split_pdf,
)
from app.services.storage import get_storage
from app.services.svg_sanitizer import sanitize_svg

router = APIRouter(tags=["operations"], dependencies=[Depends(check_rate_limit)])


async def _commit_working_mutation(
    db: AsyncSession,
    doc: Document,
    new_bytes: bytes,
    label: str,
    user_id: str,
) -> DocumentDetailOut:
    page_count, _, _ = validate_pdf_bytes(new_bytes)
    storage = get_storage()
    new_work_key = storage.make_key("working", doc.id)
    storage.put_bytes(new_work_key, new_bytes)
    doc.working_storage_key = new_work_key
    doc.page_count = page_count
    await create_version_snapshot(db, doc, new_bytes, label, user_id)
    await db.commit()
    await db.refresh(doc)
    return _doc_detail_out(doc)


@router.post("/documents/{doc_id}/pages/reorder", response_model=DocumentDetailOut)
async def api_reorder_pages(
    body: ReorderPagesRequest,
    doc: Document = Depends(get_owned_document),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DocumentDetailOut:
    storage = get_storage()
    new_bytes = reorder_pages(storage.get_bytes(doc.working_storage_key), body.page_order)
    return await _commit_working_mutation(db, doc, new_bytes, "Reordered pages", current_user.id)


@router.post("/documents/{doc_id}/pages/rotate", response_model=DocumentDetailOut)
async def api_rotate_pages(
    body: RotatePagesRequest,
    doc: Document = Depends(get_owned_document),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DocumentDetailOut:
    storage = get_storage()
    new_bytes = rotate_pages(
        storage.get_bytes(doc.working_storage_key), body.page_indices, body.angle
    )
    return await _commit_working_mutation(
        db, doc, new_bytes, f"Rotated pages by {body.angle}°", current_user.id
    )


@router.post("/documents/{doc_id}/pages/duplicate", response_model=DocumentDetailOut)
async def api_duplicate_page(
    body: DuplicatePageRequest,
    doc: Document = Depends(get_owned_document),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DocumentDetailOut:
    storage = get_storage()
    new_bytes = duplicate_page(storage.get_bytes(doc.working_storage_key), body.page_index)
    return await _commit_working_mutation(
        db, doc, new_bytes, f"Duplicated page {body.page_index + 1}", current_user.id
    )


@router.post("/documents/{doc_id}/pages/delete", response_model=DocumentDetailOut)
async def api_delete_pages(
    body: DeletePagesRequest,
    doc: Document = Depends(get_owned_document),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DocumentDetailOut:
    storage = get_storage()
    new_bytes = delete_pages(storage.get_bytes(doc.working_storage_key), body.page_indices)
    return await _commit_working_mutation(db, doc, new_bytes, "Deleted pages", current_user.id)


@router.post("/documents/{doc_id}/pages/insert-blank", response_model=DocumentDetailOut)
async def api_insert_blank_page(
    body: InsertBlankPageRequest,
    doc: Document = Depends(get_owned_document),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DocumentDetailOut:
    storage = get_storage()
    new_bytes = insert_blank_page(
        storage.get_bytes(doc.working_storage_key),
        body.after_page_index,
        body.width,
        body.height,
    )
    return await _commit_working_mutation(db, doc, new_bytes, "Inserted blank page", current_user.id)


@router.post("/documents/{doc_id}/pages/import", response_model=DocumentDetailOut)
async def api_import_pages(
    file: UploadFile = File(...),
    insert_at: int = Form(default=-1),
    from_page: int = Form(default=0),
    to_page: int = Form(default=-1),
    doc: Document = Depends(get_owned_document),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DocumentDetailOut:
    source_bytes = await file.read()
    try:
        validate_pdf_bytes(source_bytes)
    except PDFValidationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    storage = get_storage()
    new_bytes = import_pages_from_pdf(
        storage.get_bytes(doc.working_storage_key),
        source_bytes,
        insert_at=insert_at,
        from_page=from_page,
        to_page=to_page,
    )
    return await _commit_working_mutation(db, doc, new_bytes, "Imported PDF pages", current_user.id)


@router.post("/documents/{doc_id}/pages/labels", response_model=DocumentDetailOut)
async def api_set_page_labels(
    body: PageLabelsRequest,
    doc: Document = Depends(get_owned_document),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DocumentDetailOut:
    storage = get_storage()
    new_bytes = set_page_labels(storage.get_bytes(doc.working_storage_key), body)
    return await _commit_working_mutation(db, doc, new_bytes, "Updated page labels", current_user.id)


@router.post("/documents/{doc_id}/find-replace", response_model=FindReplaceResponse)
async def api_find_replace(
    body: FindReplaceRequest,
    doc: Document = Depends(get_owned_document),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> FindReplaceResponse:
    storage = get_storage()
    new_bytes, summary = find_and_replace_text(storage.get_bytes(doc.working_storage_key), body)
    if summary.replacements_made > 0:
        await _commit_working_mutation(
            db,
            doc,
            new_bytes,
            f"Find & replace '{body.find_text}' -> '{body.replace_text}'",
            current_user.id,
        )
    return summary


@router.post("/documents/{doc_id}/split")
async def api_split_pdf(
    body: SplitPdfRequest,
    doc: Document = Depends(get_owned_document),
) -> Response:
    storage = get_storage()
    out_bytes = split_pdf(storage.get_bytes(doc.working_storage_key), body.page_indices)
    fname = (body.filename or f"{doc.title}-split.pdf").replace('"', "")
    return Response(
        content=out_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


@router.post("/documents/{doc_id}/compress")
async def api_compress_pdf(
    doc: Document = Depends(get_owned_document),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    storage = get_storage()
    before_bytes = storage.get_bytes(doc.working_storage_key)
    after_bytes = compress_pdf(before_bytes)
    await _commit_working_mutation(db, doc, after_bytes, "Compressed PDF", current_user.id)
    return {
        "before_bytes": len(before_bytes),
        "after_bytes": len(after_bytes),
        "saved_bytes": max(0, len(before_bytes) - len(after_bytes)),
    }


@router.post("/tools/merge")
async def api_merge_pdfs(
    files: List[UploadFile] = File(...),
    _user: User = Depends(get_current_user),
) -> Response:
    byte_list: List[bytes] = []
    for f in files:
        data = await f.read()
        try:
            validate_pdf_bytes(data)
        except PDFValidationError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
        byte_list.append(data)

    merged = merge_pdfs(byte_list)
    return Response(
        content=merged,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="merged.pdf"'},
    )


@router.post("/tools/sanitize-svg")
async def api_sanitize_svg(
    file: UploadFile = File(...),
    _user: User = Depends(get_current_user),
) -> dict:
    raw = (await file.read()).decode("utf-8", errors="strict")
    clean = sanitize_svg(raw)
    return {"svg_markup": clean}


@router.post("/tools/validate-image")
async def api_validate_image(
    file: UploadFile = File(...),
    _user: User = Depends(get_current_user),
) -> dict:
    raw = await file.read()
    fmt, width, height = validate_image_bytes(raw)
    mime = f"image/{'jpeg' if fmt == 'jpeg' else fmt}"
    b64 = base64.b64encode(raw).decode("ascii")
    return {
        "format": fmt,
        "width": width,
        "height": height,
        "data_url": f"data:{mime};base64,{b64}",
    }
