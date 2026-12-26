"""Visual regression suite testing all 9 representative PDF fixture types."""

from __future__ import annotations

import io
import math

import pymupdf as fitz
import pytest
from PIL import Image, ImageChops

from app.schemas.pdf import ExportRequest, OverlayLayerOp
from app.services.pdf_exporter import export_pdf_bytes


def _build_fixture(kind: str) -> bytes:
    doc = fitz.open()
    page = doc.new_page(width=595, height=842)

    if kind == "simple_text":
        page.insert_text(fitz.Point(72, 72), "Simple Document Title", fontsize=18)
        page.insert_text(fitz.Point(72, 110), "Body paragraph line for regression testing.", fontsize=12)
    elif kind == "multi_column":
        page.insert_textbox(fitz.Rect(50, 60, 270, 400), "Left column content " * 12, fontsize=11)
        page.insert_textbox(fitz.Rect(320, 60, 540, 400), "Right column content " * 12, fontsize=11)
    elif kind == "table_heavy":
        shape = page.new_shape()
        for r in range(5):
            for c in range(4):
                cell = fitz.Rect(60 + c * 115, 70 + r * 35, 175 + c * 115, 105 + r * 35)
                shape.draw_rect(cell)
                page.insert_text(fitz.Point(cell.x0 + 6, cell.y0 + 22), f"R{r}C{c}", fontsize=10)
        shape.finish(color=(0.2, 0.2, 0.2), width=1)
        shape.commit()
    elif kind == "embedded_images":
        img = Image.new("RGB", (180, 120), color=(40, 130, 210))
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        page.insert_image(fitz.Rect(72, 72, 252, 192), stream=buf.getvalue())
    elif kind == "custom_fonts":
        page.insert_text(fitz.Point(72, 72), "Helvetica Bold", fontname="hebo", fontsize=16)
        page.insert_text(fitz.Point(72, 104), "Times Italic", fontname="tiit", fontsize=16)
        page.insert_text(fitz.Point(72, 136), "Courier Monospace", fontname="cour", fontsize=14)
    elif kind == "scanned_pdf":
        img = Image.new("RGB", (400, 500), color=(245, 245, 240))
        buf = io.BytesIO()
        img.save(buf, format="JPEG")
        page.insert_image(fitz.Rect(50, 50, 545, 792), stream=buf.getvalue())
    elif kind == "rotated_pages":
        page.insert_text(fitz.Point(100, 120), "Rotated 90 Degrees", fontsize=16)
        page.set_rotation(90)
    elif kind == "transparent_graphics":
        shape = page.new_shape()
        shape.draw_circle(fitz.Point(200, 200), 70)
        shape.finish(fill=(0.2, 0.5, 0.9), fill_opacity=0.35, color=None)
        shape.draw_circle(fitz.Point(250, 200), 70)
        shape.finish(fill=(0.9, 0.2, 0.3), fill_opacity=0.35, color=None)
        shape.commit()
    elif kind == "mixed_layout":
        page.insert_text(fitz.Point(72, 60), "Mixed Layout Header", fontname="hebo", fontsize=18)
        shape = page.new_shape()
        shape.draw_rect(fitz.Rect(72, 90, 520, 160))
        shape.finish(fill=(0.94, 0.96, 1.0), color=(0.2, 0.3, 0.7), width=1.5)
        shape.commit()
        img = Image.new("RGB", (100, 60), color=(16, 185, 129))
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        page.insert_image(fitz.Rect(82, 100, 182, 150), stream=buf.getvalue())

    out = doc.tobytes()
    doc.close()
    return out


def _rms_diff_outside_edit_box(orig_bytes: bytes, exp_bytes: bytes, mask_rect_pt: fitz.Rect) -> float:
    d1 = fitz.open(stream=orig_bytes, filetype="pdf")
    d2 = fitz.open(stream=exp_bytes, filetype="pdf")
    try:
        pix1 = d1[0].get_pixmap(dpi=100)
        pix2 = d2[0].get_pixmap(dpi=100)
        im1 = Image.frombytes("RGB", [pix1.width, pix1.height], pix1.samples)
        im2 = Image.frombytes("RGB", [pix2.width, pix2.height], pix2.samples)
        assert im1.size == im2.size

        # Mask out the intentionally edited bottom-right overlay region
        scale = 100.0 / 72.0
        box = (
            int(mask_rect_pt.x0 * scale) - 4,
            int(mask_rect_pt.y0 * scale) - 4,
            int(mask_rect_pt.x1 * scale) + 4,
            int(mask_rect_pt.y1 * scale) + 4,
        )
        for im in (im1, im2):
            for x in range(max(0, box[0]), min(im.width, box[2])):
                for y in range(max(0, box[1]), min(im.height, box[3])):
                    im.putpixel((x, y), (255, 255, 255))

        diff = ImageChops.difference(im1, im2)
        hist = diff.histogram()
        sq = sum(hist[i] * ((i % 256) ** 2) for i in range(len(hist)))
        return math.sqrt(sq / float(im1.width * im1.height * 3))
    finally:
        d1.close()
        d2.close()


@pytest.mark.parametrize(
    "fixture_kind",
    [
        "simple_text",
        "multi_column",
        "table_heavy",
        "embedded_images",
        "custom_fonts",
        "scanned_pdf",
        "rotated_pages",
        "transparent_graphics",
        "mixed_layout",
    ],
)
def test_visual_regression_preserves_unaffected_regions(fixture_kind: str):
    orig = _build_fixture(fixture_kind)
    d = fitz.open(stream=orig, filetype="pdf")
    pw, ph = d[0].rect.width, d[0].rect.height
    d.close()
    # Place non-destructive badge in bottom-right corner of visible page
    edit_rect = fitz.Rect(pw - 180, ph - 80, pw - 20, ph - 30)
    req = ExportRequest(
        overlays=[
            OverlayLayerOp(
                id="vr-badge",
                type="shape",
                page_index=0,
                x=edit_rect.x0,
                y=edit_rect.y0,
                width=edit_rect.width,
                height=edit_rect.height,
                shape_kind="rounded_rect",
                fill_color="#4f46e5",
                stroke_color="#312e81",
            )
        ]
    )
    exported = export_pdf_bytes(orig, req)
    rms = _rms_diff_outside_edit_box(orig, exported, edit_rect)
    assert rms < 1.0, f"Unexpected visual drift ({rms}) in unaffected regions for {fixture_kind}"
