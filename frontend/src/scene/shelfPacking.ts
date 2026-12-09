import type { BookSummaryDTO } from '../types/api';

export const MAX_VISIBLE_SPINES_PER_SHELF = 18;

const SHELF_USABLE_WIDTH = 1.66; // Bookcase inner width is 1.76m; leave 0.05m margin each side
const SHELF_START_X = -SHELF_USABLE_WIDTH / 2;
const SPINE_GAP = 0.004;

const FALLBACK_SPINE_COLORS = [
  '#6e2c26',
  '#264653',
  '#2a4d3b',
  '#4a3525',
  '#3b3355',
  '#7c5228',
  '#1f3a52',
  '#5a2a38',
];

export interface PlacedBook {
  book: BookSummaryDTO;
  x: number;
  thickness: number;
  height: number;
  depth: number;
  color: string;
}

export interface PackedShelfResult {
  visible: PlacedBook[];
  overflowCount: number;
}

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function unitRandom(seed: number, salt: number): number {
  const mixed = hashString(`${seed}:${salt}`);
  return (mixed % 10000) / 10000;
}

export function packShelfBooks(books: BookSummaryDTO[]): PackedShelfResult {
  if (books.length === 0) {
    return { visible: [], overflowCount: 0 };
  }

  const sorted = [...books].sort((a, b) => {
    if (a.position_on_shelf !== b.position_on_shelf) {
      return a.position_on_shelf - b.position_on_shelf;
    }
    return a.id.localeCompare(b.id);
  });

  const visibleBooks = sorted.slice(0, MAX_VISIBLE_SPINES_PER_SHELF);
  const overflowCount = Math.max(0, sorted.length - MAX_VISIBLE_SPINES_PER_SHELF);

  let cursorX = SHELF_START_X;
  const visible: PlacedBook[] = visibleBooks.map((book) => {
    const seed = hashString(book.id);
    const thickness = 0.038 + unitRandom(seed, 1) * 0.028; // [0.038, 0.066]
    const height = 0.28 + unitRandom(seed, 2) * 0.12; // [0.28, 0.40]
    const depth = 0.21 + unitRandom(seed, 3) * 0.05; // [0.21, 0.26]
    const color =
      book.spine_color && book.spine_color.trim().length > 0
        ? book.spine_color
        : FALLBACK_SPINE_COLORS[seed % FALLBACK_SPINE_COLORS.length];

    const x = cursorX + thickness / 2;
    cursorX += thickness + SPINE_GAP;

    return {
      book,
      x,
      thickness,
      height,
      depth,
      color,
    };
  });

  return { visible, overflowCount };
}
