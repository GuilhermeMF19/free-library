import io
import uuid
from collections.abc import AsyncGenerator

import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from pypdf import PdfWriter
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import engine, get_db
from app.main import app
from app.models import Book


@pytest_asyncio.fixture
async def db_session_isolated() -> AsyncGenerator[AsyncSession, None]:
    """Provide an async session wrapped in a rolled-back outer transaction."""
    async with engine.connect() as conn:
        trans = await conn.begin()
        session = AsyncSession(
            bind=conn,
            join_transaction_mode="create_savepoint",
            expire_on_commit=False,
        )
        try:
            yield session
        finally:
            await session.close()
            await trans.rollback()
    await engine.dispose()


@pytest_asyncio.fixture
async def client(db_session_isolated: AsyncSession) -> AsyncGenerator[AsyncClient, None]:
    """Provide an AsyncClient wired to the isolated test DB session."""

    async def override_get_db() -> AsyncGenerator[AsyncSession, None]:
        yield db_session_isolated

    app.dependency_overrides[get_db] = override_get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as async_client:
        yield async_client
    app.dependency_overrides.clear()
    app.state.enqueue_book_indexing = None
    get_settings.cache_clear()


async def _register_user(
    client: AsyncClient,
    name: str = "Leitor Livros",
) -> tuple[str, uuid.UUID]:
    """Register a fresh user and return (access_token, user_id)."""
    email = f"books-{uuid.uuid4().hex[:8]}@example.com"
    resp = await client.post(
        "/api/auth/register",
        json={
            "email": email,
            "password": "strong-password-123",
            "name": name,
        },
    )
    assert resp.status_code == 201
    data = resp.json()
    return data["access_token"], uuid.UUID(data["user"]["id"])


def _assemble_pdf(objects: list[bytes]) -> bytes:
    """Assemble PDF objects into a valid cross-referenced PDF byte stream."""
    buffer = io.BytesIO()
    buffer.write(b"%PDF-1.4\n")
    offsets: list[int] = [0]
    for obj in objects:
        offsets.append(buffer.tell())
        buffer.write(obj)

    xref_start = buffer.tell()
    buffer.write(f"xref\n0 {len(objects) + 1}\n".encode("latin-1"))
    buffer.write(b"0000000000 65535 f \n")
    for offset in offsets[1:]:
        buffer.write(f"{offset:010d} 00000 n \n".encode("latin-1"))

    buffer.write(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_start}\n%%EOF\n".encode(
            "latin-1"
        )
    )
    return buffer.getvalue()


def _build_valid_pdf_bytes(text: str) -> bytes:
    """Build a minimal valid single-page PDF containing extractable ASCII text."""
    escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    stream_content = f"BT\n/F1 12 Tf\n72 720 Td\n({escaped}) Tj\nET\n".encode("latin-1")

    objects = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        (
            b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            b"/Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n"
        ),
        (
            f"4 0 obj\n<< /Length {len(stream_content)} >>\nstream\n".encode("latin-1")
            + stream_content
            + b"\nendstream\nendobj\n"
        ),
        b"5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    ]
    return _assemble_pdf(objects)


def _build_corrupted_flate_pdf_bytes() -> bytes:
    """Build a PDF with a corrupted FlateDecode stream that triggers zlib decompression error."""
    bad_stream = b"not-a-valid-zlib-compressed-stream"
    objects = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        (
            b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            b"/Contents 4 0 R >>\nendobj\n"
        ),
        (
            f"4 0 obj\n<< /Filter /FlateDecode /Length {len(bad_stream)} >>\nstream\n".encode(
                "latin-1"
            )
            + bad_stream
            + b"\nendstream\nendobj\n"
        ),
    ]
    return _assemble_pdf(objects)


def _build_blank_pdf_bytes() -> bytes:
    """Build a valid single-page PDF with no extractable text."""
    writer = PdfWriter()
    writer.add_blank_page(width=612, height=792)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def _build_encrypted_pdf_bytes(text: str) -> bytes:
    """Build a password-encrypted PDF."""
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(_build_valid_pdf_bytes(text)))
    writer = PdfWriter()
    for page in reader.pages:
        writer.add_page(page)
    writer.encrypt("secret-password")
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


async def test_create_read_update_move_and_delete_book_updates_search_tsv(
    client: AsyncClient,
    db_session_isolated: AsyncSession,
) -> None:
    """Full CRUD lifecycle updates search_tsv synchronously, marks pending, and triggers indexing hook."""
    enqueued_ids: list[uuid.UUID] = []

    async def fake_enqueue(book_id: uuid.UUID) -> None:
        enqueued_ids.append(book_id)

    app.state.enqueue_book_indexing = fake_enqueue

    token, _ = await _register_user(client)
    headers = {"Authorization": f"Bearer {token}"}

    lib_resp = await client.get("/api/library", headers=headers)
    assert lib_resp.status_code == 200
    shelves = lib_resp.json()["shelves"]
    shelf_0 = shelves[0]["id"]
    shelf_1 = shelves[1]["id"]

    create_resp = await client.post(
        "/api/books",
        json={
            "title": "Sistemas Distribuídos",
            "content_md": "# Consenso\n\nAlgoritmos de replicação e tolerância a falhas.",
            "shelf_id": shelf_0,
            "spine_color": "#264653",
            "spine_style": "modern",
        },
        headers=headers,
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    book_id = uuid.UUID(created["id"])
    assert created["title"] == "Sistemas Distribuídos"
    assert created["shelf_id"] == shelf_0
    assert created["position_on_shelf"] == 0
    assert created["source_type"] == "manual"
    assert created["embedding_status"] == "pending"
    assert enqueued_ids == [book_id]

    # Verify list & detail endpoints
    list_resp = await client.get("/api/books", headers=headers)
    assert list_resp.status_code == 200
    assert len(list_resp.json()) == 1
    assert list_resp.json()[0]["id"] == str(book_id)
    assert "content_md" not in list_resp.json()[0]

    get_resp = await client.get(f"/api/books/{book_id}", headers=headers)
    assert get_resp.status_code == 200
    assert get_resp.json()["content_md"].startswith("# Consenso")

    # Verify PostgreSQL Portuguese FTS vector was populated synchronously
    fts_match = (
        await db_session_isolated.execute(
            select(Book.id).where(
                Book.id == book_id,
                Book.search_tsv.op("@@")(func.plainto_tsquery("portuguese", "tolerância")),
            )
        )
    ).scalar_one_or_none()
    assert fts_match == book_id

    # Mark book as indexed to ensure update resets embedding_status to pending
    book_row = (
        await db_session_isolated.execute(select(Book).where(Book.id == book_id))
    ).scalar_one()
    book_row.embedding_status = "indexed"
    await db_session_isolated.commit()

    # Update title, content_md, and move to another shelf
    patch_resp = await client.patch(
        f"/api/books/{book_id}",
        json={
            "title": "Engenharia de Dados",
            "content_md": "# Pipelines\n\nProcessamento analítico em larga escala.",
            "shelf_id": shelf_1,
            "spine_color": "#e76f51",
        },
        headers=headers,
    )
    assert patch_resp.status_code == 200
    updated = patch_resp.json()
    assert updated["title"] == "Engenharia de Dados"
    assert updated["shelf_id"] == shelf_1
    assert updated["spine_color"] == "#e76f51"
    assert updated["embedding_status"] == "pending"
    assert enqueued_ids == [book_id, book_id]

    # Verify FTS reflects new content and no longer matches old term
    old_match = (
        await db_session_isolated.execute(
            select(Book.id).where(
                Book.id == book_id,
                Book.search_tsv.op("@@")(func.plainto_tsquery("portuguese", "tolerância")),
            )
        )
    ).scalar_one_or_none()
    assert old_match is None

    new_match = (
        await db_session_isolated.execute(
            select(Book.id).where(
                Book.id == book_id,
                Book.search_tsv.op("@@")(func.plainto_tsquery("portuguese", "analítico")),
            )
        )
    ).scalar_one_or_none()
    assert new_match == book_id

    # Delete book
    del_resp = await client.delete(f"/api/books/{book_id}", headers=headers)
    assert del_resp.status_code == 204

    after_del = await client.get(f"/api/books/{book_id}", headers=headers)
    assert after_del.status_code == 404


async def test_free_user_cannot_exceed_15_books_limit(client: AsyncClient) -> None:
    """Free users can create up to 15 books and get 403 PLAN_LIMIT_REACHED on the 16th."""
    token, _ = await _register_user(client)
    headers = {"Authorization": f"Bearer {token}"}

    for idx in range(15):
        resp = await client.post(
            "/api/books",
            json={
                "title": f"Livro {idx + 1}",
                "content_md": f"Conteúdo do livro {idx + 1}",
            },
            headers=headers,
        )
        assert resp.status_code == 201

    blocked_create = await client.post(
        "/api/books",
        json={"title": "Livro 16", "content_md": "Excedente"},
        headers=headers,
    )
    assert blocked_create.status_code == 403
    assert blocked_create.json() == {
        "code": "PLAN_LIMIT_REACHED",
        "resource": "books",
        "limit": 15,
        "current_plan": "free",
    }

    blocked_import = await client.post(
        "/api/books/import",
        files={"file": ("livro16.md", b"# Livro 16\n\nExcedente.", "text/markdown")},
        headers=headers,
    )
    assert blocked_import.status_code == 403
    assert blocked_import.json() == {
        "code": "PLAN_LIMIT_REACHED",
        "resource": "books",
        "limit": 15,
        "current_plan": "free",
    }


async def test_import_md_txt_and_valid_pdf_creates_book(
    client: AsyncClient,
    db_session_isolated: AsyncSession,
) -> None:
    """POST /api/books/import extracts .md, .txt (UTF-8 and latin-1), and .pdf into books."""
    token, _ = await _register_user(client)
    headers = {"Authorization": f"Bearer {token}"}

    # 1. Markdown import (extracts title from H1 heading)
    md_bytes = "# Guia de Arquitetura\n\nCamadas e inversão de dependência.".encode("utf-8")
    md_resp = await client.post(
        "/api/books/import",
        files={"file": ("guia-arq.md", md_bytes, "text/markdown")},
        headers=headers,
    )
    assert md_resp.status_code == 201
    md_book = md_resp.json()
    assert md_book["title"] == "Guia de Arquitetura"
    assert md_book["source_type"] == "md"
    assert md_book["embedding_status"] == "pending"
    assert "inversão de dependência" in md_book["content_md"]

    # 2. Plain text import encoded in latin-1
    txt_bytes = "Anotações rápidas sobre café e compiladores.".encode("latin-1")
    txt_resp = await client.post(
        "/api/books/import",
        files={"file": ("anotacoes.txt", txt_bytes, "text/plain")},
        headers=headers,
    )
    assert txt_resp.status_code == 201
    txt_book = txt_resp.json()
    assert txt_book["title"] == "anotacoes"
    assert txt_book["source_type"] == "txt"
    assert "café e compiladores" in txt_book["content_md"]

    # 3. Valid PDF import
    pdf_bytes = _build_valid_pdf_bytes("Arquitetura Limpa e Busca Semantica")
    pdf_resp = await client.post(
        "/api/books/import",
        files={"file": ("limpa.pdf", pdf_bytes, "application/pdf")},
        headers=headers,
    )
    assert pdf_resp.status_code == 201
    pdf_book = pdf_resp.json()
    assert pdf_book["title"] == "limpa"
    assert pdf_book["source_type"] == "pdf"
    assert "Arquitetura Limpa e Busca Semantica" in pdf_book["content_md"]

    # Verify FTS populated for imported PDF
    pdf_id = uuid.UUID(pdf_book["id"])
    fts_pdf = (
        await db_session_isolated.execute(
            select(Book.id).where(
                Book.id == pdf_id,
                Book.search_tsv.op("@@")(func.plainto_tsquery("portuguese", "Semantica")),
            )
        )
    ).scalar_one_or_none()
    assert fts_pdf == pdf_id


async def test_import_rejects_oversized_file_with_413_and_corrupted_pdf_with_422(
    client: AsyncClient,
) -> None:
    """Oversized files return 413; corrupted, encrypted, empty PDFs and bad extensions return 422."""
    token, _ = await _register_user(client)
    headers = {"Authorization": f"Bearer {token}"}

    max_bytes = get_settings().max_upload_bytes
    oversized = b"x" * (max_bytes + 1)
    resp_413 = await client.post(
        "/api/books/import",
        files={"file": ("grande.txt", oversized, "text/plain")},
        headers=headers,
    )
    assert resp_413.status_code == 413

    corrupted_pdf = await client.post(
        "/api/books/import",
        files={"file": ("corrompido.pdf", b"%PDF-1.4\ncorrupted-bytes", "application/pdf")},
        headers=headers,
    )
    assert corrupted_pdf.status_code == 422

    corrupted_flate_pdf = await client.post(
        "/api/books/import",
        files={
            "file": (
                "flate-corrompido.pdf",
                _build_corrupted_flate_pdf_bytes(),
                "application/pdf",
            )
        },
        headers=headers,
    )
    assert corrupted_flate_pdf.status_code == 422

    encrypted_pdf = await client.post(
        "/api/books/import",
        files={
            "file": (
                "protegido.pdf",
                _build_encrypted_pdf_bytes("Texto Secreto"),
                "application/pdf",
            )
        },
        headers=headers,
    )
    assert encrypted_pdf.status_code == 422

    empty_pdf = await client.post(
        "/api/books/import",
        files={"file": ("vazio.pdf", _build_blank_pdf_bytes(), "application/pdf")},
        headers=headers,
    )
    assert empty_pdf.status_code == 422

    bad_ext = await client.post(
        "/api/books/import",
        files={"file": ("planilha.xlsx", b"binary-content", "application/octet-stream")},
        headers=headers,
    )
    assert bad_ext.status_code == 422


async def test_user_cannot_read_or_modify_another_users_book(client: AsyncClient) -> None:
    """Users cannot read, update, delete, or place books on another user's shelf (404)."""
    token_a, _ = await _register_user(client, name="Autor A")
    token_b, _ = await _register_user(client, name="Leitor B")

    headers_a = {"Authorization": f"Bearer {token_a}"}
    headers_b = {"Authorization": f"Bearer {token_b}"}

    lib_a = (await client.get("/api/library", headers=headers_a)).json()
    shelf_a = lib_a["shelves"][0]["id"]

    created = await client.post(
        "/api/books",
        json={"title": "Livro Privado A", "content_md": "Segredo.", "shelf_id": shelf_a},
        headers=headers_a,
    )
    assert created.status_code == 201
    book_id = created.json()["id"]

    # User B cannot see A's book in list
    list_b = await client.get("/api/books", headers=headers_b)
    assert list_b.status_code == 200
    assert list_b.json() == []

    # User B receives 404 on GET/PATCH/DELETE of A's book
    assert (await client.get(f"/api/books/{book_id}", headers=headers_b)).status_code == 404
    assert (
        await client.patch(
            f"/api/books/{book_id}",
            json={"title": "Sequestrado"},
            headers=headers_b,
        )
    ).status_code == 404
    assert (await client.delete(f"/api/books/{book_id}", headers=headers_b)).status_code == 404

    # User B cannot create or import into A's shelf
    assert (
        await client.post(
            "/api/books",
            json={"title": "Invasão", "content_md": "x", "shelf_id": shelf_a},
            headers=headers_b,
        )
    ).status_code == 404
    assert (
        await client.post(
            "/api/books/import",
            data={"shelf_id": shelf_a},
            files={"file": ("invasao.md", b"# Invasao\n\nTexto", "text/markdown")},
            headers=headers_b,
        )
    ).status_code == 404


def test_extract_document_content_normalizes_txt_formfeed_and_whitespace():
    from app.modules.books.usecases import _extract_document_content as extract_document_content

    raw = "Primeiro parágrafo.\n\n\n\nSegundo parágrafo.\fPágina dois.\n"
    title, content_md, source_type = extract_document_content(
        "notas.txt", raw.encode("utf-8"), 1024 * 1024
    )
    assert title == "notas"
    assert source_type == "txt"
    assert "\f" not in content_md
    assert "---" in content_md
    assert "Primeiro parágrafo.\n\nSegundo parágrafo." in content_md
    assert "Página dois." in content_md


def test_extract_pdf_text_collapses_layout_spaces_and_keeps_page_breaks():
    from app.modules.books.usecases import _clean_extracted_pdf_page

    noisy = "   Capítulo   1   Introdução   \n\n\n   •   Primeiro   item  \n   Texto   com   espaços   largos.   "
    cleaned = _clean_extracted_pdf_page(noisy)
    assert "Capítulo 1 Introdução" in cleaned
    assert "- Primeiro item" in cleaned
    assert "Texto com espaços largos." in cleaned
    assert "\n\n\n" not in cleaned
