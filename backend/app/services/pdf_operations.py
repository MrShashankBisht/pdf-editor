"""Page management and document-level PDF operations."""

from __future__ import annotations

import io
from typing import List, Tuple

import pikepdf
import pymupdf as fitz
from fastapi import HTTPException

from app.schemas.pdf import (
    FindReplaceRequest,
    FindReplaceResponse,
    PageLabelsRequest,
    TextReplacementOp,
)
from app.services.pdf_exporter import _apply_text_replacements


def reorder_pages(pdf_bytes: bytes, page_order: List[int]) -> bytes:
    """Reorder pages according to a zero-based list of page indices."""
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        count = doc.page_count
        if len(page_order) != count or set(page_order) != set(range(count)):
            raise HTTPException(
                status_code=400,
                detail="page_order must be a permutation of all existing page indices.",
            )
        doc.select(page_order)
        return doc.tobytes(deflate=True, garbage=2)
    finally:
        doc.close()


def rotate_pages(pdf_bytes: bytes, page_indices: List[int], angle: int) -> bytes:
    """Rotate selected pages by relative angle (90, 180, 270, -90)."""
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        for idx in page_indices:
            if not (0 <= idx < doc.page_count):
                raise HTTPException(status_code=400, detail=f"Invalid page index {idx}")
            page = doc[idx]
            page.set_rotation((page.rotation + angle) % 360)
        return doc.tobytes(deflate=True, garbage=2)
    finally:
        doc.close()


def duplicate_page(pdf_bytes: bytes, page_index: int) -> bytes:
    """Duplicate a page immediately after itself."""
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        if not (0 <= page_index < doc.page_count):
            raise HTTPException(status_code=400, detail="Invalid page index")
        doc.fullcopy_page(page_index, to=page_index + 1)
        return doc.tobytes(deflate=True, garbage=2)
    finally:
        doc.close()


def delete_pages(pdf_bytes: bytes, page_indices: List[int]) -> bytes:
    """Delete selected pages (at least one page must remain)."""
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        unique_sorted = sorted(set(page_indices), reverse=True)
        if len(unique_sorted) >= doc.page_count:
            raise HTTPException(status_code=400, detail="Cannot delete all pages from document")
        for idx in unique_sorted:
            if not (0 <= idx < doc.page_count):
                raise HTTPException(status_code=400, detail=f"Invalid page index {idx}")
            doc.delete_page(idx)
        return doc.tobytes(deflate=True, garbage=2)
    finally:
        doc.close()


def insert_blank_page(
    pdf_bytes: bytes, after_page_index: int, width: float, height: float
) -> bytes:
    """Insert a blank page after `after_page_index` (-1 inserts at beginning)."""
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        pno = max(0, min(doc.page_count, after_page_index + 1))
        doc.new_page(pno=pno, width=width, height=height)
        return doc.tobytes(deflate=True, garbage=2)
    finally:
        doc.close()


def import_pages_from_pdf(
    target_pdf_bytes: bytes,
    source_pdf_bytes: bytes,
    insert_at: int = -1,
    from_page: int = 0,
    to_page: int = -1,
) -> bytes:
    """Import pages from another PDF into the target PDF."""
    target = fitz.open(stream=target_pdf_bytes, filetype="pdf")
    source = fitz.open(stream=source_pdf_bytes, filetype="pdf")
    try:
        end_idx = source.page_count - 1 if to_page < 0 else min(to_page, source.page_count - 1)
        start_idx = max(0, min(from_page, end_idx))
        start_at = target.page_count if insert_at < 0 else min(insert_at, target.page_count)
        target.insert_pdf(source, from_page=start_idx, to_page=end_idx, start_at=start_at)
        return target.tobytes(deflate=True, garbage=2)
    finally:
        source.close()
        target.close()


def merge_pdfs(pdf_byte_list: List[bytes]) -> bytes:
    """Merge multiple PDF byte streams in order."""
    if len(pdf_byte_list) < 2:
        raise HTTPException(status_code=400, detail="Provide at least two PDFs to merge")
    out = fitz.open()
    try:
        for data in pdf_byte_list:
            src = fitz.open(stream=data, filetype="pdf")
            out.insert_pdf(src)
            src.close()
        return out.tobytes(deflate=True, garbage=3)
    finally:
        out.close()


def split_pdf(pdf_bytes: bytes, page_indices: List[int]) -> bytes:
    """Extract specified page indices into a new PDF document."""
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        valid = [i for i in page_indices if 0 <= i < doc.page_count]
        if not valid:
            raise HTTPException(status_code=400, detail="No valid page indices provided")
        out = fitz.open()
        for idx in valid:
            out.insert_pdf(doc, from_page=idx, to_page=idx)
        result = out.tobytes(deflate=True, garbage=2)
        out.close()
        return result
    finally:
        doc.close()


def compress_pdf(pdf_bytes: bytes) -> bytes:
    """Compress streams, deduplicate objects, and optimize PDF file size without rasterizing text."""
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        return doc.tobytes(
            deflate=True,
            deflate_images=True,
            deflate_fonts=True,
            garbage=4,
            clean=True,
        )
    finally:
        doc.close()


def set_page_labels(pdf_bytes: bytes, req: PageLabelsRequest) -> bytes:
    """Apply PDF PageLabels metadata using fitz."""
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        if req.start_page >= doc.page_count:
            raise HTTPException(status_code=400, detail="start_page exceeds page count")
        doc.set_page_labels(
            [
                {
                    "startpage": req.start_page,
                    "prefix": req.prefix,
                    "style": req.style,
                    "firstpagenum": req.start_number,
                }
            ]
        )
        return doc.tobytes(deflate=True, garbage=2)
    finally:
        doc.close()


def find_and_replace_text(
    pdf_bytes: bytes, req: FindReplaceRequest
) -> Tuple[bytes, FindReplaceResponse]:
    """Find and replace matching text runs across pages while matching style."""
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        target_pages = (
            req.page_indices if req.page_indices is not None else list(range(doc.page_count))
        )
        ops: List[TextReplacementOp] = []
        pages_affected: List[int] = []

        for page_index in target_pages:
            if not (0 <= page_index < doc.page_count):
                continue
            page = doc[page_index]
            rects = page.search_for(req.find_text)
            if not rects:
                continue

            text_dict = page.get_text("dict", flags=fitz.TEXTFLAGS_TEXT)
            spans = [
                sp
                for b in text_dict.get("blocks", [])
                if b.get("type") == 0
                for ln in b.get("lines", [])
                for sp in ln.get("spans", [])
            ]

            page_had_hit = False
            for r in rects:
                # Verify case sensitivity if requested
                matched_text = page.get_text("text", clip=r).strip()
                if req.case_sensitive and req.find_text not in matched_text:
                    continue

                # Find overlapping span to preserve font size & color
                font_size = 11.0
                color_hex = "#000000"
                font_family = "Helvetica"
                bold = False
                italic = False
                for sp in spans:
                    sp_rect = fitz.Rect(sp["bbox"])
                    if sp_rect.intersects(r):
                        font_size = float(sp.get("size", 11.0))
                        c = int(sp.get("color", 0))
                        color_hex = f"#{(c >> 16) & 255:02x}{(c >> 8) & 255:02x}{c & 255:02x}"
                        fname = str(sp.get("font", "Helvetica")).lower()
                        bold = "bold" in fname
                        italic = "italic" in fname or "oblique" in fname
                        if "times" in fname:
                            font_family = "Times New Roman"
                        elif "courier" in fname or "mono" in fname:
                            font_family = "Courier New"
                        break

                ops.append(
                    TextReplacementOp(
                        page_index=page_index,
                        orig_bbox=[r.x0, r.y0, r.x1, r.y1],
                        new_text=req.replace_text,
                        font_family=font_family,
                        font_size=font_size,
                        color_hex=color_hex,
                        bold=bold,
                        italic=italic,
                        mode="native",
                    )
                )
                page_had_hit = True

            if page_had_hit:
                pages_affected.append(page_index)

        if ops:
            _apply_text_replacements(doc, ops)

        out_bytes = doc.tobytes(deflate=True, garbage=2)
        return out_bytes, FindReplaceResponse(
            replacements_made=len(ops),
            pages_affected=pages_affected,
        )
    finally:
        doc.close()


def unlock_pdf_bytes(pdf_bytes: bytes, password: str) -> bytes:
    """Decrypt a password-protected PDF into an unlocked working copy."""
    with pikepdf.open(io.BytesIO(pdf_bytes), password=password) as pdf:
        out = io.BytesIO()
        pdf.save(out)
        return out.getvalue()
