from io import BytesIO
from pathlib import Path

from pypdf import PdfReader

SUPPORTED_EXTENSIONS = frozenset({".md", ".txt", ".pdf"})
MAX_TITLE_LENGTH = 500


class ImportValidationError(Exception):
    """Raised when an imported document fails size, format, or extraction checks."""

    def __init__(self, status_code: int, detail: str) -> None:
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


def _decode_text_bytes(data: bytes) -> str:
    """Decode text bytes trying UTF-8 (with BOM support) first, then latin-1."""
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = data.decode("latin-1")
    return text.replace("\x00", "").replace("\r\n", "\n").replace("\r", "\n")


def _default_title_from_filename(filename: str) -> str:
    """Derive a non-empty fallback book title from the uploaded filename stem."""
    stem = Path(filename).stem.strip()
    return (stem or "Documento Importado")[:MAX_TITLE_LENGTH]


def _extract_markdown_title(text: str, fallback: str) -> str:
    """Return the first Markdown H1 heading if present, otherwise the fallback title."""
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped:
            continue
        if stripped.startswith("# "):
            heading = stripped[2:].strip()
            if heading:
                return heading[:MAX_TITLE_LENGTH]
        break
    return fallback


def _extract_pdf_text(data: bytes) -> str:
    """Extract readable text from an unencrypted PDF payload."""
    try:
        reader = PdfReader(BytesIO(data))
        if reader.is_encrypted:
            raise ImportValidationError(
                status_code=422,
                detail="Encrypted PDFs are not supported",
            )
        pages_text: list[str] = []
        for page in reader.pages:
            raw_text = (page.extract_text(extraction_mode="layout") or "").replace("\x00", "")
            if not raw_text.strip():
                raw_text = (page.extract_text() or "").replace("\x00", "")
            cleaned_lines = [line.rstrip() for line in raw_text.splitlines()]
            normalized_lines: list[str] = []
            for line in cleaned_lines:
                stripped = line.lstrip()
                if stripped.startswith(("• ", "◦ ", "▪ ", "– ")):
                    normalized_lines.append(f"- {stripped[2:]}")
                else:
                    normalized_lines.append(line)
            page_text = "\n".join(normalized_lines).strip()
            if page_text:
                pages_text.append(page_text)
    except ImportValidationError:
        raise
    except Exception as exc:
        raise ImportValidationError(
            status_code=422,
            detail="Invalid or corrupted PDF file",
        ) from exc

    combined = "\n\n---\n\n".join(pages_text).strip()
    if not combined:
        raise ImportValidationError(
            status_code=422,
            detail="PDF contains no extractable text",
        )
    return combined


def extract_document_content(
    filename: str,
    data: bytes,
    max_bytes: int,
) -> tuple[str, str, str]:
    """Validate and extract (title, content_md, source_type) from .md, .txt, or .pdf bytes."""
    if len(data) > max_bytes:
        raise ImportValidationError(
            status_code=413,
            detail=f"File exceeds maximum allowed size of {max_bytes} bytes",
        )
    if not data:
        raise ImportValidationError(
            status_code=422,
            detail="Uploaded file is empty",
        )

    clean_filename = filename or ""
    suffix = Path(clean_filename).suffix.lower()
    if suffix not in SUPPORTED_EXTENSIONS:
        raise ImportValidationError(
            status_code=422,
            detail="Unsupported file type. Allowed extensions: .md, .txt, .pdf",
        )

    fallback_title = _default_title_from_filename(clean_filename)
    source_type = suffix.lstrip(".")

    if suffix == ".pdf":
        content_md = _extract_pdf_text(data)
        return fallback_title, content_md, source_type

    text = _decode_text_bytes(data).strip()
    if not text:
        raise ImportValidationError(
            status_code=422,
            detail="Document contains no readable text",
        )

    title = (
        _extract_markdown_title(text, fallback_title)
        if suffix == ".md"
        else fallback_title
    )
    return title, text, source_type
