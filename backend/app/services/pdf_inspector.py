"""Content-aware PDF inspection using PyMuPDF (fitz)."""

from __future__ import annotations

import hashlib
from typing import Any, Dict, List

import pymupdf as fitz

from app.schemas.pdf import (
    DocumentInspectionOut,
    ImageInfo,
    PageInspection,
    SearchHit,
    SearchResponse,
    TextBlockInfo,
    TextSpanInfo,
)


def _int_color_to_hex(color_int: int) -> str:
    """Convert PyMuPDF integer sRGB color to #RRGGBB."""
    r = (color_int >> 16) & 0xFF
    g = (color_int >> 8) & 0xFF
    b = color_int & 0xFF
    return f"#{r:02x}{g:02x}{b:02x}"


def _normalize_font_family(font_name: str) -> str:
    """Map raw PDF font subset names (e.g., ABCDEE+TimesNewRomanPS-BoldMT) to readable families."""
    cleaned = font_name.split("+", 1)[-1]
    lower = cleaned.lower()
    if any(k in lower for k in ("times", "georgia", "garamond", "serif")):
        return "Times New Roman"
    if any(k in lower for k in ("courier", "consolas", "mono", "menlo")):
        return "Courier New"
    if any(k in lower for k in ("arial", "helv", "inter", "roboto", "calibri", "sans")):
        return "Helvetica"
    return cleaned.split("-")[0] or "Helvetica"


def inspect_page(page: fitz.Page, page_index: int) -> PageInspection:
    """Extract page geometry, text blocks/spans, and embedded image rects."""
    rect = page.rect
    mediabox = list(page.mediabox)
    cropbox = list(page.cropbox)
    text_dict = page.get_text("dict", flags=fitz.TEXTFLAGS_TEXT)

    text_blocks: List[TextBlockInfo] = []
    for b_idx, block in enumerate(text_dict.get("blocks", [])):
        if block.get("type") != 0:
            continue
        lines = block.get("lines", [])
        if not lines:
            continue

        spans_out: List[TextSpanInfo] = []
        line_texts: List[str] = []

        for line in lines:
            line_chars = []
            for span in line.get("spans", []):
                txt = span.get("text", "")
                if not txt:
                    continue
                line_chars.append(txt)
                flags = int(span.get("flags", 0))
                font_name = str(span.get("font", "Helvetica"))
                lower_font = font_name.lower()
                is_bold = bool(flags & 16) or "bold" in lower_font or "black" in lower_font
                is_italic = bool(flags & 2) or "italic" in lower_font or "oblique" in lower_font
                is_mono = bool(flags & 8) or "mono" in lower_font or "courier" in lower_font
                spans_out.append(
                    TextSpanInfo(
                        text=txt,
                        bbox=[round(float(v), 3) for v in span["bbox"]],
                        origin=[round(float(v), 3) for v in span["origin"]],
                        font_name=font_name,
                        font_family=_normalize_font_family(font_name),
                        font_size=round(float(span.get("size", 12.0)), 2),
                        color_hex=_int_color_to_hex(int(span.get("color", 0))),
                        is_bold=is_bold,
                        is_italic=is_italic,
                        is_monospaced=is_mono,
                        flags=flags,
                    )
                )
            joined = "".join(line_chars)
            if joined:
                line_texts.append(joined)

        full_text = "\n".join(line_texts).strip()
        if not full_text or not spans_out:
            continue

        primary = max(spans_out, key=lambda s: len(s.text))
        bbox = [round(float(v), 3) for v in block["bbox"]]
        approx_lh = 1.2
        if len(lines) > 1 and primary.font_size > 0:
            y_diff = lines[1]["bbox"][1] - lines[0]["bbox"][1]
            if y_diff > 0:
                approx_lh = round(min(max(y_diff / primary.font_size, 0.9), 2.5), 2)

        block_id_seed = f"{page_index}:{b_idx}:{bbox[0]}:{bbox[1]}:{full_text[:24]}"
        block_id = hashlib.sha1(block_id_seed.encode("utf-8")).hexdigest()[:12]

        text_blocks.append(
            TextBlockInfo(
                id=f"tb_{page_index}_{block_id}",
                page_index=page_index,
                text=full_text,
                bbox=bbox,
                font_name=primary.font_name,
                font_family=primary.font_family,
                font_size=primary.font_size,
                color_hex=primary.color_hex,
                is_bold=primary.is_bold,
                is_italic=primary.is_italic,
                line_height=approx_lh,
                spans=spans_out,
            )
        )

    images_out: List[ImageInfo] = []
    seen_img_keys = set()
    for img_tuple in page.get_images(full=True):
        xref = int(img_tuple[0])
        width = int(img_tuple[2])
        height = int(img_tuple[3])
        colorspace = str(img_tuple[5] or "DeviceRGB")
        rects = page.get_image_rects(xref)
        for r_idx, img_rect in enumerate(rects):
            key = (xref, round(img_rect.x0, 2), round(img_rect.y0, 2))
            if key in seen_img_keys:
                continue
            seen_img_keys.add(key)
            images_out.append(
                ImageInfo(
                    id=f"img_{page_index}_{xref}_{r_idx}",
                    xref=xref,
                    page_index=page_index,
                    bbox=[round(float(v), 3) for v in img_rect],
                    width=width,
                    height=height,
                    colorspace=colorspace,
                )
            )

    label = None
    try:
        label = page.get_label() or None
    except Exception:
        label = None

    return PageInspection(
        page_index=page_index,
        width=round(float(rect.width), 3),
        height=round(float(rect.height), 3),
        rotation=int(page.rotation),
        mediabox=[round(float(v), 3) for v in mediabox],
        cropbox=[round(float(v), 3) for v in cropbox],
        label=label,
        text_blocks=text_blocks,
        images=images_out,
    )


def inspect_document(pdf_bytes: bytes, document_id: str) -> DocumentInspectionOut:
    """Inspect all pages of a PDF document."""
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        pages = [inspect_page(doc[i], i) for i in range(doc.page_count)]
        meta: Dict[str, Any] = dict(doc.metadata or {})
        return DocumentInspectionOut(
            document_id=document_id,
            page_count=doc.page_count,
            metadata=meta,
            pages=pages,
        )
    finally:
        doc.close()


def search_text(pdf_bytes: bytes, query: str) -> SearchResponse:
    """Search for text occurrences across all pages with bounding boxes."""
    if not query.strip():
        return SearchResponse(query=query, total_hits=0, hits=[])

    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    hits: List[SearchHit] = []
    try:
        for page_index in range(doc.page_count):
            page = doc[page_index]
            rects = page.search_for(query)
            for rect in rects:
                clip = fitz.Rect(
                    max(0, rect.x0 - 40),
                    max(0, rect.y0 - 8),
                    min(page.rect.width, rect.x1 + 40),
                    min(page.rect.height, rect.y1 + 8),
                )
                snippet = page.get_text("text", clip=clip).strip().replace("\n", " ")
                hits.append(
                    SearchHit(
                        page_index=page_index,
                        bbox=[round(float(v), 3) for v in rect],
                        snippet=snippet or query,
                    )
                )
        return SearchResponse(query=query, total_hits=len(hits), hits=hits)
    finally:
        doc.close()
