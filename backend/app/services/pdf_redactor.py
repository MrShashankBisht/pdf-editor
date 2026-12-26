"""True secure PDF redaction and post-redaction verification."""

from __future__ import annotations

import io
from typing import Any, Dict, List, Tuple

import pikepdf
import pymupdf as fitz

from app.schemas.pdf import RedactionAreaOp, RedactionVerifyResult


def hex_to_rgb01(color_hex: str) -> Tuple[float, float, float]:
    """Convert #RRGGBB hex string to normalized (r, g, b) floats in [0, 1]."""
    raw = color_hex.strip().lstrip("#")
    if len(raw) == 3:
        raw = "".join(ch * 2 for ch in raw)
    if len(raw) != 6:
        return (0.0, 0.0, 0.0)
    try:
        r = int(raw[0:2], 16) / 255.0
        g = int(raw[2:4], 16) / 255.0
        b = int(raw[4:6], 16) / 255.0
        return (r, g, b)
    except ValueError:
        return (0.0, 0.0, 0.0)


def apply_secure_redactions(
    doc: fitz.Document,
    redactions: List[RedactionAreaOp],
    scrub_metadata: bool = False,
) -> None:
    """
    Permanently remove underlying text, touching image pixels, and annotations
    from the PDF content streams for every specified redaction rectangle.
    """
    by_page: Dict[int, List[RedactionAreaOp]] = {}
    for red in redactions:
        if 0 <= red.page_index < doc.page_count:
            by_page.setdefault(red.page_index, []).append(red)

    for page_index, items in by_page.items():
        page = doc[page_index]
        for item in items:
            rect = fitz.Rect(item.bbox)
            fill = hex_to_rgb01(item.fill_color)
            page.add_redact_annot(
                rect,
                text=item.overlay_text or "",
                fill=fill,
                text_color=(1.0, 1.0, 1.0),
            )
        # Remove underlying text, overlapping image pixels, and touching line art
        page.apply_redactions(
            images=fitz.PDF_REDACT_IMAGE_PIXELS,
            graphics=fitz.PDF_REDACT_LINE_ART_REMOVE_IF_TOUCHED,
        )

    if scrub_metadata:
        doc.set_metadata({})
        try:
            doc.del_xml_metadata()
        except Exception:
            pass


def scrub_pdf_metadata_pikepdf(pdf_bytes: bytes) -> bytes:
    """Remove Document Info dictionary entries and XMP metadata via pikepdf."""
    with pikepdf.open(io.BytesIO(pdf_bytes)) as pdf:
        for key in list(pdf.docinfo.keys()):
            del pdf.docinfo[key]
        if "/Metadata" in pdf.Root:
            del pdf.Root["/Metadata"]
        out = io.BytesIO()
        pdf.save(out)
        return out.getvalue()


def verify_redactions(
    exported_pdf_bytes: bytes,
    redactions: List[RedactionAreaOp],
    check_metadata_scrubbed: bool = False,
) -> RedactionVerifyResult:
    """
    Reopen exported PDF bytes and verify that no recoverable text characters
    remain inside the redacted bounding rectangles.
    """
    doc = fitz.open(stream=exported_pdf_bytes, filetype="pdf")
    leaks: List[Dict[str, Any]] = []
    try:
        for red in redactions:
            if not (0 <= red.page_index < doc.page_count):
                continue
            page = doc[red.page_index]
            # Shrink check box by 1pt to avoid adjacent untouched edge characters
            r = fitz.Rect(red.bbox)
            if r.width > 4 and r.height > 4:
                check_rect = fitz.Rect(r.x0 + 1, r.y0 + 1, r.x1 - 1, r.y1 - 1)
            else:
                check_rect = r
            found_text = page.get_text("text", clip=check_rect).strip()
            # Ignore intentional overlay_text if user explicitly specified replacement label
            if found_text and found_text != (red.overlay_text or "").strip():
                leaks.append(
                    {
                        "page_index": red.page_index,
                        "bbox": red.bbox,
                        "leaked_text": found_text,
                    }
                )

        meta_clean = True
        if check_metadata_scrubbed:
            meta = doc.metadata or {}
            # Ignore PyMuPDF read-only container attributes ('format', 'encryption')
            non_empty = {
                k: v for k, v in meta.items() if v and k not in ("format", "encryption")
            }
            meta_clean = len(non_empty) == 0

        return RedactionVerifyResult(
            verified=len(leaks) == 0 and (meta_clean if check_metadata_scrubbed else True),
            redacted_regions_count=len(redactions),
            leaked_text_hits=leaks,
            metadata_scrubbed=meta_clean,
        )
    finally:
        doc.close()
