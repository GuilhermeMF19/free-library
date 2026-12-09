import re
from dataclasses import dataclass

_HEADING_RE = re.compile(r"^(#{1,6})\s+(.+?)\s*#*\s*$")
_FENCE_RE = re.compile(r"^\s*(```|~~~)")


@dataclass(frozen=True)
class ChunkDraft:
    """Intermediate chunk produced from Markdown content before persistence."""

    chunk_index: int
    heading_context: str | None
    content: str


def _split_words_with_overlap(
    text: str,
    max_words: int,
    overlap_words: int,
) -> list[str]:
    """Split text into word-bounded windows with configurable overlap."""
    words = text.split()
    if not words:
        return []
    if len(words) <= max_words:
        return [" ".join(words)]

    effective_overlap = min(max(0, overlap_words), max_words - 1)
    step = max(1, max_words - effective_overlap)

    segments: list[str] = []
    start = 0
    while start < len(words):
        end = min(start + max_words, len(words))
        segments.append(" ".join(words[start:end]))
        if end >= len(words):
            break
        start += step
    return segments


def chunk_markdown(
    content_md: str,
    max_words: int = 350,
    overlap_words: int = 50,
) -> list[ChunkDraft]:
    """Split Markdown into semantic chunks preserving heading hierarchy and word overlap."""
    if max_words <= 0:
        raise ValueError("max_words must be greater than 0")
    if not content_md or not content_md.strip():
        return []

    sections: list[tuple[str | None, list[str]]] = []
    heading_stack: list[tuple[int, str]] = []
    current_lines: list[str] = []
    in_fence = False

    def _current_context() -> str | None:
        if not heading_stack:
            return None
        return " > ".join(title for _, title in heading_stack)

    def _flush_section() -> None:
        body = "\n".join(current_lines).strip()
        if body:
            sections.append((_current_context(), [body]))
        current_lines.clear()

    for line in content_md.splitlines():
        if _FENCE_RE.match(line):
            in_fence = not in_fence
            current_lines.append(line)
            continue

        if not in_fence:
            heading_match = _HEADING_RE.match(line)
            if heading_match:
                _flush_section()
                level = len(heading_match.group(1))
                title = heading_match.group(2).strip()
                while heading_stack and heading_stack[-1][0] >= level:
                    heading_stack.pop()
                heading_stack.append((level, title))
                continue

        current_lines.append(line)

    _flush_section()

    drafts: list[ChunkDraft] = []
    for heading_context, body_parts in sections:
        section_text = "\n\n".join(body_parts).strip()
        for segment in _split_words_with_overlap(section_text, max_words, overlap_words):
            drafts.append(
                ChunkDraft(
                    chunk_index=len(drafts),
                    heading_context=heading_context,
                    content=segment,
                )
            )
    return drafts
