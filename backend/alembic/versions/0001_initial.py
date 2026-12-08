"""Initial schema with pgvector extension and core library tables.

Revision ID: 0001_initial
Revises:
Create Date: 2026-12-08 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import pgvector.sqlalchemy
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "0001_initial"
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.execute("CREATE EXTENSION IF NOT EXISTS vector")

    op.create_table(
        "users",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("plan_tier", sa.String(length=32), server_default="free", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_users_email"), "users", ["email"], unique=True)

    op.create_table(
        "libraries",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column(
            "room_theme",
            sa.String(length=64),
            server_default="classic_mahogany",
            nullable=False,
        ),
        sa.Column(
            "lighting_preset",
            sa.String(length=64),
            server_default="warm_lamp",
            nullable=False,
        ),
        sa.Column(
            "visibility",
            sa.String(length=32),
            server_default="private",
            nullable=False,
        ),
        sa.Column("share_token", sa.String(length=128), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("share_token"),
    )
    op.create_index(op.f("ix_libraries_user_id"), "libraries", ["user_id"], unique=False)

    op.create_table(
        "room_items",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("library_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("slot_key", sa.String(length=128), nullable=False),
        sa.Column("item_type", sa.String(length=64), nullable=False),
        sa.Column("style_variant", sa.String(length=64), nullable=False),
        sa.Column("finish_variant", sa.String(length=64), nullable=False),
        sa.ForeignKeyConstraint(["library_id"], ["libraries.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_room_items_library_id"), "room_items", ["library_id"], unique=False
    )

    op.create_table(
        "shelves",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("library_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("room_item_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("position_index", sa.Integer(), nullable=False),
        sa.Column("capacity", sa.Integer(), server_default="12", nullable=False),
        sa.ForeignKeyConstraint(["library_id"], ["libraries.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["room_item_id"], ["room_items.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_shelves_library_id"), "shelves", ["library_id"], unique=False
    )
    op.create_index(
        op.f("ix_shelves_room_item_id"), "shelves", ["room_item_id"], unique=False
    )

    op.create_table(
        "books",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("library_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("shelf_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("position_on_shelf", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=500), nullable=False),
        sa.Column("content_md", sa.Text(), server_default="", nullable=False),
        sa.Column(
            "spine_color",
            sa.String(length=32),
            server_default="#6b2d26",
            nullable=False,
        ),
        sa.Column(
            "spine_style",
            sa.String(length=64),
            server_default="classic",
            nullable=False,
        ),
        sa.Column(
            "source_type",
            sa.String(length=32),
            server_default="manual",
            nullable=False,
        ),
        sa.Column(
            "visibility",
            sa.String(length=32),
            server_default="inherit",
            nullable=False,
        ),
        sa.Column(
            "embedding_status",
            sa.String(length=32),
            server_default="pending",
            nullable=False,
        ),
        sa.Column("search_tsv", postgresql.TSVECTOR(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["library_id"], ["libraries.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["shelf_id"], ["shelves.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_books_library_id"), "books", ["library_id"], unique=False)
    op.create_index(op.f("ix_books_shelf_id"), "books", ["shelf_id"], unique=False)
    op.create_index(
        "ix_books_search_tsv",
        "books",
        ["search_tsv"],
        unique=False,
        postgresql_using="gin",
    )

    op.create_table(
        "book_chunks",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("book_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("chunk_index", sa.Integer(), nullable=False),
        sa.Column("heading_context", sa.String(length=500), nullable=True),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("content_tsv", postgresql.TSVECTOR(), nullable=True),
        sa.Column(
            "embedding", pgvector.sqlalchemy.vector.VECTOR(dim=384), nullable=True
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["book_id"], ["books.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_book_chunks_book_id"), "book_chunks", ["book_id"], unique=False
    )
    op.create_index(
        "ix_book_chunks_content_tsv",
        "book_chunks",
        ["content_tsv"],
        unique=False,
        postgresql_using="gin",
    )
    op.create_index(
        "ix_book_chunks_embedding_hnsw",
        "book_chunks",
        ["embedding"],
        unique=False,
        postgresql_using="hnsw",
        postgresql_ops={"embedding": "vector_cosine_ops"},
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(
        "ix_book_chunks_embedding_hnsw",
        table_name="book_chunks",
        postgresql_using="hnsw",
        postgresql_ops={"embedding": "vector_cosine_ops"},
    )
    op.drop_index(
        "ix_book_chunks_content_tsv",
        table_name="book_chunks",
        postgresql_using="gin",
    )
    op.drop_index(op.f("ix_book_chunks_book_id"), table_name="book_chunks")
    op.drop_table("book_chunks")

    op.drop_index(
        "ix_books_search_tsv", table_name="books", postgresql_using="gin"
    )
    op.drop_index(op.f("ix_books_shelf_id"), table_name="books")
    op.drop_index(op.f("ix_books_library_id"), table_name="books")
    op.drop_table("books")

    op.drop_index(op.f("ix_shelves_room_item_id"), table_name="shelves")
    op.drop_index(op.f("ix_shelves_library_id"), table_name="shelves")
    op.drop_table("shelves")

    op.drop_index(op.f("ix_room_items_library_id"), table_name="room_items")
    op.drop_table("room_items")

    op.drop_index(op.f("ix_libraries_user_id"), table_name="libraries")
    op.drop_table("libraries")

    op.drop_index(op.f("ix_users_email"), table_name="users")
    op.drop_table("users")
