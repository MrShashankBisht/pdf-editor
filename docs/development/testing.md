# Testing & Quality Assurance

## Backend Test Suite (`backend/tests/`)

```bash
cd backend
.venv/bin/pytest -v
.venv/bin/ruff check app tests
```

- `test_pdf_engine.py`: PDF signature/encryption validation, SVG XSS sanitization, image verification, document inspection, native text replacement, overlay export, image replacement, AES-256 export, page operations, merge/split/compress, find/replace, and secure redaction verification.
- `test_api_integration.py`: Full HTTP lifecycle (`auth -> upload -> inspect -> search -> ownership isolation -> session save/version -> redaction verify -> export & reopen -> restore original`).
- `test_visual_regression.py`: Generates 9 representative PDF fixtures (`simple_text`, `multi_column`, `table_heavy`, `embedded_images`, `custom_fonts`, `scanned_pdf`, `rotated_pages`, `transparent_graphics`, `mixed_layout`), exports edits, renders 100 DPI bitmaps via PyMuPDF, and asserts RMS pixel drift `< 1.0` across all unaffected areas.

## Frontend Test Suite (`frontend/tests/`)

```bash
cd frontend
npm run typecheck
npm run lint
npm test
npm run build
```

- `coordinates.test.ts`: PDF <-> Screen scaling, clamping, grid snapping, and alignment guides.
- `editorStore.test.ts`: Layer z-ordering, grouping, copy/paste, and undo/redo stacks.
- `pdfLibClient.test.ts`: In-memory `pdf-lib` creation, overlay compositing, reopening, and SVG preview sanitization.
