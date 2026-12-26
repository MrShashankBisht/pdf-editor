# End-to-End Data Flow

## Upload, Inspection & Editing Flow

```mermaid
sequenceDiagram
    actor User
    participant FE as Frontend (React + PDF.js)
    participant API as FastAPI Backend
    participant Store as Storage + PostgreSQL

    User->>FE: Drag & Drop PDF
    FE->>API: POST /api/v1/documents/upload
    API->>API: Validate %PDF- signature, size, structure
    API->>Store: Save immutable original + working copy + v1 snapshot
    API-->>FE: DocumentDetailOut (id, page_count)
    FE->>API: GET /documents/{id}/file & /inspect
    API-->>FE: PDF binary stream + text_blocks + images
    FE->>FE: Render Page Canvas + Interactive Layers
    User->>FE: Edit text, add shapes, mark redactions
    FE->>API: PUT /documents/{id}/session (Autosave)
    User->>FE: Click Export PDF
    FE->>API: POST /documents/{id}/export
    API->>API: Apply native edits, overlays, redactions + verify
    API-->>FE: Edited PDF + X-Redaction-Verified header
```
