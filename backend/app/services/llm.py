import asyncio
from collections.abc import Callable
import gc
import logging
from pathlib import Path
from typing import Any, Protocol

import httpx

from app.config import Settings, get_settings

logger = logging.getLogger(__name__)


class LLMProvider(Protocol):
    """Protocol for free/local or OpenAI-compatible chat completion providers."""

    async def generate(
        self,
        messages: list[dict[str, str]],
        max_tokens: int = 384,
        temperature: float = 0.3,
    ) -> str:
        """Generate a chat completion reply."""
        ...

    async def close(self) -> None:
        """Release any loaded model or HTTP client resources."""
        ...


class MockLLMProvider:
    """Deterministic LLM provider for automated tests."""

    def __init__(self, fixed_reply: str = "Resposta simulada do assistente.") -> None:
        self.fixed_reply = fixed_reply

    async def generate(
        self,
        messages: list[dict[str, str]],
        max_tokens: int = 384,
        temperature: float = 0.3,
    ) -> str:
        return self.fixed_reply

    async def close(self) -> None:
        return None


def _default_llama_loader(model_path: str) -> Any:
    """Load a quantized GGUF model with strict 1-thread CPU budget."""
    path = Path(model_path)
    if not path.is_file():
        raise FileNotFoundError(f"GGUF model file not found: {model_path}")
    from llama_cpp import Llama  # type: ignore[import-not-found]

    return Llama(
        model_path=str(path),
        n_ctx=2048,
        n_threads=1,
        n_batch=128,
        verbose=False,
    )


class LocalGGUFProvider:
    """On-demand GGUF provider with Semaphore(1), n_threads=1, and idle RAM unload."""

    def __init__(
        self,
        model_path: str,
        idle_unload_seconds: float = 300.0,
        loader: Callable[[str], Any] | None = None,
    ) -> None:
        self.model_path = model_path
        self.idle_unload_seconds = idle_unload_seconds
        self._loader = loader or _default_llama_loader
        self._semaphore = asyncio.Semaphore(1)
        self._model: Any = None
        self._unload_task: asyncio.Task[None] | None = None

    @property
    def is_loaded(self) -> bool:
        """Return whether the GGUF model is currently resident in memory."""
        return self._model is not None

    def _schedule_idle_unload(self) -> None:
        if self._unload_task is not None:
            self._unload_task.cancel()
        if self.idle_unload_seconds > 0:
            self._unload_task = asyncio.create_task(self._unload_after_idle())

    async def _unload_after_idle(self) -> None:
        try:
            await asyncio.sleep(self.idle_unload_seconds)
            async with self._semaphore:
                self._unload_sync()
        except asyncio.CancelledError:
            pass

    def _unload_sync(self) -> None:
        if self._model is not None:
            self._model = None
            gc.collect()
            logger.info("Unloaded local GGUF model from memory after idle timeout")

    async def generate(
        self,
        messages: list[dict[str, str]],
        max_tokens: int = 384,
        temperature: float = 0.3,
    ) -> str:
        async with self._semaphore:
            if self._unload_task is not None:
                self._unload_task.cancel()
                self._unload_task = None

            if self._model is None:
                self._model = await asyncio.to_thread(self._loader, self.model_path)

            try:
                result = await asyncio.to_thread(
                    self._model.create_chat_completion,
                    messages=messages,
                    max_tokens=max_tokens,
                    temperature=temperature,
                )
                return str(result["choices"][0]["message"]["content"]).strip()
            finally:
                if self._model is not None:
                    self._schedule_idle_unload()

    async def close(self) -> None:
        if self._unload_task is not None:
            self._unload_task.cancel()
            try:
                await self._unload_task
            except asyncio.CancelledError:
                pass
            self._unload_task = None
        async with self._semaphore:
            self._unload_sync()


class OpenAICompatibleProvider:
    """Client for free/self-hosted OpenAI-compatible endpoints (e.g., Ollama)."""

    def __init__(
        self,
        base_url: str,
        model_name: str,
        api_key: str | None = None,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.model_name = model_name
        self.api_key = api_key
        self._client = httpx.AsyncClient(timeout=60.0)

    async def generate(
        self,
        messages: list[dict[str, str]],
        max_tokens: int = 384,
        temperature: float = 0.3,
    ) -> str:
        headers: dict[str, str] = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"

        resp = await self._client.post(
            f"{self.base_url}/v1/chat/completions",
            headers=headers,
            json={
                "model": self.model_name,
                "messages": messages,
                "max_tokens": max_tokens,
                "temperature": temperature,
            },
        )
        resp.raise_for_status()
        data = resp.json()
        return str(data["choices"][0]["message"]["content"]).strip()

    async def close(self) -> None:
        await self._client.aclose()


def get_llm_provider(settings: Settings | None = None) -> LLMProvider:
    """Instantiate the configured LLMProvider."""
    cfg = settings or get_settings()
    if cfg.llm_provider == "mock":
        return MockLLMProvider()
    if cfg.llm_provider == "openai_compatible" and cfg.llm_base_url:
        return OpenAICompatibleProvider(
            base_url=cfg.llm_base_url,
            model_name=cfg.llm_model_name,
            api_key=cfg.llm_api_key,
        )
    return LocalGGUFProvider(
        model_path=cfg.llm_model_path,
        idle_unload_seconds=float(cfg.llm_idle_unload_seconds),
    )
