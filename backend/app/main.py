import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.modules.library.exceptions import SlugAlreadyTakenError
from app.modules.profile.usecases import ProfileMediaError
from app.plans import PlanLimitExceededError
from app.routers.assistant import router as assistant_router
from app.routers.auth import router as auth_router
from app.routers.books import router as books_router
from app.routers.demo import router as demo_router
from app.routers.library import ShelfNotEmptyError, router as library_router
from app.routers.profile import router as profile_router
from app.routers.search import router as search_router
from app.routers.shared import router as shared_router
from app.routers.study import router as study_router
from app.services.embeddings import get_embedding_provider
from app.services.indexer import BookIndexer
from app.services.llm import get_llm_provider
from app.services.reminders import ReminderScheduler

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(application: FastAPI) -> AsyncIterator[None]:
    """Start and stop the sequential background book indexing worker."""
    provider = get_embedding_provider()
    indexer = BookIndexer(provider=provider)
    reminder_scheduler = ReminderScheduler()
    application.state.embedding_provider = provider
    application.state.enqueue_book_indexing = indexer.enqueue
    if getattr(application.state, "llm_provider", None) is None:
        application.state.llm_provider = get_llm_provider()
    indexer.start()
    reminder_scheduler.start()
    try:
        await indexer.enqueue_pending_books()
    except Exception:
        logger.exception("Failed to enqueue pending books on startup")
    try:
        yield
    finally:
        await reminder_scheduler.stop()
        await indexer.stop()
        llm_provider = getattr(application.state, "llm_provider", None)
        if llm_provider is not None:
            await llm_provider.close()
        application.state.llm_provider = None
        application.state.enqueue_book_indexing = None
        application.state.embedding_provider = None


app = FastAPI(title="Biblioteca Digital 3D API", version="0.1.0", lifespan=lifespan)
app.state.enqueue_book_indexing = None
app.state.embedding_provider = None
app.state.llm_provider = None
app.include_router(auth_router)
app.include_router(library_router)
app.include_router(books_router)
app.include_router(search_router)
app.include_router(demo_router)
app.include_router(shared_router)
app.include_router(profile_router)
app.include_router(study_router)
app.include_router(assistant_router)


@app.exception_handler(PlanLimitExceededError)
async def plan_limit_exceeded_handler(
    _request: Request,
    exc: PlanLimitExceededError,
) -> JSONResponse:
    """Return structured HTTP 403 payload when a Freemium plan quota is exceeded."""
    return JSONResponse(
        status_code=403,
        content={
            "code": "PLAN_LIMIT_REACHED",
            "resource": exc.resource,
            "limit": exc.limit,
            "current_plan": exc.current_plan,
        },
    )


@app.exception_handler(ShelfNotEmptyError)
async def shelf_not_empty_handler(
    _request: Request,
    exc: ShelfNotEmptyError,
) -> JSONResponse:
    """Return structured HTTP 409 payload when removing a non-empty bookcase."""
    return JSONResponse(
        status_code=409,
        content={
            "code": "SHELF_NOT_EMPTY",
            "slot_key": exc.slot_key,
            "book_count": exc.book_count,
            "detail": str(exc),
        },
    )


@app.exception_handler(SlugAlreadyTakenError)
async def slug_already_taken_handler(
    _request: Request,
    exc: SlugAlreadyTakenError,
) -> JSONResponse:
    """Return structured HTTP 409 payload when a public slug is already in use."""
    return JSONResponse(
        status_code=409,
        content={
            "code": "SLUG_ALREADY_TAKEN",
            "slug": exc.slug,
            "detail": str(exc),
        },
    )


@app.exception_handler(ProfileMediaError)
async def profile_media_error_handler(
    _request: Request,
    exc: ProfileMediaError,
) -> JSONResponse:
    """Return structured HTTP 400/413 payload for invalid or oversized avatar uploads."""
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "code": exc.code,
            "detail": exc.detail,
        },
    )


@app.get("/api/health")
async def health_check() -> dict[str, str]:
    """Return service health status."""
    return {"status": "ok"}
