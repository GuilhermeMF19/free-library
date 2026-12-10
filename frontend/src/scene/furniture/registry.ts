import { ArmchairModel } from './ArmchairModel';
import { BookcaseModel } from './BookcaseModel';
import { DeskModel } from './DeskModel';
import { FloorLampModel } from './FloorLampModel';
import { PlantModel } from './PlantModel';
import { RugModel } from './RugModel';
import type { FurnitureRenderer } from './types';
import { WallArtModel } from './WallArtModel';

export const FURNITURE_REGISTRY: Record<string, FurnitureRenderer> = {
  bookcase: BookcaseModel,
  desk: DeskModel,
  wall_art: WallArtModel,
  floor_lamp: FloorLampModel,
  plant: PlantModel,
  rug: RugModel,
  armchair: ArmchairModel,
};
