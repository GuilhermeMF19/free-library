from datetime import UTC, datetime, timedelta

from app.models import StudyCard


def _escape_ics(value: str) -> str:
    """Escape special characters according to RFC 5545 text rules."""
    return (
        value.replace("\\", "\\\\")
        .replace("\r\n", "\\n")
        .replace("\n", "\\n")
        .replace(",", "\\,")
        .replace(";", "\\;")
    )


def build_review_ics(card: StudyCard, library_url: str) -> str:
    """Build an RFC 5545 VCALENDAR string for a study card's next scheduled review."""
    now = datetime.now(UTC)
    start = card.next_review_at
    if start.tzinfo is None:
        start = start.replace(tzinfo=UTC)
    else:
        start = start.astimezone(UTC)
    end = start + timedelta(minutes=20)

    dtstamp = now.strftime("%Y%m%dT%H%M%SZ")
    dtstart = start.strftime("%Y%m%dT%H%M%SZ")
    dtend = end.strftime("%Y%m%dT%H%M%SZ")

    summary = _escape_ics(f"Revisão: {card.prompt[:120]}")
    description_parts = [f"Pergunta: {card.prompt}"]
    if card.heading_context:
        description_parts.append(f"Seção: {card.heading_context}")
    description_parts.append(f"Acesse em: {library_url}/estudo")
    description = _escape_ics("\n".join(description_parts))
    uid = f"study-card-{card.id}@biblioteca-digital"

    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Biblioteca Digital 3D//Second Brain//PT",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "BEGIN:VEVENT",
        f"UID:{uid}",
        f"DTSTAMP:{dtstamp}",
        f"DTSTART:{dtstart}",
        f"DTEND:{dtend}",
        f"SUMMARY:{summary}",
        f"DESCRIPTION:{description}",
        "END:VEVENT",
        "END:VCALENDAR",
        "",
    ]
    return "\r\n".join(lines)
