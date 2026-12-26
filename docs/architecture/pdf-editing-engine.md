# PDF Editing Engine

## Dual Editing Strategy

The backend engine (`backend/app/services/pdf_exporter.py` and `pdf_redactor.py`) implements two explicit editing strategies without ever rasterizing unaffected content:

1. **Strategy 1 — Native PDF Editing (`mode: "native"`):**
   - Inspects text blocks via `page.get_text("dict")` preserving font family, size, sRGB color, bold/italic flags, line height, and bounding box (`orig_bbox`).
   - On export, removes ONLY the original glyphs inside `orig_bbox` using `page.add_redact_annot(orig, fill=None)` + `page.apply_redactions(images=PDF_REDACT_IMAGE_NONE, graphics=PDF_REDACT_LINE_ART_NONE)`, preserving surrounding borders, table gridlines, vectors, and images.
   - Inserts updated styled text via `insert_htmlbox` (or `insert_textbox` when rotated).
2. **Strategy 2 — Non-Destructive Overlay Editing (`mode: "overlay"`):**
   - Preserves the underlying PDF content stream intact and composites new layers (text boxes, shapes, sanitized SVG icons, cropped/flipped images, whiteout covers, annotations) above the original page.

## Export Pipeline

```mermaid
flowchart LR
    Src["Working PDF Bytes"] --> Txt["Apply Native & Overlay Text Replacements"]
    Txt --> Img["Apply Image Replacements"]
    Img --> Ov["Composite Ordered Overlay Layers (Shapes, Icons, Text, Annotations)"]
    Ov --> DocWide["Apply Watermark, Headers/Footers, Page Numbers"]
    DocWide --> Red["Apply Secure Redactions (Strip Glyphs + Pixels + Line Art)"]
    Red --> Sec["Optional Flatten, Compress (deflate+garbage=4), Metadata Scrub, AES-256 Encrypt"]
    Sec --> Ver["Post-Export Redaction Verification Scan"]
```
