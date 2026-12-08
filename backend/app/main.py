from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.plans import PlanLimitExceededError
from app.routers.auth import router as auth_router

app = FastAPI(title="Biblioteca Digital 3D API", version="0.1.0")
app.include_router(auth_router)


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


@app.get("/api/health")
async def health_check() -> dict[str, str]:
    """Return service health status."""
    return {"status": "ok"}
