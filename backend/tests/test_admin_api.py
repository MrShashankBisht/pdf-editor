"""Integration tests for remote Admin Panel API endpoints and authorization."""

from __future__ import annotations

import pytest

from tests.conftest import make_sample_pdf


@pytest.mark.asyncio
async def test_admin_auth_and_full_visibility(client):
    # 1. Invalid admin login fails
    r_bad = await client.post(
        "/api/v1/admin/login",
        json={"username": "shashankbisht", "password": "wrong-password"},
    )
    assert r_bad.status_code == 401

    # 2. Regular guest/user token cannot access admin endpoints
    r_guest = await client.post("/api/v1/auth/guest")
    guest_headers = {"Authorization": f"Bearer {r_guest.json()['access_token']}"}
    r_forbidden = await client.get("/api/v1/admin/overview", headers=guest_headers)
    assert r_forbidden.status_code == 403

    # 3. Upload a PDF as guest so there is data to inspect
    pdf_bytes = make_sample_pdf(pages=1, text_lines=["Admin Inspect Target"])
    r_up = await client.post(
        "/api/v1/documents/upload",
        headers=guest_headers,
        files={"file": ("report.pdf", pdf_bytes, "application/pdf")},
    )
    assert r_up.status_code == 201
    doc_id = r_up.json()["id"]

    # Soft-delete it as guest; admin should still be able to see and restore it
    r_del = await client.delete(f"/api/v1/documents/{doc_id}", headers=guest_headers)
    assert r_del.status_code == 204

    # 4. Admin login succeeds with configured credentials
    r_login = await client.post(
        "/api/v1/admin/login",
        json={"username": "shashankbisht", "password": "shashank9868b"},
    )
    assert r_login.status_code == 200
    admin_headers = {"Authorization": f"Bearer {r_login.json()['access_token']}"}

    r_me = await client.get("/api/v1/admin/me", headers=admin_headers)
    assert r_me.status_code == 200
    assert r_me.json()["username"] == "shashankbisht"

    # 5. Overview, Users, Documents, Storage, Database, Audit Logs
    r_ov = await client.get("/api/v1/admin/overview", headers=admin_headers)
    assert r_ov.status_code == 200
    ov = r_ov.json()
    assert ov["total_documents"] >= 1
    assert ov["storage_object_count"] >= 3

    r_users = await client.get("/api/v1/admin/users", headers=admin_headers)
    assert r_users.status_code == 200
    assert any(u["id"] == r_guest.json()["user"]["id"] for u in r_users.json())

    r_docs = await client.get("/api/v1/admin/documents?include_deleted=true", headers=admin_headers)
    assert r_docs.status_code == 200
    assert any(d["id"] == doc_id and d["is_deleted"] is True for d in r_docs.json())

    r_detail = await client.get(f"/api/v1/admin/documents/{doc_id}", headers=admin_headers)
    assert r_detail.status_code == 200
    assert len(r_detail.json()["versions"]) == 1

    r_file = await client.get(
        f"/api/v1/admin/documents/{doc_id}/file?source=original", headers=admin_headers
    )
    assert r_file.status_code == 200
    assert r_file.content.startswith(b"%PDF-")

    # 6. Restore soft-deleted document
    r_restore = await client.post(
        f"/api/v1/admin/documents/{doc_id}/restore", headers=admin_headers
    )
    assert r_restore.status_code == 200
    assert r_restore.json()["is_deleted"] is False

    # 7. Storage list & guard against deleting non-namespace path
    r_storage = await client.get("/api/v1/admin/storage", headers=admin_headers)
    assert r_storage.status_code == 200
    assert r_storage.json()["total_objects"] >= 3

    r_bad_del = await client.delete(
        "/api/v1/admin/storage/object?key=pdfeditor.db", headers=admin_headers
    )
    assert r_bad_del.status_code == 400

    # 8. Database table inspector & Audit logs
    r_tables = await client.get("/api/v1/admin/database/tables", headers=admin_headers)
    assert r_tables.status_code == 200
    assert {t["name"] for t in r_tables.json()} == {
        "users",
        "documents",
        "document_versions",
        "audit_logs",
    }

    r_rows = await client.get("/api/v1/admin/database/tables/documents", headers=admin_headers)
    assert r_rows.status_code == 200
    assert any(row["id"] == doc_id for row in r_rows.json()["rows"])

    r_audits = await client.get("/api/v1/admin/audit-logs", headers=admin_headers)
    assert r_audits.status_code == 200
    assert any(a["action"] == "admin.login" for a in r_audits.json())

    # 9. Hard delete document removes DB row and storage keys
    r_purge = await client.delete(
        f"/api/v1/admin/documents/{doc_id}?hard=true", headers=admin_headers
    )
    assert r_purge.status_code == 204
    r_missing = await client.get(f"/api/v1/admin/documents/{doc_id}", headers=admin_headers)
    assert r_missing.status_code == 404
