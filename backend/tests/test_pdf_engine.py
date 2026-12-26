"""Unit tests for PDF validation, inspection, native editing, redaction, and page ops."""

from __future__ import annotations

import io

import pikepdf
import pymupdf as fitz
import pytest
from fastapi import HTTPException
from PIL import Image

from app.core.security import PDFValidationError, validate_image_bytes, validate_pdf_bytes
from app.schemas.pdf import (
    ExportRequest,
    FindReplaceRequest,
    HeaderFooterOp,
    ImageReplacementOp,
    OverlayLayerOp,
    PageLabelsRequest,
    PageNumberOp,
    RedactionAreaOp,
    SecurityExportOptions,
    TextReplacementOp,
    WatermarkOp,
)
from app.services.pdf_exporter import export_pdf_bytes
from app.services.pdf_inspector import inspect_document, search_text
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
    unlock_pdf_bytes,
)
from app.services.pdf_redactor import verify_redactions
from app.services.svg_sanitizer import sanitize_svg
from tests.conftest import make_png_data_url, make_sample_pdf


def test_validate_pdf_rejects_spoofed_and_empty_files():
    with pytest.raises(PDFValidationError) as exc1:
        validate_pdf_bytes(b"")
    assert exc1.value.code == "EMPTY_FILE"

    with pytest.raises(PDFValidationError) as exc2:
        validate_pdf_bytes(b"<html>not a pdf</html>")
    assert exc2.value.code == "INVALID_SIGNATURE"


def test_validate_encrypted_pdf_requires_and_accepts_password():
    locked = make_sample_pdf(pages=1, encrypt_password="secret123")
    with pytest.raises(PDFValidationError) as exc:
        validate_pdf_bytes(locked)
    assert exc.value.code == "PASSWORD_REQUIRED"

    pages, was_enc, _ = validate_pdf_bytes(locked, password="secret123")
    assert pages == 1
    assert was_enc is True

    unlocked = unlock_pdf_bytes(locked, "secret123")
    pages2, was_enc2, _ = validate_pdf_bytes(unlocked)
    assert pages2 == 1
    assert was_enc2 is False


def test_svg_sanitizer_and_image_validation():
    dirty = (
        '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)">'
        '<script>evil()</script><a href="javascript:alert(2)"><circle cx="5" cy="5" r="4"/></a></svg>'
    )
    clean = sanitize_svg(dirty)
    assert "<script" not in clean.lower()
    assert "onload" not in clean.lower()
    assert "javascript:" not in clean.lower()
    assert "circle" in clean

    img = Image.new("RGB", (40, 30), color=(10, 20, 30))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    fmt, w, h = validate_image_bytes(buf.getvalue())
    assert fmt == "png"
    assert (w, h) == (40, 30)

    with pytest.raises(HTTPException):
        validate_image_bytes(b"not an image")


def test_inspect_and_search_document():
    pdf_bytes = make_sample_pdf(pages=2, with_image=True)
    info = inspect_document(pdf_bytes, "doc-1")
    assert info.page_count == 2
    assert len(info.pages[0].text_blocks) >= 1
    assert len(info.pages[0].images) == 1

    hits = search_text(pdf_bytes, "Acme Corp")
    assert hits.total_hits == 2


def test_native_text_replacement_and_overlay_export():
    pdf_bytes = make_sample_pdf(pages=1, text_lines=["Hello Original World", "Keep Unchanged Line"])
    info = inspect_document(pdf_bytes, "doc-2")
    target_block = next(b for b in info.pages[0].text_blocks if "Hello Original" in b.text)

    req = ExportRequest(
        text_replacements=[
            TextReplacementOp(
                page_index=0,
                orig_bbox=target_block.bbox,
                new_text="Hello Updated World",
                font_family="Helvetica",
                font_size=14,
                color_hex="#1d4ed8",
                bold=True,
                mode="native",
            )
        ],
        overlays=[
            OverlayLayerOp(
                id="s1",
                type="shape",
                page_index=0,
                x=100,
                y=350,
                width=120,
                height=60,
                shape_kind="star",
                fill_color="#fde047",
                stroke_color="#ca8a04",
            ),
            OverlayLayerOp(
                id="t1",
                type="text",
                page_index=0,
                x=100,
                y=440,
                width=220,
                height=40,
                text="Inserted New Text",
                font_size=13,
                color="#111827",
                background_color="#f1f5f9",
                border_color="#475569",
                border_width=1,
            ),
        ],
        watermark=WatermarkOp(text="DRAFT"),
        header_footer=HeaderFooterOp(header_center="Header Title", footer_right="Confidential"),
        page_numbers=PageNumberOp(position="bottom-center"),
    )

    exported = export_pdf_bytes(pdf_bytes, req)
    doc = fitz.open(stream=exported, filetype="pdf")
    full_text = doc[0].get_text("text")
    doc.close()

    assert "Hello Original World" not in full_text
    assert "Hello Updated World" in full_text
    assert "Keep Unchanged Line" in full_text
    assert "Inserted New Text" in full_text
    assert "DRAFT" in full_text
    assert "Page 1 of 1" in full_text


def test_secure_redaction_permanently_removes_underlying_text():
    pdf_bytes = make_sample_pdf(
        pages=1,
        text_lines=["Public Line", "SSN: 999-88-7777 Secret"],
    )
    info = inspect_document(pdf_bytes, "doc-red")
    secret_block = next(b for b in info.pages[0].text_blocks if "999-88-7777" in b.text)

    req = ExportRequest(
        redactions=[
            RedactionAreaOp(
                page_index=0,
                bbox=secret_block.bbox,
                fill_color="#000000",
                overlay_text="REDACTED",
            )
        ],
        security=SecurityExportOptions(scrub_metadata=True),
    )

    exported = export_pdf_bytes(pdf_bytes, req)
    verification = verify_redactions(exported, req.redactions, check_metadata_scrubbed=True)
    assert verification.verified is True
    assert verification.leaked_text_hits == []
    assert verification.metadata_scrubbed is True

    doc = fitz.open(stream=exported, filetype="pdf")
    text_after = doc[0].get_text("text")
    doc.close()
    assert "999-88-7777" not in text_after
    assert "Public Line" in text_after


def test_image_replacement_and_encryption_export():
    pdf_bytes = make_sample_pdf(pages=1, with_image=True)
    info = inspect_document(pdf_bytes, "doc-img")
    img_info = info.pages[0].images[0]

    req = ExportRequest(
        image_replacements=[
            ImageReplacementOp(
                page_index=0,
                orig_bbox=img_info.bbox,
                image_data_url=make_png_data_url((20, 180, 90)),
                flip_x=True,
                border_color="#111827",
                border_width=2,
            )
        ],
        security=SecurityExportOptions(encrypt_password="lockme", compress=True),
    )

    exported = export_pdf_bytes(pdf_bytes, req)
    with pytest.raises(pikepdf.PasswordError):
        pikepdf.open(io.BytesIO(exported))

    with pikepdf.open(io.BytesIO(exported), password="lockme") as pdf:
        assert len(pdf.pages) == 1


def test_page_operations_merge_split_compress_find_replace():
    pdf2 = make_sample_pdf(pages=2, text_lines=["Alpha Beta", "Gamma Delta"])

    reordered = reorder_pages(pdf2, [1, 0])
    assert inspect_document(reordered, "r").pages[0].text_blocks[0].text.startswith("P2")

    rotated = rotate_pages(pdf2, [0], 90)
    assert inspect_document(rotated, "rot").pages[0].rotation == 90

    duped = duplicate_page(pdf2, 0)
    assert inspect_document(duped, "dup").page_count == 3

    deleted = delete_pages(duped, [1])
    assert inspect_document(deleted, "del").page_count == 2

    blanked = insert_blank_page(pdf2, 0, 595, 842)
    assert inspect_document(blanked, "bl").page_count == 3

    imported = import_pages_from_pdf(pdf2, make_sample_pdf(pages=1), insert_at=1)
    assert inspect_document(imported, "imp").page_count == 3

    merged = merge_pdfs([pdf2, make_sample_pdf(pages=1)])
    assert inspect_document(merged, "m").page_count == 3

    extracted = split_pdf(merged, [0, 2])
    assert inspect_document(extracted, "s").page_count == 2

    compressed = compress_pdf(merged)
    assert len(compressed) > 0

    labeled = set_page_labels(pdf2, PageLabelsRequest(start_page=0, style="R", prefix="Sec-"))
    assert inspect_document(labeled, "lbl").pages[0].label == "Sec-I"

    replaced_bytes, summary = find_and_replace_text(
        pdf2, FindReplaceRequest(find_text="Alpha", replace_text="Omega")
    )
    assert summary.replacements_made == 2
    assert "Omega" in fitz.open(stream=replaced_bytes, filetype="pdf")[0].get_text("text")
