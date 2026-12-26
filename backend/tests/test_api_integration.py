"""End-to-end FastAPI integration tests covering auth, upload, edit, versioning, redaction, export."""

from __future__ import annotations

import pymupdf as fitz
import pytest

from tests.conftest import make_sample_pdf


@pytest.mark.asyncio
async def test_full_document_lifecycle_and_ownership_isolation(client):
    # 1. Guest session
    r_guest = await client.post("/api/v1/auth/guest")
    assert r_guest.status_code == 200
    token_a = r_guest.json()["access_token"]
    headers_a = {"Authorization": f"Bearer {token_a}"}

    # 2. Upload PDF
    pdf_bytes = make_sample_pdf(pages=2, text_lines=["Contract Clause 1", "Secret Amount: $99,000"])
    r_up = await client.post(
        "/api/v1/documents/upload",
        headers=headers_a,
        files={"file": ("contract.pdf", pdf_bytes, "application/pdf")},
    )
    assert r_up.status_code == 201
    doc = r_up.json()
    doc_id = doc["id"]
    assert doc["page_count"] == 2
    assert doc["current_version"] == 1

    # 3. Inspect & Search
    r_insp = await client.get(f"/api/v1/documents/{doc_id}/inspect", headers=headers_a)
    assert r_insp.status_code == 200
    insp = r_insp.json()
    secret_block = next(
        b for b in insp["pages"][0]["text_blocks"] if "99,000" in b["text"]
    )

    r_search = await client.get(
        f"/api/v1/documents/{doc_id}/search?q=Contract", headers=headers_a
    )
    assert r_search.status_code == 200
    assert r_search.json()["total_hits"] == 2

    # 4. Ownership isolation: another guest cannot access doc_id
    r_guest_b = await client.post("/api/v1/auth/guest")
    headers_b = {"Authorization": f"Bearer {r_guest_b.json()['access_token']}"}
    r_forbidden = await client.get(f"/api/v1/documents/{doc_id}", headers=headers_b)
    assert r_forbidden.status_code == 404

    # 5. Save editing session + create version snapshot
    r_save = await client.put(
        f"/api/v1/documents/{doc_id}/session",
        headers=headers_a,
        json={
            "editor_state_json": {
                "layers": [
                    {
                        "id": "note-1",
                        "name": "Note",
                        "type": "text",
                        "pageIndex": 0,
                        "x": 72,
                        "y": 300,
                        "width": 200,
                        "height": 40,
                        "text": "Approved by Legal",
                    }
                ],
                "textEdits": [],
                "imageEdits": [],
                "redactions": [],
            },
            "create_version": True,
            "version_label": "Added legal note",
        },
    )
    assert r_save.status_code == 200
    assert r_save.json()["current_version"] == 2

    # 6. Export with Redaction & verify zero leak
    export_payload = {
        "text_replacements": [],
        "image_replacements": [],
        "overlays": [
            {
                "id": "note-1",
                "type": "text",
                "page_index": 0,
                "x": 72,
                "y": 300,
                "width": 200,
                "height": 40,
                "text": "Approved by Legal",
            }
        ],
        "redactions": [
            {
                "page_index": 0,
                "bbox": secret_block["bbox"],
                "fill_color": "#000000",
                "overlay_text": "REDACTED",
            }
        ],
        "security": {"scrub_metadata": True},
        "commit_to_working": True,
        "version_label": "Redacted v3",
    }

    r_verify = await client.post(
        f"/api/v1/documents/{doc_id}/verify-redaction",
        headers=headers_a,
        json=export_payload,
    )
    assert r_verify.status_code == 200
    assert r_verify.json()["verified"] is True

    r_export = await client.post(
        f"/api/v1/documents/{doc_id}/export",
        headers=headers_a,
        json=export_payload,
    )
    assert r_export.status_code == 200
    assert r_export.headers["X-Redaction-Verified"] == "true"

    reopened = fitz.open(stream=r_export.content, filetype="pdf")
    txt = reopened[0].get_text("text")
    reopened.close()
    assert "99,000" not in txt
    assert "Approved by Legal" in txt

    # 7. Restore original recoverable document
    r_restore = await client.post(
        f"/api/v1/documents/{doc_id}/restore-original", headers=headers_a
    )
    assert r_restore.status_code == 200
    r_orig_file = await client.get(f"/api/v1/documents/{doc_id}/file", headers=headers_a)
    restored_pdf = fitz.open(stream=r_orig_file.content, filetype="pdf")
    assert "99,000" in restored_pdf[0].get_text("text")
    restored_pdf.close()
