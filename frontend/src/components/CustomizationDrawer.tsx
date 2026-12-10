import { useEffect, useState } from 'react';
import { Crown, Eye, Lock, Palette, Sofa, Sun, Trash2, X } from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import type { RoomItemDTO, RoomSlotDefinition } from '../types/api';
import { CustomSelect } from './CustomSelect';

interface CustomizationDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function CustomizationDrawer({ open, onClose }: CustomizationDrawerProps) {
  const mode = useLibraryStore((s) => s.mode);
  const user = useLibraryStore((s) => s.user);
  const library = useLibraryStore((s) => s.library);
  const catalog = useLibraryStore((s) => s.catalog);
  const setTheme = useLibraryStore((s) => s.setTheme);
  const setSlotItem = useLibraryStore((s) => s.setSlotItem);
  const removeSlotItem = useLibraryStore((s) => s.removeSlotItem);
  const setCameraFocus = useLibraryStore((s) => s.setCameraFocus);

  const [activeTab, setActiveTab] = useState<'themes' | 'furniture'>('themes');
  const [selectedSlotKey, setSelectedSlotKey] = useState<string | null>(null);

  const slots = catalog ? Object.values(catalog.slots) : [];

  useEffect(() => {
    if (open && !selectedSlotKey && slots.length > 0) {
      setSelectedSlotKey(slots[0].key);
    }
  }, [open, selectedSlotKey, slots]);

  if (!open || !library || !catalog) {
    return null;
  }

  const isFreeAuthenticated = mode === 'authenticated' && user?.plan_tier === 'free';
  const bookcaseCount = library.room_items.filter(
    (item) => item.item_type === 'bookcase',
  ).length;
  const furnitureCount = library.room_items.filter(
    (item) => item.item_type !== 'bookcase',
  ).length;
  const maxBookcases = user?.limits.max_bookcases ?? 1;
  const maxFurniture = user?.limits.max_furniture_items ?? 2;
  const themes = Object.values(catalog.themes);
  const lightingPresets = Object.values(catalog.lighting_presets);

  const itemsBySlot = new Map<string, RoomItemDTO>();
  for (const item of library.room_items) {
    itemsBySlot.set(item.slot_key, item);
  }

  const activeSlot: RoomSlotDefinition | undefined =
    (selectedSlotKey ? catalog.slots[selectedSlotKey] : undefined) ?? slots[0];
  const currentSlotItem = activeSlot ? itemsBySlot.get(activeSlot.key) : undefined;

  return (
    <aside
      role="dialog"
      aria-modal="false"
      aria-label="Customizar Biblioteca"
      className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-zinc-800 bg-zinc-950/95 text-zinc-100 shadow-2xl backdrop-blur-xl"
    >
      <div className="flex items-center justify-between border-b border-zinc-800/80 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-400">
            <Palette className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">Customizar Ambiente</h2>
            <p className="text-[11px] text-zinc-400">
              Temas, iluminação e mobiliário da sala 3D
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar customização"
          className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-zinc-800/80 px-5 pt-2">
        <button
          type="button"
          onClick={() => setActiveTab('themes')}
          className={`flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition ${
            activeTab === 'themes'
              ? 'border-amber-400 text-amber-300'
              : 'border-transparent text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Sun className="h-3.5 w-3.5" />
          Temas & Luz
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('furniture')}
          className={`flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition ${
            activeTab === 'furniture'
              ? 'border-amber-400 text-amber-300'
              : 'border-transparent text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Sofa className="h-3.5 w-3.5" />
          Espaços & Móveis
        </button>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto p-5">
        {activeTab === 'themes' ? (
          <>
            <section className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Temas da Sala
              </h3>
              <div className="space-y-2.5">
                {themes.map((theme) => {
                  const active = library.room_theme === theme.key;
                  const locked =
                    isFreeAuthenticated && theme.plan_tier === 'premium';

                  return (
                    <button
                      key={theme.key}
                      type="button"
                      onClick={() => void setTheme({ room_theme: theme.key })}
                      className={`flex w-full items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition ${
                        active
                          ? 'border-amber-500/60 bg-amber-500/10'
                          : 'border-zinc-800 bg-zinc-900/60 hover:border-zinc-700 hover:bg-zinc-900'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-zinc-100">
                            {theme.name}
                          </span>
                          {theme.plan_tier === 'premium' && (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                locked
                                  ? 'bg-zinc-800 text-amber-300'
                                  : 'bg-amber-500/15 text-amber-300'
                              }`}
                            >
                              {locked ? (
                                <Lock className="h-2.5 w-2.5" />
                              ) : (
                                <Crown className="h-2.5 w-2.5" />
                              )}
                              Premium
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] leading-relaxed text-zinc-400">
                          {theme.description}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1 pt-0.5">
                        {[
                          theme.palette.wall,
                          theme.palette.floor,
                          theme.palette.trim,
                          theme.palette.accent,
                        ].map((hex, idx) => (
                          <span
                            key={idx}
                            className="h-4 w-4 rounded-full border border-white/15"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Iluminação
              </h3>
              <div className="grid grid-cols-2 gap-2">
                {lightingPresets.map((preset) => {
                  const active = library.lighting_preset === preset.key;
                  return (
                    <button
                      key={preset.key}
                      type="button"
                      onClick={() => void setTheme({ lighting_preset: preset.key })}
                      className={`rounded-xl border px-3 py-2.5 text-xs font-medium transition ${
                        active
                          ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                          : 'border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:border-zinc-700 hover:bg-zinc-900'
                      }`}
                    >
                      {preset.name}
                    </button>
                  );
                })}
              </div>
            </section>
          </>
        ) : (
          <div className="space-y-5">
            <section className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Selecione um Espaço
              </h3>
              <div className="grid grid-cols-1 gap-1.5">
                {slots.map((slot) => {
                  const occupied = itemsBySlot.get(slot.key);
                  const itemCatalog = occupied ? catalog.items[occupied.item_type] : null;
                  const isSelected = activeSlot?.key === slot.key;

                  return (
                    <div
                      key={slot.key}
                      className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs transition ${
                        isSelected
                          ? 'border-amber-500/60 bg-amber-500/10'
                          : 'border-zinc-800 bg-zinc-900/50 hover:border-zinc-700'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedSlotKey(slot.key)}
                        className="flex-1 text-left"
                      >
                        <div className="font-medium text-zinc-100">{slot.name}</div>
                        <div className="text-[11px] text-zinc-400">
                          {itemCatalog ? itemCatalog.name : 'Espaço vazio'}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setCameraFocus(slot.key)}
                        title="Focar câmera neste espaço"
                        aria-label={`Focar câmera em ${slot.name}`}
                        className="ml-2 rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-amber-300"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            {activeSlot && (
              <SlotEditor
                slot={activeSlot}
                currentItem={currentSlotItem}
                catalogItems={catalog.items}
                isFreeAuthenticated={isFreeAuthenticated}
                bookcaseCount={bookcaseCount}
                furnitureCount={furnitureCount}
                maxBookcases={maxBookcases}
                maxFurniture={maxFurniture}
                onApply={(itemType, styleVariant, finishVariant) =>
                  void setSlotItem(activeSlot.key, {
                    item_type: itemType,
                    style_variant: styleVariant,
                    finish_variant: finishVariant,
                  })
                }
                onRemove={() => void removeSlotItem(activeSlot.key)}
              />
            )}
          </div>
        )}
      </div>
    </aside>
  );
}

interface SlotEditorProps {
  slot: RoomSlotDefinition;
  currentItem: RoomItemDTO | undefined;
  catalogItems: Record<string, import('../types/api').ItemCatalogEntry>;
  isFreeAuthenticated: boolean;
  bookcaseCount: number;
  furnitureCount: number;
  maxBookcases: number;
  maxFurniture: number;
  onApply: (itemType: string, styleVariant: string, finishVariant: string) => void;
  onRemove: () => void;
}

function SlotEditor({
  slot,
  currentItem,
  catalogItems,
  isFreeAuthenticated,
  bookcaseCount,
  furnitureCount,
  maxBookcases,
  maxFurniture,
  onApply,
  onRemove,
}: SlotEditorProps) {
  const defaultType = currentItem?.item_type ?? slot.allowed_item_types[0] ?? '';
  const [itemType, setItemType] = useState(defaultType);
  const itemDef = catalogItems[itemType];
  const [styleVariant, setStyleVariant] = useState(
    currentItem?.style_variant ?? itemDef?.styles[0]?.key ?? '',
  );
  const [finishVariant, setFinishVariant] = useState(
    currentItem?.finish_variant ?? itemDef?.finishes[0]?.key ?? '',
  );

  useEffect(() => {
    const nextType = currentItem?.item_type ?? slot.allowed_item_types[0] ?? '';
    const nextDef = catalogItems[nextType];
    setItemType(nextType);
    setStyleVariant(currentItem?.style_variant ?? nextDef?.styles[0]?.key ?? '');
    setFinishVariant(currentItem?.finish_variant ?? nextDef?.finishes[0]?.key ?? '');
  }, [slot.key, currentItem, catalogItems, slot.allowed_item_types]);

  const handleTypeChange = (nextType: string) => {
    const nextDef = catalogItems[nextType];
    setItemType(nextType);
    setStyleVariant(nextDef?.styles[0]?.key ?? '');
    setFinishVariant(nextDef?.finishes[0]?.key ?? '');
  };

  return (
    <section className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-semibold text-zinc-100">
          Configurar: {slot.name}
        </h4>
        {currentItem && (
          <button
            type="button"
            onClick={onRemove}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-red-300 transition hover:bg-red-500/15"
          >
            <Trash2 className="h-3 w-3" />
            Remover
          </button>
        )}
      </div>

      <div className="space-y-2">
        <label className="block text-[11px] font-medium text-zinc-400">
          Tipo de Móvel
        </label>
        <div className="flex flex-wrap gap-1.5">
          {slot.allowed_item_types.map((typeKey) => {
            const def = catalogItems[typeKey];
            if (!def) return null;
            const active = itemType === typeKey;
            const isBookcase = typeKey === 'bookcase';
            const currentlyHoldsSameCategory = currentItem
              ? isBookcase
                ? currentItem.item_type === 'bookcase'
                : currentItem.item_type !== 'bookcase'
              : false;
            const isPremiumItem = def.plan_tier === 'premium';
            const isItemTierLocked = isFreeAuthenticated && isPremiumItem;
            const isQuotaLocked =
              isFreeAuthenticated &&
              !currentlyHoldsSameCategory &&
              (isBookcase
                ? bookcaseCount >= maxBookcases
                : furnitureCount >= maxFurniture);

            return (
              <button
                key={typeKey}
                type="button"
                onClick={() => handleTypeChange(typeKey)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                  active
                    ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                {def.name}
                {isPremiumItem && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                    {isItemTierLocked ? (
                      <Lock className="h-2.5 w-2.5" />
                    ) : (
                      <Crown className="h-2.5 w-2.5" />
                    )}
                    Premium
                  </span>
                )}
                {!isPremiumItem && isQuotaLocked && (
                  <Lock className="h-3 w-3 text-amber-400" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {itemDef && (
        <>
          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-zinc-400">
              Estilo
            </label>
            <CustomSelect
              ariaLabel="Estilo"
              value={styleVariant}
              options={itemDef.styles.map((opt) => ({
                value: opt.key,
                label: opt.name,
              }))}
              onChange={setStyleVariant}
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-zinc-400">
              Acabamento
            </label>
            <CustomSelect
              ariaLabel="Acabamento"
              value={finishVariant}
              options={itemDef.finishes.map((opt) => ({
                value: opt.key,
                label: opt.name,
              }))}
              onChange={setFinishVariant}
            />
          </div>

          <button
            type="button"
            onClick={() => onApply(itemType, styleVariant, finishVariant)}
            className="w-full rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
          >
            {currentItem ? 'Atualizar Espaço' : 'Colocar no Espaço'}
          </button>
        </>
      )}
    </section>
  );
}
