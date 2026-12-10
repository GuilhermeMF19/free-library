import type { StudyCardDTO } from '../types/api';

function toGCalDate(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

export function buildGoogleCalendarReviewUrl(card: StudyCardDTO): string {
  const start = new Date(card.next_review_at);
  const validStart = Number.isNaN(start.getTime()) ? new Date() : start;
  const end = new Date(validStart.getTime() + 20 * 60 * 1000);

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `Revisão: ${card.prompt.slice(0, 100)}`,
    dates: `${toGCalDate(validStart)}/${toGCalDate(end)}`,
    details: `Active Recall - Biblioteca Digital 3D\n\nPergunta: ${card.prompt}${
      card.heading_context ? `\nSeção: ${card.heading_context}` : ''
    }`,
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
