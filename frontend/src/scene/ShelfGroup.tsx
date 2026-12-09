import { useMemo, useState } from 'react';
import { Html } from '@react-three/drei';
import type { BookSummaryDTO, RoomItemDTO, ShelfDTO } from '../types/api';
import { Book3D } from './Book3D';
import { packShelfBooks } from './shelfPacking';

interface ShelfGroupProps {
  item: RoomItemDTO;
  shelves: ShelfDTO[];
  books: BookSummaryDTO[];
  shelfYPositions: readonly number[];
  onOpenBook: (bookId: string) => void;
  onOpenShelfDrawer?: (shelfId: string) => void;
}

const SHELF_BOARD_HALF_THICKNESS = 0.016;

export function ShelfGroup({
  item,
  shelves,
  books,
  shelfYPositions,
  onOpenBook,
  onOpenShelfDrawer,
}: ShelfGroupProps) {
  const [selectedTouchId, setSelectedTouchId] = useState<string | null>(null);

  const bookcaseShelves = useMemo(
    () =>
      shelves
        .filter((s) => s.room_item_id === item.id)
        .sort((a, b) => a.position_index - b.position_index),
    [shelves, item.id],
  );

  const packedByShelf = useMemo(() => {
    return bookcaseShelves.map((shelf) => {
      const shelfBooks = books.filter((b) => b.shelf_id === shelf.id);
      return {
        shelf,
        packed: packShelfBooks(shelfBooks),
      };
    });
  }, [bookcaseShelves, books]);

  return (
    <group name={`shelf-group-${item.slot_key}`}>
      {packedByShelf.map(({ shelf, packed }) => {
        const shelfCenterY = shelfYPositions[shelf.position_index];
        if (shelfCenterY === undefined) return null;
        const shelfSurfaceY = shelfCenterY + SHELF_BOARD_HALF_THICKNESS;

        return (
          <group key={shelf.id} name={`shelf-${shelf.id}`}>
            {packed.visible.map((placed) => (
              <Book3D
                key={placed.book.id}
                placed={placed}
                shelfSurfaceY={shelfSurfaceY}
                selectedTouchId={selectedTouchId}
                onSelectTouch={setSelectedTouchId}
                onOpenBook={onOpenBook}
              />
            ))}

            {packed.overflowCount > 0 && (
              <Html
                position={[0.74, shelfSurfaceY + 0.14, 0.22]}
                center
                distanceFactor={6}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenShelfDrawer?.(shelf.id);
                  }}
                  className="whitespace-nowrap rounded-full border border-amber-500/50 bg-zinc-950/90 px-2 py-0.5 text-[10px] font-semibold text-amber-300 shadow-md backdrop-blur-sm transition hover:border-amber-400 hover:bg-amber-500/20"
                  title={`Ver mais ${packed.overflowCount} livro(s) nesta prateleira`}
                >
                  +{packed.overflowCount} livros
                </button>
              </Html>
            )}
          </group>
        );
      })}
    </group>
  );
}
