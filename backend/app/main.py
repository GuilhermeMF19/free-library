from fastapi import FastAPI

app = FastAPI(title="Biblioteca Digital 3D API", version="0.1.0")


@app.get("/api/health")
async def health_check() -> dict[str, str]:
    """Return service health status."""
    return {"status": "ok"}
