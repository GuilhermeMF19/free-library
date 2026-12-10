from typing import Any, Literal
import uuid

from pydantic import BaseModel, Field

from app.modules.study.schemas import StudyCardOut


class ChatMessageIn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class AssistantChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    book_id: uuid.UUID | None = None
    history: list[ChatMessageIn] = Field(default_factory=list, max_length=10)


class CitationOut(BaseModel):
    book_id: uuid.UUID
    title: str
    heading_context: str | None = None
    highlight: str
    score: float


class ToolResultOut(BaseModel):
    tool: str
    ok: bool
    message: str
    data: dict[str, Any] = Field(default_factory=dict)


class ClientActionOut(BaseModel):
    type: Literal["START_POMODORO"]
    minutes: int
    book_id: uuid.UUID | None = None


class AssistantChatResponse(BaseModel):
    reply: str
    citations: list[CitationOut] = Field(default_factory=list)
    tool_results: list[ToolResultOut] = Field(default_factory=list)
    client_action: ClientActionOut | None = None


class GenerateCardsRequest(BaseModel):
    count: int = Field(default=3, ge=1, le=5)


class GenerateCardsResponse(BaseModel):
    cards: list[StudyCardOut]
