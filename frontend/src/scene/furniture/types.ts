import type { ComponentType, ReactNode } from 'react';
import type { RoomItemDTO } from '../../types/api';
import type { LightingConfig } from '../themes';

export interface FurnitureItemProps {
  item: RoomItemDTO;
  lighting: LightingConfig;
  onFocusSlot?: (slotKey: string) => void;
  userElo?: string | null;
  children?: ReactNode;
}

export type FurnitureRenderer = ComponentType<FurnitureItemProps>;
