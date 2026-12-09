import { describe, expect, it } from 'vitest';
import { resolveBookTouchAction } from '../scene/Book3D';
import { MAX_VISIBLE_SPINES_PER_SHELF, packShelfBooks } from '../scene/shelfPacking';
import type { BookSummaryDTO } from '../types/api';

function makeBook(index: number, overrides: Partial<BookSummaryDTO> = {}): BookSummaryDTO {
  return {
    id: `book-${index}`,
    shelf_id: 'shelf-1',
    position_on_shelf: index,
    title: `Livro de Teste ${index + 1}`,
    spine_color: index % 2 === 0 ? '#6e2c26' : '#264653',
    spine_style: index % 3 === 0 ? 'classic' : 'minimal',
    source_type: 'manual',
    visibility: 'private',
    embedding_status: 'ready',
    created_at: '2026-12-08T00:00:00Z',
    updated_at: '2026-12-08T00:00:00Z',
    ...overrides,
  };
}

describe('shelfPacking', () => {
  it('defines MAX_VISIBLE_SPINES_PER_SHELF as 18', () => {
    expect(MAX_VISIBLE_SPINES_PER_SHELF).toBe(18);
  });

  it('packs 25 books into 18 visible spines without X-axis overlap and reports overflowCount = 7', () => {
    const books = Array.from({ length: 25 }, (_, i) => makeBook(i));
    const result = packShelfBooks(books);

    expect(result.visible).toHaveLength(18);
    expect(result.overflowCount).toBe(7);

    // Check deterministic ordering and no X-axis overlap
    for (let i = 0; i < result.visible.length; i++) {
      const current = result.visible[i];
      expect(current.thickness).toBeGreaterThan(0.02);
      expect(current.height).toBeGreaterThan(0.2);
      expect(current.depth).toBeGreaterThan(0.15);

      if (i > 0) {
        const prev = result.visible[i - 1];
        const prevRight = prev.x + prev.thickness / 2;
        const currLeft = current.x - current.thickness / 2;
        expect(currLeft).toBeGreaterThanOrEqual(prevRight - 1e-6);
      }
    }

    // Bounds inside bookcase inner width (~1.72m usable between uprights)
    const first = result.visible[0];
    const last = result.visible[result.visible.length - 1];
    expect(first.x - first.thickness / 2).toBeGreaterThanOrEqual(-0.86);
    expect(last.x + last.thickness / 2).toBeLessThanOrEqual(0.86);
  });

  it('returns all books and overflowCount = 0 when count <= 18, and is deterministic', () => {
    const books = Array.from({ length: 5 }, (_, i) => makeBook(i));
    const firstRun = packShelfBooks(books);
    const secondRun = packShelfBooks(books);

    expect(firstRun.visible).toHaveLength(5);
    expect(firstRun.overflowCount).toBe(0);
    expect(firstRun).toEqual(secondRun);

    const emptyRun = packShelfBooks([]);
    expect(emptyRun.visible).toEqual([]);
    expect(emptyRun.overflowCount).toBe(0);
  });
});

describe('Book3D two-step touch interaction helper', () => {
  it('pulls out on first tap and opens on second tap of the same book', () => {
    const step1 = resolveBookTouchAction(null, 'book-1');
    expect(step1).toEqual({ nextSelectedId: 'book-1', shouldOpen: false });

    const step2 = resolveBookTouchAction(step1.nextSelectedId, 'book-1');
    expect(step2).toEqual({ nextSelectedId: null, shouldOpen: true });
  });

  it('switches selection without opening when tapping a different book', () => {
    const step1 = resolveBookTouchAction('book-1', 'book-2');
    expect(step1).toEqual({ nextSelectedId: 'book-2', shouldOpen: false });
  });
});
