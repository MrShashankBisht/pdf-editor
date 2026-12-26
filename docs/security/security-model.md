# Security & Privacy Model

## Threat Mitigations

1. **Untrusted File Uploads:**
   - PDF uploads verify `%PDF-` magic bytes within the first 1024 bytes, enforce `MAX_UPLOAD_SIZE_MB` (100 MB), and parse via both `pikepdf` and `PyMuPDF`. Filenames and client MIME types are never trusted.
   - Image uploads verify PNG/JPEG/WebP signatures and decode via Pillow with `MAX_IMAGE_PIXELS = 80_000_000` to block decompression bombs.
   - Custom SVG icon uploads are parsed with `defusedxml` and stripped of `<script>`, `<foreignObject>`, `on*` event attributes, and external/JavaScript URIs.
2. **Access Control & Authentication:**
   - Every user receives an isolated JWT Bearer identity (guest workspace or registered bcrypt-authenticated account).
   - Every document/version/export endpoint validates `Document.owner_id == current_user.id`.
   - Storage artifacts live in private Docker volumes outside the web root with UUID storage keys and path-traversal guards.
3. **True Secure Redaction:**
   - Distinguishes between non-destructive **Whiteout** covers and **Secure Redaction** (`apply_redactions` + optional metadata/XMP scrubbing), verified post-export by reopening the PDF and checking `get_text()`.
4. **API & Transport Hardening:**
   - Sliding-window rate limiting, strict security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`), private `127.0.0.1` service bindings, TLS 1.2/1.3 termination at Nginx, and hourly cleanup of expired temporary files.
