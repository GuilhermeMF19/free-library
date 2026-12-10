import { ArmchairModel } from './ArmchairModel';
import { BookcaseModel } from './BookcaseModel';
import { CoffeeTableModel } from './CoffeeTableModel';
import { DeskModel } from './DeskModel';
import { FloorLampModel } from './FloorLampModel';
import { GlobeStandModel } from './GlobeStandModel';
import { PlantModel } from './PlantModel';
import { RugModel } from './RugModel';
import { StudyBoardModel } from './StudyBoardModel';
import { TrophyPedestalModel } from './TrophyPedestalModel';
import type { FurnitureRenderer } from './types';
import { WallArtModel } from './WallArtModel';
import { WallClockModel } from './WallClockModel';

export const FURNITURE_REGISTRY: Record<string, FurnitureRenderer> = {
  bookcase: BookcaseModel,
  desk: DeskModel,
  wall_art: WallArtModel,
  floor_lamp: FloorLampModel,
  plant: PlantModel,
  rug: RugModel,
  armchair: ArmchairModel,
  coffee_table: CoffeeTableModel,
  globe_stand: GlobeStandModel,
  wall_clock: WallClockModel,
  study_board: StudyBoardModel,
  trophy_pedestal: TrophyPedestalModel,
};
