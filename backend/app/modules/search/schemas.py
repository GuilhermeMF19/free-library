from typing import Literal
from uuid import UUID

from pydantic import BaseModel


class SearchHitOut(BaseModel):
    """Serialized hybrid search hit for a book or chunk."""

    book_id: UUID
    title: str
    shelf_id: UUID
    chunk_index: int | None
    heading_context: str | None
    highlight: str
    score: float
    match_type: Literal["hybrid", "fts", "vector"]
    embedding_status: str


class SearchResponse(BaseModel):
    """Hybrid search response payload."""

    query: str
    total: int
    hits: list[SearchHitOut]
