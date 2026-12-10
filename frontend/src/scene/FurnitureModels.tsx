import type { ReactNode } from 'react';
import type { RoomItemDTO } from '../types/api';
import { BOOKCASE_SHELF_Y } from './furniture/BookcaseModel';
import { FURNITURE_REGISTRY } from './furniture/registry';
import { SLOT_TRANSFORMS, type RoomSlotKey } from './slotLayout';
import type { LightingConfig } from './themes';

export { BOOKCASE_SHELF_Y };

interface FurnitureModelsProps {
  items: RoomItemDTO[];
  lighting: LightingConfig;
  onFocusSlot?: (slotKey: string) => void;
  userElo?: string | null;
  renderBookcaseContent?: (item: RoomItemDTO) => ReactNode;
}

export function FurnitureModels({
  items,
  lighting,
  onFocusSlot,
  userElo,
  renderBookcaseContent,
}: FurnitureModelsProps) {
  return (
    <group name="room-furniture">
      {items.map((item) => {
        const transform = SLOT_TRANSFORMS[item.slot_key as RoomSlotKey];
        const Renderer = Object.hasOwn(FURNITURE_REGISTRY, item.item_type)
          ? FURNITURE_REGISTRY[item.item_type]
          : undefined;
        if (!transform || !Renderer) return null;

        return (
          <group
            key={item.id}
            position={transform.position}
            rotation={transform.rotation}
          >
            <Renderer
              item={item}
              lighting={lighting}
              onFocusSlot={onFocusSlot}
              userElo={userElo}
            >
              {item.item_type === 'bookcase'
                ? renderBookcaseContent?.(item)
                : null}
            </Renderer>
          </group>
        );
      })}
    </group>
  );
}
