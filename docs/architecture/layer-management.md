# Layer Management Architecture

Every edit on a PDF page is modeled in Zustand (`frontend/src/stores/editorStore.ts`) as a structured, independent layer separated from the untouched original PDF source:

- **Base Layer:** `Original PDF Content` (toggleable visibility in the canvas; always recoverable on the server via `original_storage_key` and `POST /documents/{id}/restore-original`).
- **Interactive Layers (`layers[]`):** Text boxes, images, vector shapes, SVG icons, freehand ink paths, whiteout covers, highlights, underlines, strikethroughs, sticky notes, comments, stamps, signatures, and measurements.
- **Native Mutation Layers:** `textEdits[]`, `imageEdits[]`, and `redactions[]` tracked independently with visibility toggles and undo/redo snapshots.

## Layer Operations Supported

- Add, rename, duplicate, delete, hide/show, lock/unlock
- Z-index ordering (`bringToFront`, `sendToBack`, `moveForward`, `moveBackward`)
- Multi-select (`Shift+Click`, `Ctrl/Cmd+A`) and Group / Ungroup (`groupId`)
- Snapshot-based Undo/Redo (`past[]` / `future[]` up to 40 steps) and Copy/Paste (`clipboard[]`)
