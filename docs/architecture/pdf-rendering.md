# PDF Rendering & Coordinate Architecture

## Coordinate Transformation Layer

All visual objects share a deterministic coordinate pipeline implemented in `frontend/src/utils/coordinates.ts`:

1. **PDF Space (72 DPI Points, Top-Left Origin):** Matches PyMuPDF `page.rect` (`0..width`, `0..height`) and `pdfjs-dist` `page.getViewport({ scale: 1 })`, automatically accounting for page `/Rotate` and `/CropBox`.
2. **Screen / Canvas Space:** `screenPx = pdfPt * zoom`.
3. **Backing Canvas Pixels:** `canvas.width = Math.floor(screenW * dpr)` with `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)` for crisp HiDPI / Retina rendering.

## 4-Layer Page Rendering Pipeline

```mermaid
flowchart TB
    Obs["IntersectionObserver (rootMargin: 400px)"] -->|Visible or Near Viewport| L1["Layer 1: PDF.js Original Page Canvas (Lazy + DPR)"]
    L1 --> L2["Layer 2: Interactive Edits (Text Replacements, Images, Shapes, Icons, Redactions)"]
    L2 --> L3["Layer 3: Selection Bounding Box, 8 Resize Handles & Rotation Handle"]
    L3 --> L4["Layer 4: Alignment Guides, Grid, Rulers, Margins & Search Highlights"]
```

- **Lazy Page Rendering:** Pages outside the viewport + 400px buffer remain lightweight placeholders, preventing memory spikes on large multi-page PDFs.
- **Snap & Alignment Guides:** `computeAlignmentGuides()` snaps dragged objects within 5 PDF points to page centers and sibling edges/centers.
