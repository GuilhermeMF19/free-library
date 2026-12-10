FROM python:3.12-slim

COPY --from=ghcr.io/astral-sh/uv:latest /uv /uvx /bin/

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    FASTEMBED_CACHE_PATH=/app/fastembed_cache

WORKDIR /app

COPY pyproject.toml ./
COPY alembic.ini ./
COPY alembic ./alembic
COPY app ./app

ARG INSTALL_LOCAL_LLM=false
RUN uv pip install --system --no-cache . \
    && if [ "$INSTALL_LOCAL_LLM" = "true" ]; then \
        uv pip install --system --no-cache llama-cpp-python --extra-index-url https://abetlen.github.io/llama-cpp-python/whl/cpu; \
    fi \
    && mkdir -p /app/fastembed_cache

EXPOSE 8000

CMD ["sh", "-c", "alembic upgrade head && python -m app.seed && exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 1"]
