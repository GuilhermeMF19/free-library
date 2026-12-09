import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  Eye,
  Layers,
  Pencil,
  Plus,
  X,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { MAX_VISIBLE_SPINES_PER_SHELF } from '../scene/shelfPacking';
import { useLibraryStore } from '../store/useLibraryStore';
import type { ShelfDTO } from '../types/api';
import { CustomSelect } from './CustomSelect';

interface ShelfDrawerProps {
  open: boolean;
  initialShelfId?: string | null;
  onClose: () => void;
  onNewBook?: (shelfId: string) => void;
}

export function ShelfDrawer({
  open,
  initialShelfId,
  onClose,
  onNewBook,
}: ShelfDrawerProps) {
  const mode = useLibraryStore((s) => s.mode);
  const library = useLibraryStore((s) => s.library);
  const catalog = useLibraryStore((s) => s.catalog);
  const setLibrary = useLibraryStore((s) => s.setLibrary);
  const openBook = useLibraryStore((s) => s.openBook);
  const setCameraFocus = useLibraryStore((s) => s.setCameraFocus);

  const [editingShelfId, setEditingShelfId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [savingRename, setSavingRename] = useState(false);
  const [movingBookId, setMovingBookId] = useState<string | null>(null);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [expandedShelfId, setExpandedShelfId] = useState<string | null>(null);
  const wasOpenRef = useRef(false);
  const prevInitialShelfIdRef = useRef<string | null | undefined>(initialShelfId);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }

    const justOpened = !wasOpenRef.current;
    const initialChanged = initialShelfId !== prevInitialShelfIdRef.current;
    if (!justOpened && !initialChanged) {
      return;
    }
    if (!initialShelfId && !library?.shelves.length) {
      return;
    }

    wasOpenRef.current = true;
    prevInitialShelfIdRef.current = initialShelfId;

    if (initialShelfId) {
      setExpandedShelfId(initialShelfId);
    } else if (library?.shelves.length) {
      setExpandedShelfId(library.shelves[0].id);
    }
  }, [open, initialShelfId, library?.shelves]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !editingShelfId) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, editingShelfId, onClose]);

  if (!open || !library) {
    return null;
  }

  const itemById = new Map(library.room_items.map((item) => [item.id, item]));

  const bookcases = library.room_items.filter((i) => i.item_type === 'bookcase');

  const reorderOrMoveShelf = async (
    shelf: ShelfDTO,
    targetRoomItemId: string,
    targetPositionIndex: number,
  ) => {
    setSavingRename(true);
    setRenameError(null);
    try {
      if (mode === 'authenticated') {
        await apiClient.updateShelf(shelf.id, {
          room_item_id: targetRoomItemId,
          position_index: targetPositionIndex,
        });
        const refreshed = await apiClient.getMyLibrary();
        setLibrary(refreshed);
      } else {
        const occupant = library.shelves.find(
          (s) =>
            s.room_item_id === targetRoomItemId &&
            s.position_index === targetPositionIndex &&
            s.id !== shelf.id,
        );
        setLibrary({
          ...library,
          shelves: library.shelves.map((s) => {
            if (s.id === shelf.id) {
              return {
                ...s,
                room_item_id: targetRoomItemId,
                position_index: targetPositionIndex,
              };
            }
            if (occupant && s.id === occupant.id) {
              return {
                ...s,
                room_item_id: shelf.room_item_id,
                position_index: shelf.position_index,
              };
            }
            return s;
          }),
        });
      }
    } catch (err) {
      setRenameError(
        err instanceof Error ? err.message : 'Não foi possível reordenar a prateleira.',
      );
    } finally {
      setSavingRename(false);
    }
  };

  const startEditing = (shelf: ShelfDTO) => {
    setEditingShelfId(shelf.id);
    setDraftName(shelf.name);
    setRenameError(null);
  };

  const commitRename = async (shelf: ShelfDTO) => {
    const trimmed = draftName.trim();
    if (!trimmed || trimmed === shelf.name) {
      setEditingShelfId(null);
      return;
    }

    setSavingRename(true);
    setRenameError(null);
    try {
      if (mode === 'authenticated') {
        const updatedShelf = await apiClient.renameShelf(shelf.id, trimmed);
        setLibrary({
          ...library,
          shelves: library.shelves.map((s) =>
            s.id === shelf.id ? updatedShelf : s,
          ),
        });
      } else {
        setLibrary({
          ...library,
          shelves: library.shelves.map((s) =>
            s.id === shelf.id ? { ...s, name: trimmed } : s,
          ),
        });
      }
      setEditingShelfId(null);
    } catch (err) {
      setRenameError(
        err instanceof Error ? err.message : 'Não foi possível renomear a prateleira.',
      );
    } finally {
      setSavingRename(false);
    }
  };

  const moveBookToShelf = async (bookId: string, targetShelfId: string) => {
    if (mode === 'shared_readonly') return;
    const targetBook = library.books.find((b) => b.id === bookId);
    if (!targetBook || targetBook.shelf_id === targetShelfId) return;

    setMovingBookId(bookId);
    setRenameError(null);
    try {
      if (mode === 'authenticated') {
        await apiClient.updateBook(bookId, { shelf_id: targetShelfId });
      } else if (mode === 'demo') {
        const state = useLibraryStore.getState();
        const cached = state.demoBooksById[bookId];
        if (cached) {
          useLibraryStore.setState({
            demoBooksById: {
              ...state.demoBooksById,
              [bookId]: { ...cached, shelf_id: targetShelfId },
            },
            activeBook:
              state.activeBook?.id === bookId
                ? { ...state.activeBook, shelf_id: targetShelfId }
                : state.activeBook,
          });
        }
      }
      const nextBooks = library.books.map((b) =>
        b.id === bookId ? { ...b, shelf_id: targetShelfId } : b,
      );
      const countByShelf = new Map<string, number>();
      for (const b of nextBooks) {
        countByShelf.set(b.shelf_id, (countByShelf.get(b.shelf_id) ?? 0) + 1);
      }
      setLibrary({
        ...library,
        books: nextBooks,
        shelves: library.shelves.map((s) => ({
          ...s,
          book_count: countByShelf.get(s.id) ?? 0,
        })),
      });
    } catch (err) {
      setRenameError(
        err instanceof Error ? err.message : 'Não foi possível mover o livro.',
      );
    } finally {
      setMovingBookId(null);
    }
  };

  const sortedShelves = [...library.shelves].sort((a, b) => {
    const itemA = itemById.get(a.room_item_id)?.slot_key ?? '';
    const itemB = itemById.get(b.room_item_id)?.slot_key ?? '';
    if (itemA !== itemB) return itemA.localeCompare(itemB);
    return a.position_index - b.position_index;
  });

  return (
    <aside
      role="dialog"
      aria-modal="false"
      aria-label="Gaveta de Estantes e Livros"
      className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-zinc-800 bg-zinc-950/95 text-zinc-100 shadow-2xl backdrop-blur-xl"
    >
      <div className="flex items-center justify-between border-b border-zinc-800/80 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-400">
            <Layers className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              Estantes & Prateleiras
            </h2>
            <p className="text-[11px] text-zinc-400">
              {library.books.length} livro(s) em {library.shelves.length} prateleira(s)
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar gaveta de estantes"
          className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {renameError && (
        <div className="mx-5 mt-3 rounded-lg border border-red-500/30 bg-red-950/70 px-3 py-2 text-xs text-red-200">
          {renameError}
        </div>
      )}

      <div className="flex-1 space-y-3 overflow-y-auto p-5">
        {sortedShelves.length === 0 ? (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 text-center text-xs text-zinc-400">
            Nenhuma estante encontrada nesta biblioteca. Adicione uma estante em
            &ldquo;Customizar&rdquo;.
          </div>
        ) : (
          sortedShelves.map((shelf) => {
            const roomItem = itemById.get(shelf.room_item_id);
            const slotName =
              roomItem && catalog?.slots[roomItem.slot_key]?.name
                ? catalog.slots[roomItem.slot_key].name
                : roomItem?.slot_key ?? 'Estante';
            const shelfBooks = library.books
              .filter((b) => b.shelf_id === shelf.id)
              .sort(
                (a, b) =>
                  a.position_on_shelf - b.position_on_shelf ||
                  a.id.localeCompare(b.id),
              );
            const overflow = Math.max(0, shelfBooks.length - MAX_VISIBLE_SPINES_PER_SHELF);
            const isExpanded = expandedShelfId === shelf.id;
            const isEditing = editingShelfId === shelf.id;

            return (
              <div
                key={shelf.id}
                className="rounded-xl border border-zinc-800 bg-zinc-900/50"
              >
                <div className="flex items-center justify-between gap-2 px-3.5 py-3">
                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={draftName}
                          onChange={(e) => setDraftName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void commitRename(shelf);
                            if (e.key === 'Escape') setEditingShelfId(null);
                          }}
                          autoFocus
                          className="w-full rounded-md border border-amber-500/60 bg-zinc-950 px-2 py-1 text-xs text-zinc-100 focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={savingRename}
                          onClick={() => void commitRename(shelf)}
                          aria-label="Salvar nome da prateleira"
                          className="rounded-md bg-amber-500 p-1 text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedShelfId(isExpanded ? null : shelf.id)
                        }
                        className="w-full text-left"
                      >
                        <div className="flex items-center gap-2">
                          <span className="truncate text-xs font-semibold text-zinc-100">
                            {shelf.name}
                          </span>
                          <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-300">
                            {shelfBooks.length}
                          </span>
                          {overflow > 0 && (
                            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                              +{overflow} na gaveta
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] text-zinc-500">
                          {slotName} · Prateleira {shelf.position_index + 1}
                        </div>
                      </button>
                    )}
                  </div>

                  {!isEditing && (
                    <div className="flex shrink-0 items-center gap-0.5">
                      {mode !== 'shared_readonly' && (
                        <>
                          <button
                            type="button"
                            disabled={savingRename || shelf.position_index <= 0}
                            onClick={() =>
                              void reorderOrMoveShelf(
                                shelf,
                                shelf.room_item_id,
                                shelf.position_index - 1,
                              )
                            }
                            title="Subir prateleira"
                            aria-label={`Subir ${shelf.name}`}
                            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={savingRename || shelf.position_index >= 3}
                            onClick={() =>
                              void reorderOrMoveShelf(
                                shelf,
                                shelf.room_item_id,
                                shelf.position_index + 1,
                              )
                            }
                            title="Descer prateleira"
                            aria-label={`Descer ${shelf.name}`}
                            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => startEditing(shelf)}
                            title="Renomear prateleira"
                            aria-label={`Renomear ${shelf.name}`}
                            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                      {roomItem && (
                        <button
                          type="button"
                          onClick={() => {
                            setCameraFocus(roomItem.slot_key);
                            if (typeof window !== 'undefined' && window.innerWidth < 768) {
                              onClose();
                            }
                          }}
                          title="Ver estante de frente no 3D"
                          aria-label={`Focar ${shelf.name}`}
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-amber-300"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {isExpanded && (
                  <div className="border-t border-zinc-800/80 bg-zinc-950/60 px-3.5 py-2.5">
                    {mode !== 'shared_readonly' && bookcases.length > 1 && (
                      <div className="mb-2.5 flex items-center justify-between gap-2 rounded-lg border border-zinc-800/70 bg-zinc-900/40 px-2.5 py-1.5">
                        <span className="shrink-0 text-[11px] text-zinc-400">Estante:</span>
                        <CustomSelect
                          ariaLabel={`Escolher estante para ${shelf.name}`}
                          value={shelf.room_item_id}
                          disabled={savingRename}
                          className="min-w-0 flex-1"
                          buttonClassName="py-1 text-[11px]"
                          options={bookcases.map((bc) => ({
                            value: bc.id,
                            label: catalog?.slots[bc.slot_key]?.name ?? bc.slot_key,
                          }))}
                          onChange={(val) =>
                            void reorderOrMoveShelf(shelf, val, shelf.position_index)
                          }
                        />
                      </div>
                    )}
                    {shelfBooks.length === 0 ? (
                      <p className="py-2 text-center text-[11px] text-zinc-500">
                        Prateleira vazia.
                      </p>
                    ) : (
                      <ul className="space-y-1.5">
                        {shelfBooks.map((book, idx) => (
                          <li
                            key={book.id}
                            className="flex flex-col gap-1.5 rounded-lg border border-zinc-800/70 bg-zinc-900/60 px-2.5 py-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex min-w-0 flex-1 items-start gap-2">
                                <span
                                  className="mt-1 h-3.5 w-2 shrink-0 rounded-xs"
                                  style={{ backgroundColor: book.spine_color }}
                                />
                                <span className="line-clamp-2 text-xs leading-snug text-zinc-200">
                                  {book.title}
                                </span>
                                {idx >= MAX_VISIBLE_SPINES_PER_SHELF && (
                                  <span className="shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-[9px] text-zinc-400">
                                    gaveta
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  void openBook(book.id);
                                  onClose();
                                }}
                                className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber-500/15 px-2.5 py-1 text-[11px] font-medium text-amber-300 transition hover:bg-amber-500/25"
                              >
                                <BookOpen className="h-3 w-3" />
                                Abrir
                              </button>
                            </div>
                            {mode !== 'shared_readonly' && sortedShelves.length > 1 && (
                              <div className="flex items-center gap-2 pl-4">
                                <span className="shrink-0 text-[10px] text-zinc-500">
                                  Mover para:
                                </span>
                                <CustomSelect
                                  ariaLabel={`Mover ${book.title} para outra prateleira`}
                                  value={book.shelf_id}
                                  disabled={movingBookId === book.id}
                                  className="min-w-0 flex-1"
                                  buttonClassName="py-1 text-[11px]"
                                  options={sortedShelves.map((dest) => ({
                                    value: dest.id,
                                    label: dest.name,
                                  }))}
                                  onChange={(val) =>
                                    void moveBookToShelf(book.id, val)
                                  }
                                />
                              </div>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}

                    {mode !== 'shared_readonly' && onNewBook && (
                      <button
                        type="button"
                        onClick={() => onNewBook(shelf.id)}
                        className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-zinc-700 py-1.5 text-[11px] font-medium text-zinc-300 transition hover:border-amber-500/50 hover:text-amber-300"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Novo Livro nesta Prateleira
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
