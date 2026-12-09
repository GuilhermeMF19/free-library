import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@react-three/fiber', () => ({
  useFrame: vi.fn(),
}));

vi.mock('@react-three/drei', () => ({
  Html: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="book-tooltip">{children}</div>
  ),
}));

import { Book3D } from '../scene/Book3D';
import type { PlacedBook } from '../scene/shelfPacking';

const placedBook: PlacedBook = {
  book: {
    id: 'book-touch-1',
    shelf_id: 'shelf-1',
    position_on_shelf: 0,
    title: 'Dom Casmurro',
    spine_color: '#6e2c26',
    spine_style: 'classic',
    source_type: 'manual',
    visibility: 'private',
    embedding_status: 'ready',
    created_at: '2026-12-08T00:00:00Z',
    updated_at: '2026-12-08T00:00:00Z',
  },
  x: -0.4,
  thickness: 0.05,
  height: 0.3,
  depth: 0.2,
  color: '#6e2c26',
};

describe('Book3D', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function dispatchPointerDown(target: HTMLElement, pointerType: string) {
    const ev = new Event('pointerdown', { bubbles: true });
    Object.defineProperty(ev, 'pointerType', { value: pointerType });
    fireEvent(target, ev);
  }

  it('captures touch pointerType in onPointerDown so click with MouseEvent still triggers 2-step touch', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const onSelectTouch = vi.fn();
    const onOpenBook = vi.fn();

    const { container, rerender } = render(
      <Book3D
        placed={placedBook}
        shelfSurfaceY={1}
        selectedTouchId={null}
        onSelectTouch={onSelectTouch}
        onOpenBook={onOpenBook}
      />,
    );

    const group = container.querySelector('[name="book-book-touch-1"]') as HTMLElement;
    expect(group).not.toBeNull();
    // Verify position-x / position-y bindings are used instead of a `position` array prop
    expect(group.getAttribute('position')).toBeNull();
    expect(group.getAttribute('position-x')).toBe('-0.4');
    expect(group.getAttribute('position-y')).toBe('1.15');

    // Step 1: pointerdown reports touch, followed by click whose nativeEvent is a MouseEvent (no pointerType)
    dispatchPointerDown(group, 'touch');
    fireEvent.click(group);

    expect(onSelectTouch).toHaveBeenCalledWith('book-touch-1');
    expect(onOpenBook).not.toHaveBeenCalled();

    // Re-render with book selected
    rerender(
      <Book3D
        placed={placedBook}
        shelfSurfaceY={1}
        selectedTouchId="book-touch-1"
        onSelectTouch={onSelectTouch}
        onOpenBook={onOpenBook}
      />,
    );

    // Step 2: second touch tap opens the book
    dispatchPointerDown(group, 'touch');
    fireEvent.click(group);

    expect(onSelectTouch).toHaveBeenLastCalledWith(null);
    expect(onOpenBook).toHaveBeenCalledWith('book-touch-1');
  });

  it('opens immediately on desktop mouse pointerdown + click', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const onSelectTouch = vi.fn();
    const onOpenBook = vi.fn();

    const { container } = render(
      <Book3D
        placed={placedBook}
        shelfSurfaceY={1}
        selectedTouchId={null}
        onSelectTouch={onSelectTouch}
        onOpenBook={onOpenBook}
      />,
    );

    const group = container.querySelector('[name="book-book-touch-1"]') as HTMLElement;
    dispatchPointerDown(group, 'mouse');
    fireEvent.click(group);

    expect(onSelectTouch).toHaveBeenCalledWith(null);
    expect(onOpenBook).toHaveBeenCalledWith('book-touch-1');
  });
});
