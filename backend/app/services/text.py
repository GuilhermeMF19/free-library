import unicodedata

from sqlalchemy import func
from sqlalchemy.sql.functions import Function


def strip_accents(text: str) -> str:
    """Remove Unicode combining diacritics for accent-insensitive matching."""
    normalized = unicodedata.normalize("NFKD", text)
    return "".join(ch for ch in normalized if not unicodedata.combining(ch))


def build_portuguese_tsvector(text: str) -> Function:
    """Build a PostgreSQL Portuguese tsvector supporting both accented and unaccented queries."""
    plain = strip_accents(text)
    combined = text if plain == text else f"{text} {plain}"
    return func.to_tsvector("portuguese", combined)
