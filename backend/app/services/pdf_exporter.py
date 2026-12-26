"""PDF export engine combining native PDF editing and non-destructive overlay compositing."""

from __future__ import annotations

import base64
import html
import io
import math
from typing import Dict, List, Optional

import pikepdf
import pymupdf as fitz
from PIL import Image, ImageOps

from app.schemas.pdf import (
    ExportRequest,
    HeaderFooterOp,
    ImageReplacementOp,
    OverlayLayerOp,
    PageNumberOp,
    TextReplacementOp,
    WatermarkOp,
)
from app.services.pdf_redactor import (
    apply_secure_redactions,
    hex_to_rgb01,
    scrub_pdf_metadata_pikepdf,
)
from app.services.svg_sanitizer import sanitize_svg


def _base14_font_name(family: str, bold: bool, italic: bool) -> str:
    """Resolve font family + bold/italic to PDF Base14 font code."""
    f = family.lower()
    if "times" in f or "serif" in f or "georgia" in f:
        if bold and italic:
            return "tibi"
        if bold:
            return "tibo"
        if italic:
            return "tiit"
        return "tiro"
    if "courier" in f or "mono" in f or "consolas" in f:
        if bold and italic:
            return "cobi"
        if bold:
            return "cobo"
        if italic:
            return "coit"
        return "cour"
    # Default sans-serif Helvetica
    if bold and italic:
        return "hebi"
    if bold:
        return "hebo"
    if italic:
        return "heit"
    return "helv"


def _css_font_family(family: str) -> str:
    f = family.lower()
    if "times" in f or "serif" in f or "georgia" in f:
        return "serif"
    if "courier" in f or "mono" in f or "consolas" in f:
        return "monospace"
    return "sans-serif"


def _decode_data_url_image(data_url: str) -> bytes:
    """Decode base64 image data URL into raw bytes."""
    if "," in data_url:
        _, b64 = data_url.split(",", 1)
    else:
        b64 = data_url
    return base64.b64decode(b64)


def _prepare_image_bytes(
    data_url: str,
    flip_x: bool = False,
    flip_y: bool = False,
    crop: Optional[Dict[str, float]] = None,
    opacity: float = 1.0,
) -> bytes:
    """Apply crop, flip, and opacity to an image while preserving resolution."""
    raw = _decode_data_url_image(data_url)
    with Image.open(io.BytesIO(raw)) as img:
        has_alpha = img.mode in ("RGBA", "LA") or "transparency" in img.info
        work = img.convert("RGBA" if (has_alpha or opacity < 1.0) else "RGB")

        if crop:
            w, h = work.size
            cx = max(0.0, min(1.0, float(crop.get("x", 0.0))))
            cy = max(0.0, min(1.0, float(crop.get("y", 0.0))))
            cw = max(0.01, min(1.0 - cx, float(crop.get("width", 1.0))))
            ch = max(0.01, min(1.0 - cy, float(crop.get("height", 1.0))))
            box = (int(cx * w), int(cy * h), int((cx + cw) * w), int((cy + ch) * h))
            if box[2] > box[0] and box[3] > box[1]:
                work = work.crop(box)

        if flip_x:
            work = ImageOps.mirror(work)
        if flip_y:
            work = ImageOps.flip(work)

        if opacity < 1.0 and work.mode == "RGBA":
            r, g, b, a = work.split()
            a = a.point(lambda px: int(px * opacity))
            work = Image.merge("RGBA", (r, g, b, a))

        out = io.BytesIO()
        fmt = "PNG" if work.mode == "RGBA" else "JPEG"
        save_kwargs = {"quality": 95} if fmt == "JPEG" else {"optimize": True}
        work.save(out, format=fmt, **save_kwargs)
        return out.getvalue()


def _render_styled_text_in_rect(
    page: fitz.Page,
    rect: fitz.Rect,
    text: str,
    font_family: str,
    font_size: float,
    color_hex: str,
    background_color: Optional[str] = None,
    border_color: Optional[str] = None,
    border_width: float = 0.0,
    padding: float = 0.0,
    bold: bool = False,
    italic: bool = False,
    underline: bool = False,
    strikethrough: bool = False,
    align: str = "left",
    line_height: float = 1.2,
    char_spacing: float = 0.0,
    opacity: float = 1.0,
    rotation: float = 0.0,
) -> None:
    """Render styled text into a target rectangle with optional background, border, and rotation."""
    if background_color or (border_color and border_width > 0):
        shape = page.new_shape()
        shape.draw_rect(rect)
        shape.finish(
            color=hex_to_rgb01(border_color) if (border_color and border_width > 0) else None,
            fill=hex_to_rgb01(background_color) if background_color else None,
            width=border_width if border_width > 0 else 0,
            fill_opacity=opacity,
            stroke_opacity=opacity,
        )
        shape.commit()

    inner = fitz.Rect(
        rect.x0 + padding,
        rect.y0 + padding,
        max(rect.x0 + padding + 4, rect.x1 - padding),
        max(rect.y0 + padding + 4, rect.y1 - padding),
    )

    # Expand vertical slack slightly so wrapped lines aren't clipped unnecessarily
    render_rect = fitz.Rect(inner.x0, inner.y0, inner.x1, inner.y1 + max(4.0, font_size * 0.5))

    decorations = []
    if underline:
        decorations.append("underline")
    if strikethrough:
        decorations.append("line-through")
    dec_css = f"text-decoration: {' '.join(decorations)};" if decorations else ""

    weight_css = "font-weight: 700;" if bold else "font-weight: 400;"
    style_css = "font-style: italic;" if italic else "font-style: normal;"
    spacing_css = f"letter-spacing: {char_spacing}px;" if char_spacing else ""
    escaped = html.escape(text).replace("\n", "<br/>")
    css_family = _css_font_family(font_family)

    markup = (
        f'<div style="font-family: {css_family}; font-size: {font_size}pt; '
        f"color: {color_hex}; text-align: {align}; line-height: {line_height}; "
        f'opacity: {opacity}; {weight_css} {style_css} {dec_css} {spacing_css}">'
        f"{escaped}</div>"
    )

    if abs(rotation % 360) < 0.1:
        try:
            page.insert_htmlbox(render_rect, markup)
            return
        except Exception:
            pass

    # Fallback / rotated text via insert_textbox
    align_map = {
        "left": fitz.TEXT_ALIGN_LEFT,
        "center": fitz.TEXT_ALIGN_CENTER,
        "right": fitz.TEXT_ALIGN_RIGHT,
        "justify": fitz.TEXT_ALIGN_JUSTIFY,
    }
    rotate_step = int(round(rotation / 90.0) * 90) % 360
    page.insert_textbox(
        render_rect,
        text,
        fontsize=font_size,
        fontname=_base14_font_name(font_family, bold, italic),
        color=hex_to_rgb01(color_hex),
        align=align_map.get(align, fitz.TEXT_ALIGN_LEFT),
        lineheight=line_height,
        rotate=rotate_step,
        fill_opacity=opacity,
    )


def _apply_text_replacements(doc: fitz.Document, ops: List[TextReplacementOp]) -> None:
    """Apply native or overlay text replacements page by page."""
    by_page: Dict[int, List[TextReplacementOp]] = {}
    for op in ops:
        if 0 <= op.page_index < doc.page_count:
            by_page.setdefault(op.page_index, []).append(op)

    for page_index, page_ops in by_page.items():
        page = doc[page_index]
        native_ops = [o for o in page_ops if o.mode == "native"]

        if native_ops:
            for op in native_ops:
                # Clear only the original text run glyphs without altering surrounding lines/images
                orig = fitz.Rect(op.orig_bbox)
                page.add_redact_annot(orig, fill=None)
            page.apply_redactions(
                images=fitz.PDF_REDACT_IMAGE_NONE,
                graphics=fitz.PDF_REDACT_LINE_ART_NONE,
            )

        for op in page_ops:
            target = fitz.Rect(op.target_bbox or op.orig_bbox)
            bg = op.background_color
            if op.mode == "overlay" and not bg:
                bg = "#ffffff"
            if op.new_text == "" and op.mode == "native":
                continue
            _render_styled_text_in_rect(
                page=page,
                rect=target,
                text=op.new_text,
                font_family=op.font_family,
                font_size=op.font_size,
                color_hex=op.color_hex,
                background_color=bg,
                bold=op.bold,
                italic=op.italic,
                underline=op.underline,
                strikethrough=op.strikethrough,
                align=op.align,
                line_height=op.line_height,
                char_spacing=op.char_spacing,
                opacity=op.opacity,
                rotation=op.rotation,
            )


def _apply_image_replacements(doc: fitz.Document, ops: List[ImageReplacementOp]) -> None:
    """Replace or remove existing embedded PDF images inside their original bounding rectangles."""
    by_page: Dict[int, List[ImageReplacementOp]] = {}
    for op in ops:
        if 0 <= op.page_index < doc.page_count:
            by_page.setdefault(op.page_index, []).append(op)

    for page_index, page_ops in by_page.items():
        page = doc[page_index]
        for op in page_ops:
            orig = fitz.Rect(op.orig_bbox)
            page.add_redact_annot(orig, fill=None)
        page.apply_redactions(
            images=fitz.PDF_REDACT_IMAGE_REMOVE,
            graphics=fitz.PDF_REDACT_LINE_ART_NONE,
        )

        for op in page_ops:
            if op.remove_only or not op.image_data_url:
                continue
            rect = fitz.Rect(op.orig_bbox)
            img_bytes = _prepare_image_bytes(
                op.image_data_url,
                flip_x=op.flip_x,
                flip_y=op.flip_y,
                opacity=op.opacity,
            )
            page.insert_image(
                rect,
                stream=img_bytes,
                keep_proportion=op.keep_aspect_ratio,
                rotate=int(round(op.rotation / 90.0) * 90) % 360,
            )
            if op.border_color and op.border_width > 0:
                shape = page.new_shape()
                shape.draw_rect(rect)
                shape.finish(
                    color=hex_to_rgb01(op.border_color),
                    width=op.border_width,
                    stroke_opacity=op.opacity,
                )
                shape.commit()


def _draw_polygon_points(cx: float, cy: float, rx: float, ry: float, sides: int) -> List[fitz.Point]:
    pts = []
    for i in range(sides):
        angle = -math.pi / 2 + (2 * math.pi * i / sides)
        pts.append(fitz.Point(cx + rx * math.cos(angle), cy + ry * math.sin(angle)))
    return pts


def _draw_star_points(cx: float, cy: float, rx: float, ry: float, points_count: int = 5) -> List[fitz.Point]:
    pts = []
    inner_rx, inner_ry = rx * 0.42, ry * 0.42
    for i in range(points_count * 2):
        angle = -math.pi / 2 + (math.pi * i / points_count)
        r_x = rx if i % 2 == 0 else inner_rx
        r_y = ry if i % 2 == 0 else inner_ry
        pts.append(fitz.Point(cx + r_x * math.cos(angle), cy + r_y * math.sin(angle)))
    return pts


def _apply_overlay_layer(page: fitz.Page, layer: OverlayLayerOp) -> None:
    """Render an individual overlay layer onto a PDF page."""
    if not layer.visible:
        return

    rect = fitz.Rect(layer.x, layer.y, layer.x + layer.width, layer.y + layer.height)
    opacity = layer.opacity

    if layer.type == "text":
        _render_styled_text_in_rect(
            page=page,
            rect=rect,
            text=layer.text or "",
            font_family=layer.font_family,
            font_size=layer.font_size,
            color_hex=layer.color,
            background_color=layer.background_color,
            border_color=layer.border_color,
            border_width=layer.border_width,
            padding=layer.padding,
            bold=layer.bold,
            italic=layer.italic,
            underline=layer.underline,
            strikethrough=layer.strikethrough,
            align=layer.align,
            line_height=layer.line_height,
            char_spacing=layer.char_spacing,
            opacity=opacity,
            rotation=layer.rotation,
        )
        return

    if layer.type == "whiteout":
        shape = page.new_shape()
        shape.draw_rect(rect)
        shape.finish(
            color=None,
            fill=hex_to_rgb01(layer.fill_color or layer.background_color or "#ffffff"),
            fill_opacity=opacity,
        )
        shape.commit()
        return

    if layer.type in ("image", "signature") and layer.image_data_url:
        img_bytes = _prepare_image_bytes(
            layer.image_data_url,
            flip_x=layer.flip_x,
            flip_y=layer.flip_y,
            crop=layer.crop,
            opacity=opacity,
        )
        page.insert_image(
            rect,
            stream=img_bytes,
            keep_proportion=False,
            rotate=int(round(layer.rotation / 90.0) * 90) % 360,
        )
        if layer.border_color and layer.border_width > 0:
            shape = page.new_shape()
            shape.draw_rect(rect)
            shape.finish(
                color=hex_to_rgb01(layer.border_color),
                width=layer.border_width,
                stroke_opacity=opacity,
            )
            shape.commit()
        return

    if layer.type == "icon" and layer.svg_markup:
        clean_svg = sanitize_svg(layer.svg_markup)
        # Render SVG at crisp high resolution via PyMuPDF SVG document support
        svg_doc = fitz.open(stream=clean_svg.encode("utf-8"), filetype="svg")
        try:
            pdf_bytes = svg_doc.convert_to_pdf()
            vec_doc = fitz.open("pdf", pdf_bytes)
            page.show_pdf_page(rect, vec_doc, 0, overlay=True)
            vec_doc.close()
        finally:
            svg_doc.close()
        return

    if layer.type == "shape":
        shape = page.new_shape()
        stroke_rgb = hex_to_rgb01(layer.stroke_color) if layer.stroke_color else None
        fill_rgb = hex_to_rgb01(layer.fill_color) if layer.fill_color else None
        kind = layer.shape_kind or "rect"

        if kind == "rect":
            shape.draw_rect(rect)
        elif kind == "rounded_rect":
            r_ratio = min(0.49, max(0.0, layer.corner_radius / max(1.0, min(rect.width, rect.height))))
            shape.draw_rect(rect, radius=r_ratio)
        elif kind in ("circle", "ellipse"):
            shape.draw_oval(rect)
        elif kind == "line":
            if layer.points and len(layer.points) >= 2:
                p1 = fitz.Point(layer.points[0][0], layer.points[0][1])
                p2 = fitz.Point(layer.points[1][0], layer.points[1][1])
            else:
                p1 = fitz.Point(rect.x0, rect.y0 + rect.height / 2)
                p2 = fitz.Point(rect.x1, rect.y0 + rect.height / 2)
            shape.draw_line(p1, p2)
            fill_rgb = None
        elif kind == "arrow":
            if layer.points and len(layer.points) >= 2:
                p1 = fitz.Point(layer.points[0][0], layer.points[0][1])
                p2 = fitz.Point(layer.points[1][0], layer.points[1][1])
            else:
                p1 = fitz.Point(rect.x0, rect.y0 + rect.height / 2)
                p2 = fitz.Point(rect.x1, rect.y0 + rect.height / 2)
            shape.draw_line(p1, p2)
            # Draw arrowhead
            angle = math.atan2(p2.y - p1.y, p2.x - p1.x)
            head_len = max(8.0, layer.stroke_width * 4.0)
            a1 = fitz.Point(
                p2.x - head_len * math.cos(angle - math.pi / 6),
                p2.y - head_len * math.sin(angle - math.pi / 6),
            )
            a2 = fitz.Point(
                p2.x - head_len * math.cos(angle + math.pi / 6),
                p2.y - head_len * math.sin(angle + math.pi / 6),
            )
            shape.draw_polyline([a1, p2, a2])
            fill_rgb = None
        elif kind == "triangle":
            pts = [
                fitz.Point(rect.x0 + rect.width / 2, rect.y0),
                fitz.Point(rect.x1, rect.y1),
                fitz.Point(rect.x0, rect.y1),
            ]
            shape.draw_polyline(pts)
        elif kind == "polygon":
            pts = _draw_polygon_points(
                rect.x0 + rect.width / 2,
                rect.y0 + rect.height / 2,
                rect.width / 2,
                rect.height / 2,
                max(3, layer.sides),
            )
            shape.draw_polyline(pts)
        elif kind == "star":
            pts = _draw_star_points(
                rect.x0 + rect.width / 2,
                rect.y0 + rect.height / 2,
                rect.width / 2,
                rect.height / 2,
                5,
            )
            shape.draw_polyline(pts)

        shape.finish(
            color=stroke_rgb,
            fill=fill_rgb,
            width=layer.stroke_width,
            fill_opacity=opacity,
            stroke_opacity=opacity,
            closePath=kind in ("triangle", "polygon", "star"),
        )
        shape.commit()
        return

    if layer.type == "freehand" and layer.points and len(layer.points) >= 2:
        pts = [fitz.Point(p[0], p[1]) for p in layer.points]
        if layer.save_as_native_annotation:
            annot = page.add_ink_annot([[tuple(p) for p in layer.points]])
            annot.set_colors(stroke=hex_to_rgb01(layer.stroke_color or layer.color))
            annot.set_border(width=layer.stroke_width)
            annot.set_opacity(opacity)
            annot.update()
        else:
            shape = page.new_shape()
            shape.draw_polyline(pts)
            shape.finish(
                color=hex_to_rgb01(layer.stroke_color or layer.color),
                width=layer.stroke_width,
                stroke_opacity=opacity,
                lineCap=1,
                lineJoin=1,
            )
            shape.commit()
        return

    if layer.type == "highlight":
        if layer.save_as_native_annotation:
            annot = page.add_highlight_annot(rect)
            annot.set_colors(stroke=hex_to_rgb01(layer.fill_color or layer.color or "#facc15"))
            annot.set_opacity(opacity if opacity < 1.0 else 0.4)
            annot.update()
        else:
            shape = page.new_shape()
            shape.draw_rect(rect)
            shape.finish(
                fill=hex_to_rgb01(layer.fill_color or layer.color or "#facc15"),
                fill_opacity=opacity if opacity < 1.0 else 0.35,
            )
            shape.commit()
        return

    if layer.type == "underline":
        if layer.save_as_native_annotation:
            annot = page.add_underline_annot(rect)
            annot.set_colors(stroke=hex_to_rgb01(layer.color or "#2563eb"))
            annot.set_opacity(opacity)
            annot.update()
        else:
            shape = page.new_shape()
            shape.draw_line(fitz.Point(rect.x0, rect.y1), fitz.Point(rect.x1, rect.y1))
            shape.finish(color=hex_to_rgb01(layer.color or "#2563eb"), width=1.5, stroke_opacity=opacity)
            shape.commit()
        return

    if layer.type == "strikethrough":
        if layer.save_as_native_annotation:
            annot = page.add_strikeout_annot(rect)
            annot.set_colors(stroke=hex_to_rgb01(layer.color or "#dc2626"))
            annot.set_opacity(opacity)
            annot.update()
        else:
            mid_y = rect.y0 + rect.height / 2
            shape = page.new_shape()
            shape.draw_line(fitz.Point(rect.x0, mid_y), fitz.Point(rect.x1, mid_y))
            shape.finish(color=hex_to_rgb01(layer.color or "#dc2626"), width=1.5, stroke_opacity=opacity)
            shape.commit()
        return

    if layer.type in ("sticky_note", "comment"):
        if layer.save_as_native_annotation:
            annot = page.add_text_annot(
                fitz.Point(rect.x0, rect.y0),
                layer.text or "Comment",
                icon="Note" if layer.type == "sticky_note" else "Comment",
            )
            annot.set_info(title=layer.author or "Editor")
            annot.set_colors(stroke=hex_to_rgb01(layer.fill_color or "#facc15"))
            annot.update()
        else:
            _render_styled_text_in_rect(
                page=page,
                rect=rect,
                text=layer.text or "",
                font_family="Helvetica",
                font_size=10.0,
                color_hex="#111827",
                background_color=layer.fill_color or "#fef08a",
                border_color="#eab308",
                border_width=1.0,
                padding=6.0,
                opacity=opacity,
            )
        return

    if layer.type == "stamp":
        label = (layer.stamp_label or layer.text or "APPROVED").upper()
        stamp_color = layer.color or "#dc2626"
        _render_styled_text_in_rect(
            page=page,
            rect=rect,
            text=label,
            font_family="Helvetica",
            font_size=max(12.0, min(28.0, rect.height * 0.45)),
            color_hex=stamp_color,
            border_color=stamp_color,
            border_width=2.5,
            padding=4.0,
            bold=True,
            align="center",
            opacity=opacity,
            rotation=layer.rotation,
        )
        return

    if layer.type == "measurement":
        p1 = fitz.Point(rect.x0, rect.y0 + rect.height / 2)
        p2 = fitz.Point(rect.x1, rect.y0 + rect.height / 2)
        if layer.points and len(layer.points) >= 2:
            p1 = fitz.Point(layer.points[0][0], layer.points[0][1])
            p2 = fitz.Point(layer.points[1][0], layer.points[1][1])
        dist_pt = math.hypot(p2.x - p1.x, p2.y - p1.y)
        dist_in = dist_pt / 72.0
        dist_mm = dist_in * 25.4
        label = layer.text or f"{dist_pt:.1f} pt ({dist_mm:.1f} mm)"
        shape = page.new_shape()
        shape.draw_line(p1, p2)
        shape.finish(color=hex_to_rgb01(layer.color or "#2563eb"), width=1.5, stroke_opacity=opacity)
        shape.commit()
        mid = fitz.Point((p1.x + p2.x) / 2 - 40, (p1.y + p2.y) / 2 - 14)
        page.insert_text(mid, label, fontsize=9, color=hex_to_rgb01(layer.color or "#2563eb"))


def _apply_watermark(doc: fitz.Document, wm: WatermarkOp) -> None:
    target_pages = wm.pages if wm.pages is not None else list(range(doc.page_count))
    for idx in target_pages:
        if not (0 <= idx < doc.page_count):
            continue
        page = doc[idx]
        rect = page.rect
        center_box = fitz.Rect(
            rect.width * 0.1,
            rect.height * 0.35,
            rect.width * 0.9,
            rect.height * 0.65,
        )
        rotate_step = int(round(wm.rotation / 90.0) * 90) % 360
        page.insert_textbox(
            center_box,
            wm.text,
            fontsize=wm.font_size,
            fontname="hebo",
            color=hex_to_rgb01(wm.color),
            align=fitz.TEXT_ALIGN_CENTER,
            fill_opacity=wm.opacity,
            rotate=rotate_step,
        )


def _apply_header_footer(doc: fitz.Document, hf: HeaderFooterOp) -> None:
    color = hex_to_rgb01(hf.color)
    for page in doc:
        w, h = page.rect.width, page.rect.height
        m = hf.margin_y
        if hf.header_left:
            page.insert_text(fitz.Point(36, m), hf.header_left, fontsize=hf.font_size, color=color)
        if hf.header_center:
            page.insert_textbox(
                fitz.Rect(36, m - hf.font_size, w - 36, m + 6),
                hf.header_center,
                fontsize=hf.font_size,
                color=color,
                align=fitz.TEXT_ALIGN_CENTER,
            )
        if hf.header_right:
            page.insert_textbox(
                fitz.Rect(36, m - hf.font_size, w - 36, m + 6),
                hf.header_right,
                fontsize=hf.font_size,
                color=color,
                align=fitz.TEXT_ALIGN_RIGHT,
            )
        if hf.footer_left:
            page.insert_text(fitz.Point(36, h - m), hf.footer_left, fontsize=hf.font_size, color=color)
        if hf.footer_center:
            page.insert_textbox(
                fitz.Rect(36, h - m - hf.font_size, w - 36, h - m + 6),
                hf.footer_center,
                fontsize=hf.font_size,
                color=color,
                align=fitz.TEXT_ALIGN_CENTER,
            )
        if hf.footer_right:
            page.insert_textbox(
                fitz.Rect(36, h - m - hf.font_size, w - 36, h - m + 6),
                hf.footer_right,
                fontsize=hf.font_size,
                color=color,
                align=fitz.TEXT_ALIGN_RIGHT,
            )


def _apply_page_numbers(doc: fitz.Document, pn: PageNumberOp) -> None:
    total = doc.page_count
    color = hex_to_rgb01(pn.color)
    align_map = {
        "left": fitz.TEXT_ALIGN_LEFT,
        "center": fitz.TEXT_ALIGN_CENTER,
        "right": fitz.TEXT_ALIGN_RIGHT,
    }
    v_pos, h_pos = pn.position.split("-", 1)
    for idx, page in enumerate(doc):
        label = pn.format_template.format(page=idx + pn.start_number, total=total)
        w, h = page.rect.width, page.rect.height
        y0 = 18.0 if v_pos == "top" else h - 28.0
        box = fitz.Rect(36, y0, w - 36, y0 + pn.font_size + 6)
        page.insert_textbox(
            box,
            label,
            fontsize=pn.font_size,
            color=color,
            align=align_map.get(h_pos, fitz.TEXT_ALIGN_CENTER),
        )


def export_pdf_bytes(source_pdf_bytes: bytes, req: ExportRequest) -> bytes:
    """
    Produce an exported PDF preserving original formatting, vector graphics,
    and unaffected text while applying edits, overlays, redactions, and security.
    """
    doc = fitz.open(stream=source_pdf_bytes, filetype="pdf")
    try:
        if req.text_replacements:
            _apply_text_replacements(doc, req.text_replacements)

        if req.image_replacements:
            _apply_image_replacements(doc, req.image_replacements)

        if req.overlays:
            sorted_overlays = sorted(req.overlays, key=lambda o: o.z_index)
            for layer in sorted_overlays:
                if 0 <= layer.page_index < doc.page_count:
                    _apply_overlay_layer(doc[layer.page_index], layer)

        if req.watermark:
            _apply_watermark(doc, req.watermark)

        if req.header_footer:
            _apply_header_footer(doc, req.header_footer)

        if req.page_numbers:
            _apply_page_numbers(doc, req.page_numbers)

        if req.redactions:
            apply_secure_redactions(
                doc,
                req.redactions,
                scrub_metadata=req.security.scrub_metadata,
            )
        elif req.security.scrub_metadata:
            doc.set_metadata({})

        if req.security.flatten_annotations:
            try:
                doc.bake()
            except Exception:
                pass

        save_kwargs = {
            "deflate": True,
            "garbage": 4 if req.security.compress else 2,
            "clean": req.security.compress,
        }
        out_bytes = doc.tobytes(**save_kwargs)
    finally:
        doc.close()

    if req.security.scrub_metadata:
        out_bytes = scrub_pdf_metadata_pikepdf(out_bytes)

    if req.security.encrypt_password:
        with pikepdf.open(io.BytesIO(out_bytes)) as pdf:
            out_buf = io.BytesIO()
            enc = pikepdf.Encryption(
                user=req.security.encrypt_password,
                owner=req.security.owner_password or req.security.encrypt_password,
                R=6,  # AES-256
            )
            pdf.save(out_buf, encryption=enc)
            out_bytes = out_buf.getvalue()

    return out_bytes
