import hashlib
import math
import re
import threading
from typing import Protocol

from app.config import Settings, get_settings
from app.services.text import strip_accents

EMBEDDING_DIMENSIONS = 384
_TOKEN_RE = re.compile(r"\w+", re.UNICODE)


class EmbeddingProvider(Protocol):
    """Protocol for text embedding providers producing 384-d vectors."""

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        """Embed a batch of document passages."""
        ...

    def embed_query(self, text: str) -> list[float]:
        """Embed a single search query."""
        ...


class FastEmbedProvider:
    """ONNX-based embedding provider using fastembed (no PyTorch dependency)."""

    def __init__(self, model_name: str = "intfloat/multilingual-e5-small") -> None:
        self.model_name = model_name
        self._model = None
        self._model_lock = threading.Lock()

    def _get_model(self):
        if self._model is None:
            with self._model_lock:
                if self._model is None:
                    from fastembed import TextEmbedding
                    from fastembed.common.model_description import ModelSource, PoolingType

                    if self.model_name == "intfloat/multilingual-e5-small":
                        supported = {
                            m["model"] for m in TextEmbedding.list_supported_models()
                        }
                        if self.model_name not in supported:
                            TextEmbedding.add_custom_model(
                                model="intfloat/multilingual-e5-small",
                                pooling=PoolingType.MEAN,
                                normalization=True,
                                sources=ModelSource(hf="Xenova/multilingual-e5-small"),
                                dim=384,
                                model_file="onnx/model_quantized.onnx",
                            )

                    self._model = TextEmbedding(model_name=self.model_name)
        return self._model

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        """Embed document passages using the E5 'passage: ' prefix."""
        if not texts:
            return []
        use_e5_prefix = "e5" in self.model_name.lower()
        payload = [f"passage: {text}" if use_e5_prefix else text for text in texts]
        vectors = list(self._get_model().embed(payload))
        return [vec.tolist() for vec in vectors]

    def embed_query(self, text: str) -> list[float]:
        """Embed a search query using the E5 'query: ' prefix."""
        payload = f"query: {text}" if "e5" in self.model_name.lower() else text
        vectors = list(self._get_model().embed([payload]))
        return vectors[0].tolist()


class HashTestEmbeddingProvider:
    """Deterministic 384-d unit-vector embedding provider for fast offline tests."""

    def __init__(self, dimensions: int = EMBEDDING_DIMENSIONS) -> None:
        self.dimensions = dimensions

    def _embed_text(self, text: str) -> list[float]:
        vec = [0.0] * self.dimensions
        tokens = _TOKEN_RE.findall(strip_accents(text.lower()))
        if not tokens:
            tokens = [text or "empty"]

        for token in tokens:
            digest = hashlib.blake2b(token.encode("utf-8"), digest_size=8).digest()
            raw = int.from_bytes(digest, "little")
            idx = raw % self.dimensions
            sign = 1.0 if ((raw >> 8) & 1) == 0 else -1.0
            vec[idx] += sign

        norm = math.sqrt(sum(v * v for v in vec))
        if norm == 0.0:
            vec[0] = 1.0
            return vec
        return [v / norm for v in vec]

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        """Return deterministic unit vectors for document passages."""
        return [self._embed_text(text) for text in texts]

    def embed_query(self, text: str) -> list[float]:
        """Return a deterministic unit vector for a search query."""
        return self._embed_text(text)


def get_embedding_provider(settings: Settings | None = None) -> EmbeddingProvider:
    """Instantiate the configured embedding provider."""
    cfg = settings or get_settings()
    if cfg.embedding_provider.lower() in {"hash", "test"}:
        return HashTestEmbeddingProvider()
    return FastEmbedProvider(model_name=cfg.embedding_model)
