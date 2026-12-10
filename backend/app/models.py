import uuid
from datetime import date, datetime
from typing import Any

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import TSVECTOR, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class User(Base):
    """Registered user account."""

    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    email: Mapped[str] = mapped_column(
        String(255), unique=True, index=True, nullable=False
    )
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    bio: Mapped[str | None] = mapped_column(String(400), nullable=True)
    avatar_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    plan_tier: Mapped[str] = mapped_column(
        String(32), default="free", server_default="free", nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    libraries: Mapped[list["Library"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )
    stats: Mapped["UserStats | None"] = relationship(
        back_populates="user",
        uselist=False,
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    achievements: Mapped[list["UserAchievement"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )


class Library(Base):
    """A user's 3D library room."""

    __tablename__ = "libraries"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    room_theme: Mapped[str] = mapped_column(
        String(64),
        default="classic_mahogany",
        server_default="classic_mahogany",
        nullable=False,
    )
    lighting_preset: Mapped[str] = mapped_column(
        String(64), default="warm_lamp", server_default="warm_lamp", nullable=False
    )
    visibility: Mapped[str] = mapped_column(
        String(32), default="private", server_default="private", nullable=False
    )
    public_slug: Mapped[str | None] = mapped_column(
        String(80), unique=True, index=True, nullable=True
    )
    share_token: Mapped[str | None] = mapped_column(
        String(128), unique=True, nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    user: Mapped["User"] = relationship(back_populates="libraries")
    room_items: Mapped[list["RoomItem"]] = relationship(
        back_populates="library", cascade="all, delete-orphan", passive_deletes=True
    )
    shelves: Mapped[list["Shelf"]] = relationship(
        back_populates="library", cascade="all, delete-orphan", passive_deletes=True
    )
    books: Mapped[list["Book"]] = relationship(
        back_populates="library", cascade="all, delete-orphan", passive_deletes=True
    )


class RoomItem(Base):
    """Customizable 3D furniture or decor item placed in a library slot."""

    __tablename__ = "room_items"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    library_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("libraries.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    slot_key: Mapped[str] = mapped_column(String(128), nullable=False)
    item_type: Mapped[str] = mapped_column(String(64), nullable=False)
    style_variant: Mapped[str] = mapped_column(String(64), nullable=False)
    finish_variant: Mapped[str] = mapped_column(String(64), nullable=False)

    library: Mapped["Library"] = relationship(back_populates="room_items")
    shelves: Mapped[list["Shelf"]] = relationship(
        back_populates="room_item", cascade="all, delete-orphan", passive_deletes=True
    )


class Shelf(Base):
    """A shelf belonging to a bookshelf room item."""

    __tablename__ = "shelves"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    library_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("libraries.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    room_item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("room_items.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    position_index: Mapped[int] = mapped_column(Integer, nullable=False)
    capacity: Mapped[int] = mapped_column(
        Integer, default=12, server_default="12", nullable=False
    )

    library: Mapped["Library"] = relationship(back_populates="shelves")
    room_item: Mapped["RoomItem"] = relationship(back_populates="shelves")
    books: Mapped[list["Book"]] = relationship(
        back_populates="shelf", cascade="all, delete-orphan", passive_deletes=True
    )


class Book(Base):
    """A study book stored on a shelf with Markdown content and FTS vector."""

    __tablename__ = "books"
    __table_args__ = (
        Index("ix_books_search_tsv", "search_tsv", postgresql_using="gin"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    library_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("libraries.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    shelf_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("shelves.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    position_on_shelf: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(String(500), nullable=False)
    content_md: Mapped[str] = mapped_column(
        Text, default="", server_default="", nullable=False
    )
    spine_color: Mapped[str] = mapped_column(
        String(32), default="#6b2d26", server_default="#6b2d26", nullable=False
    )
    spine_style: Mapped[str] = mapped_column(
        String(64), default="classic", server_default="classic", nullable=False
    )
    source_type: Mapped[str] = mapped_column(
        String(32), default="manual", server_default="manual", nullable=False
    )
    visibility: Mapped[str] = mapped_column(
        String(32), default="inherit", server_default="inherit", nullable=False
    )
    embedding_status: Mapped[str] = mapped_column(
        String(32), default="pending", server_default="pending", nullable=False
    )
    search_tsv: Mapped[Any] = mapped_column(TSVECTOR, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    library: Mapped["Library"] = relationship(back_populates="books")
    shelf: Mapped["Shelf"] = relationship(back_populates="books")
    chunks: Mapped[list["BookChunk"]] = relationship(
        back_populates="book", cascade="all, delete-orphan", passive_deletes=True
    )


class BookChunk(Base):
    """Semantic chunk of a book with full-text and 384-d vector embedding."""

    __tablename__ = "book_chunks"
    __table_args__ = (
        Index("ix_book_chunks_content_tsv", "content_tsv", postgresql_using="gin"),
        Index(
            "ix_book_chunks_embedding_hnsw",
            "embedding",
            postgresql_using="hnsw",
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    book_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("books.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    chunk_index: Mapped[int] = mapped_column(Integer, nullable=False)
    heading_context: Mapped[str | None] = mapped_column(String(500), nullable=True)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    content_tsv: Mapped[Any] = mapped_column(TSVECTOR, nullable=True)
    embedding: Mapped[list[float] | None] = mapped_column(Vector(384), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    book: Mapped["Book"] = relationship(back_populates="chunks")


class UserStats(Base):
    """Per-user gamification counters, XP, level, and daily streak."""

    __tablename__ = "user_stats"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    xp: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    level: Mapped[int] = mapped_column(
        Integer, default=1, server_default="1", nullable=False
    )
    current_streak_days: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )
    longest_streak_days: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )
    last_activity_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    total_books_created: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )
    total_pomodoros_completed: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )
    total_reviews_completed: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    user: Mapped["User"] = relationship(back_populates="stats")


class UserAchievement(Base):
    """Idempotent record of an unlocked gamification achievement for a user."""

    __tablename__ = "user_achievements"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "achievement_key",
            name="uq_user_achievements_user_id_achievement_key",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    achievement_key: Mapped[str] = mapped_column(String(64), nullable=False)
    unlocked_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    user: Mapped["User"] = relationship(back_populates="achievements")


class PomodoroSession(Base):
    """Completed Pomodoro focus session optionally linked to a book."""

    __tablename__ = "pomodoro_sessions"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    book_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("books.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    completed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    notes: Mapped[str | None] = mapped_column(String(300), nullable=True)


class StudyCard(Base):
    """Spaced-repetition (SM-2) and Active Recall study card."""

    __tablename__ = "study_cards"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    book_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("books.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    heading_context: Mapped[str | None] = mapped_column(String(500), nullable=True)
    prompt: Mapped[str] = mapped_column(Text, nullable=False)
    answer: Mapped[str] = mapped_column(Text, nullable=False)
    card_type: Mapped[str] = mapped_column(
        String(32), default="flashcard", server_default="flashcard", nullable=False
    )
    ease_factor: Mapped[float] = mapped_column(
        Float, default=2.5, server_default="2.5", nullable=False
    )
    interval_days: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )
    repetitions: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )
    next_review_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
    )
    last_reviewed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class StudyReviewLog(Base):
    """Audit log of SM-2 card reviews."""

    __tablename__ = "study_review_logs"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    card_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("study_cards.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    quality: Mapped[int] = mapped_column(Integer, nullable=False)
    reviewed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class UserStudyPreference(Base):
    """Per-user Pomodoro durations, SMTP reminder preferences, and daily AI quota tracking."""

    __tablename__ = "user_study_preferences"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    pomodoro_focus_min: Mapped[int] = mapped_column(
        Integer, default=25, server_default="25", nullable=False
    )
    pomodoro_short_break_min: Mapped[int] = mapped_column(
        Integer, default=5, server_default="5", nullable=False
    )
    pomodoro_long_break_min: Mapped[int] = mapped_column(
        Integer, default=15, server_default="15", nullable=False
    )
    email_reminders_enabled: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false", nullable=False
    )
    reminder_hour_utc: Mapped[int] = mapped_column(
        Integer, default=12, server_default="12", nullable=False
    )
    last_reminder_sent_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    ai_messages_today: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )
    ai_messages_date: Mapped[date | None] = mapped_column(Date, nullable=True)
