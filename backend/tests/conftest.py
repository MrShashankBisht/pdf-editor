"""Pytest fixtures for isolated backend PDF engine and FastAPI integration tests."""

from __future__ import annotations

import io
import os
import tempfile
from pathlib import Path

import pikepdf
import pymupdf as fitz
import pytest
from PIL import Image

# Configure isolated test storage & sqlite DB before importing app modules
_TEST_ROOT = Path(tempfile.mkdtemp(prefix="pdf_editor_test_"))
os.environ["STORAGE_ROOT"] = str(_TEST_ROOT / "storage")
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{_TEST_ROOT / 'test.db'}"
os.environ["SECRET_KEY"] = "test-secret-key-for-automated-testing-only-64-chars-long"

from httpx import ASGITransport, AsyncClient  # noqa: E402

from app.core.database import init_db  # noqa: E402
from app.main import app  # noqa: E402


def make_sample_pdf(
    pages: int = 2,
    text_lines: list[str] | None = None,
    with_image: bool = False,
    encrypt_password: str | None = None,
) -> bytes:
    """Create a real multi-page PDF document in-memory for testing."""
    doc = fitz.open()
    lines = text_lines or ["Confidential Invoice #1042", "Client: Acme Corp", "Total: $4,500.00"]
    for p in range(pages):
        page = doc.new_page(width=595, height=842)
        y = 72
        for line in lines:
            page.insert_text(fitz.Point(72, y), f"P{p + 1} - {line}", fontsize=14, color=(0.1, 0.1, 0.1))
            y += 26
        if with_image and p == 0:
            img = Image.new("RGB", (120, 80), color=(30, 120, 220))
            buf = io.BytesIO()
            img.save(buf, format="PNG")
            page.insert_image(fitz.Rect(72, 220, 192, 300), stream=buf.getvalue())

    out = doc.tobytes()
    doc.close()

    if encrypt_password:
        with pikepdf.open(io.BytesIO(out)) as pdf:
            enc_buf = io.BytesIO()
            pdf.save(
                enc_buf,
                encryption=pikepdf.Encryption(
                    user=encrypt_password, owner=encrypt_password, R=6
                ),
            )
            return enc_buf.getvalue()
    return out


def make_png_data_url(color: tuple[int, int, int] = (200, 40, 40), size: tuple[int, int] = (80, 60)) -> str:
    import base64

    img = Image.new("RGB", size, color=color)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/png;base64,{b64}"


@pytest.fixture
async def client():
    await init_db()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac
