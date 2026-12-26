# System Architecture

## Architectural Decisions & Trade-offs

| Layer | Selection | Rationale & Trade-off |
| :--- | :--- | :--- |
| Frontend UI | React 18 + TypeScript + Vite + Tailwind CSS | Strong typing, fast HMR, clean subpath bundling (`VITE_BASE_PATH=/pdfeditor/`). |
| State & Undo/Redo | Zustand | Minimal boilerplate, snapshot-based undo/redo across layers, text edits, and redactions. |
| PDF Rendering | `pdfjs-dist` (bundled worker) | Accurate Canvas2D rendering with CropBox/rotation support; worker bundled locally via Vite `?url` to avoid CDN/CSP issues. |
| Client Hybrid PDF | `pdf-lib` | Lightweight client-side page counts & fast overlay generation; paired with server engine for native editing & redaction. |
| Backend API & PDF Engine | FastAPI (Python 3.12) + PyMuPDF + pikepdf + Pillow | Unified Python runtime (~120 MB RAM vs ~900 MB for JVM + Python sidecar), C-speed native PDF manipulation (`fitz`) and QPDF AES-256/metadata control (`pikepdf`). Note: PyMuPDF uses AGPLv3/commercial licensing; QPDF/pikepdf uses Apache 2.0. |
| Persistence | PostgreSQL 16 + Private Volume / S3 Abstraction | Transactional document metadata, editing session JSON, version history, and audit trail separated from immutable PDF binary blobs. |

## System Diagram

```mermaid
flowchart TD
    subgraph Client ["Frontend Modules (React + Vite)"]
        UI["TopToolbar / LeftSidebar / RightPropertiesPanel"]
        Store["Zustand EditorStore (History + Layers + Edits)"]
        Viewer["PdfWorkspace + Lazy PdfPageView (4-Layer Canvas)"]
        API["Typed API Client (JWT Bearer)"]
        UI --> Store
        Viewer --> Store
        UI --> API
    end

    subgraph Server ["Backend Modules (FastAPI)"]
        Auth["Auth Router (Guest + Registered JWT)"]
        Docs["Documents Router (Upload, Inspect, Session, Versions, Export)"]
        Ops["Operations Router (Pages, Split, Merge, Compress, Find/Replace)"]
        Engine["PDF Engine (pdf_inspector, pdf_exporter, pdf_redactor, pdf_operations)"]
        Sec["Security (Magic Bytes, Rate Limiter, SVG Sanitizer)"]
        Auth --> Sec
        Docs --> Engine
        Ops --> Engine
    end

    API -->|HTTPS /pdfeditor/api/v1| Auth
    API -->|HTTPS /pdfeditor/api/v1| Docs
    API -->|HTTPS /pdfeditor/api/v1| Ops
    Engine --> Storage[("Private Storage (originals / working / versions)")]
    Docs --> Postgres[("PostgreSQL 16")]
```

## Known Limitations & Unsupported PDF Structures

- **Scanned / Image-only PDFs:** Contain no semantic text objects; existing text inspection yields zero text blocks, so users add text or whiteout/redact overlays explicitly rather than mutating non-existent text streams.
- **Custom Subsetted Fonts:** Embedded PDF subset fonts may lack glyphs for newly typed characters or prohibit re-embedding by license flags; the engine preserves original unaffected runs and maps edited text to clean Base14/CSS fallback fonts (`Helvetica`, `Times New Roman`, `Courier New`).
- **Complex XFA Forms / Cryptographic PKCS#7 Signatures:** XFA dynamic forms and existing cryptographic digital signatures are preserved only when unedited; modifying signed content invalidates existing third-party digital signatures by PDF specification.
