from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.plans import PlanLimitExceededError
from app.routers.auth import router as auth_router
from app.routers.books import router as books_router
from app.routers.library import ShelfNotEmptyError, router as library_router

app = FastAPI(title="Biblioteca Digital 3D API", version="0.1.0")
app.state.enqueue_book_indexing = None
app.include_router(auth_router)
app.include_router(library_router)
app.include_router(books_router)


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


@app.get("/api/health")
async def health_check() -> dict[str, str]:
    """Return service health status."""
    return {"status": "ok"}
