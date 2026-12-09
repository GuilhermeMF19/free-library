export type RoomSlotKey =
  | 'wall_left_1'
  | 'wall_left_2'
  | 'wall_right_1'
  | 'wall_right_2'
  | 'corner_left'
  | 'center_floor'
  | 'seating';

export type Vec3 = [number, number, number];

export interface SlotTransform {
  key: RoomSlotKey;
  position: Vec3;
  rotation: Vec3;
  /** World-space [widthX, depthZ] footprint used for layout & collision checks */
  footprint: [number, number];
}

export interface CameraPreset {
  key: string;
  label: string;
  position: Vec3;
  target: Vec3;
}

export const ROOM_BOUNDS = {
  halfSize: 3.6,
  size: 7.2,
  wallHeight: 3.4,
  wallThickness: 0.22,
  floorThickness: 0.22,
  minExternalCoord: 1.4,
  minCameraY: 1.8,
  minDistance: 4.0,
  maxDistance: 20.0,
} as const;

export const SLOT_TRANSFORMS: Record<RoomSlotKey, SlotTransform> = {
  wall_left_1: {
    key: 'wall_left_1',
    position: [-3.3, 0, -1.35],
    rotation: [0, Math.PI / 2, 0],
    footprint: [0.48, 1.9],
  },
  wall_left_2: {
    key: 'wall_left_2',
    position: [-3.3, 0, 1.05],
    rotation: [0, Math.PI / 2, 0],
    footprint: [0.48, 1.9],
  },
  wall_right_1: {
    key: 'wall_right_1',
    position: [-1.35, 0, -3.3],
    rotation: [0, 0, 0],
    footprint: [1.9, 0.48],
  },
  wall_right_2: {
    key: 'wall_right_2',
    position: [1.05, 0, -3.3],
    rotation: [0, 0, 0],
    footprint: [1.9, 0.48],
  },
  corner_left: {
    key: 'corner_left',
    position: [-2.75, 0, 2.85],
    rotation: [0, Math.PI / 4, 0],
    footprint: [0.75, 0.75],
  },
  center_floor: {
    key: 'center_floor',
    position: [0.25, 0.008, 0.25],
    rotation: [0, 0, 0],
    footprint: [2.6, 2.0],
  },
  seating: {
    key: 'seating',
    position: [1.95, 0, 1.85],
    rotation: [0, -Math.PI * 0.75, 0],
    footprint: [1.05, 1.05],
  },
};

export const CAMERA_PRESETS: Record<string, CameraPreset> = {
  overview: {
    key: 'overview',
    label: 'Vista Geral',
    position: [9.4, 7.4, 9.4],
    target: [-0.2, 1.15, -0.2],
  },
  wall_left_1: {
    key: 'wall_left_1',
    label: 'Estante Esquerda 1',
    position: [3.2, 3.1, 2.6],
    target: [-3.1, 1.35, -1.35],
  },
  wall_left_2: {
    key: 'wall_left_2',
    label: 'Estante Esquerda 2',
    position: [3.4, 3.0, 4.2],
    target: [-3.1, 1.35, 1.05],
  },
  wall_right_1: {
    key: 'wall_right_1',
    label: 'Parede Direita 1',
    position: [2.6, 3.1, 3.2],
    target: [-1.35, 1.35, -3.1],
  },
  wall_right_2: {
    key: 'wall_right_2',
    label: 'Parede Direita 2',
    position: [4.2, 3.0, 3.4],
    target: [1.05, 1.35, -3.1],
  },
  corner_left: {
    key: 'corner_left',
    label: 'Canto Esquerdo',
    position: [2.4, 2.9, 6.2],
    target: [-2.5, 1.0, 2.6],
  },
  center_floor: {
    key: 'center_floor',
    label: 'Centro do Piso',
    position: [5.6, 5.2, 5.6],
    target: [0.25, 0.4, 0.25],
  },
  seating: {
    key: 'seating',
    label: 'Área de Leitura',
    position: [5.8, 3.2, 5.8],
    target: [1.8, 0.8, 1.7],
  },
};

export function getCameraPreset(focus: string | null | undefined): CameraPreset {
  if (!focus || !CAMERA_PRESETS[focus]) {
    return CAMERA_PRESETS.overview;
  }
  return CAMERA_PRESETS[focus];
}

function clampValue(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Ensures the camera always stays external to the isometric cutaway room,
 * above the floor plane, and within min/max zoom distance.
 */
export function clampCameraZoom(
  position: Vec3,
  target: Vec3,
): { position: Vec3; target: Vec3 } {
  const clampedTarget: Vec3 = [
    clampValue(target[0], -3.4, 3.0),
    clampValue(target[1], 0.4, 2.4),
    clampValue(target[2], -3.4, 3.0),
  ];

  let px = Math.max(position[0], ROOM_BOUNDS.minExternalCoord);
  let py = Math.max(position[1], ROOM_BOUNDS.minCameraY);
  let pz = Math.max(position[2], ROOM_BOUNDS.minExternalCoord);

  let dx = px - clampedTarget[0];
  let dy = py - clampedTarget[1];
  let dz = pz - clampedTarget[2];
  let dist = Math.hypot(dx, dy, dz);

  if (dist < 0.0001) {
    dx = 1;
    dy = 0.75;
    dz = 1;
    dist = Math.hypot(dx, dy, dz);
  }

  if (dist < ROOM_BOUNDS.minDistance) {
    const scale = ROOM_BOUNDS.minDistance / dist;
    px = clampedTarget[0] + dx * scale;
    py = clampedTarget[1] + dy * scale;
    pz = clampedTarget[2] + dz * scale;
  } else if (dist > ROOM_BOUNDS.maxDistance) {
    const scale = ROOM_BOUNDS.maxDistance / dist;
    px = clampedTarget[0] + dx * scale;
    py = clampedTarget[1] + dy * scale;
    pz = clampedTarget[2] + dz * scale;
  }

  px = Math.max(px, ROOM_BOUNDS.minExternalCoord);
  py = Math.max(py, ROOM_BOUNDS.minCameraY);
  pz = Math.max(pz, ROOM_BOUNDS.minExternalCoord);

  return {
    position: [px, py, pz],
    target: clampedTarget,
  };
}
