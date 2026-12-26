# Professional PDF Editor — ShashankBisht.com

A full-stack, browser-based PDF editor engineered for precision layout preservation, content-aware native text replacement, Canva/Photoshop-style layer management, image replacement, vector shapes & SVG icons, verified secure redaction, annotations, and versioned document persistence.

- **Production URL:** https://shashankbisht.com/pdfeditor
- **Repository:** `MrShashankBisht/pdf-editor` (private)

## Core Capabilities

- **Document Management:** Drag-and-drop upload, magic-byte & structural validation, password-protected PDF unlocking, page thumbnails, drag-and-drop page reordering, rotation, duplication, deletion, blank page insertion, cross-PDF page import, document rename, session autosave & resume, and full version history with original PDF recovery.
- **Content-Aware Text Editing:** Inspects PDF text runs, bounding boxes, font metadata, sizes, and colors via PyMuPDF; supports **Strategy 1 (Native PDF text replacement)** and **Strategy 2 (Non-destructive overlay editing)**, plus rich new text boxes with alignment, line spacing, tracking, backgrounds, borders, rotation, and opacity.
- **Image, Shape & Icon Editing:** Upload/insert PNG, JPEG, WebP images with crop, flip H/V, aspect ratio lock, opacity, borders; replace or remove existing embedded PDF images; draw vector shapes (rectangle, rounded rect, circle, ellipse, line, arrow, triangle, polygon, star, freehand ink); built-in & sanitized custom SVG icon support.
- **Layer Management:** Photoshop/Canva-style layer stack with visibility, locking, renaming, duplication, z-order controls, group/ungroup, multi-select, and toggleable recoverable Original PDF Content layer.
- **Hide, Whiteout & Verified Secure Redaction:** Configurable whiteout covers vs. true PyMuPDF + pikepdf redaction that permanently strips underlying glyphs, image pixels, overlapping graphics, and metadata—verified by reopening and scanning the exported PDF.
- **Annotations & Advanced Operations:** Highlight, underline, strikethrough, sticky notes, comments, stamps, drawn signatures, measurements, search & find/replace, watermarks, headers & footers, page numbers, page labels, PDF merge/split/compress/flatten, and AES-256 encryption.

## Architecture Overview

```mermaid
flowchart LR
    U["Browser (React + TypeScript + PDF.js + Zustand)"] -->|HTTPS /pdfeditor/| N["Host Nginx Reverse Proxy (TLS 1.2/1.3)"]
    N -->|Static SPA Assets| F["Frontend Container (127.0.0.1:8401)"]
    N -->|/pdfeditor/api/| B["FastAPI Backend (127.0.0.1:8402)"]
    B -->|PyMuPDF + pikepdf + Pillow| P["PDF Processing Engine"]
    B -->|Async SQLAlchemy| DB[("PostgreSQL 16")]
    B -->|Private Volumes / S3| ST[("Document Storage")]
```

## Documentation Index

- [System Architecture](docs/architecture/system-architecture.md)
- [PDF Rendering Pipeline](docs/architecture/pdf-rendering.md)
- [PDF Editing Engine](docs/architecture/pdf-editing-engine.md)
- [Layer Management](docs/architecture/layer-management.md)
- [End-to-End Data Flow](docs/architecture/data-flow.md)
- [Server Deployment Guide](docs/deployment/aws-or-server-deployment.md)
- [Nginx Configuration](docs/deployment/nginx-configuration.md)
- [CI/CD Pipeline](docs/deployment/cicd.md)
- [Security Model](docs/security/security-model.md)
- [Local Development Setup](docs/development/local-setup.md)
- [Testing & Visual Regression](docs/development/testing.md)
