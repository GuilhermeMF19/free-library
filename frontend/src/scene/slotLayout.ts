export type RoomSlotKey =
  | 'wall_left_1'
  | 'wall_left_2'
  | 'wall_right_1'
  | 'wall_right_2'
  | 'corner_left'
  | 'corner_right'
  | 'center_floor'
  | 'seating'
  | 'side_table';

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
  minExternalCoord: 3.75,
  minCameraY: 1.25,
  minDistance: 2.8,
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
  corner_right: {
    key: 'corner_right',
    position: [2.75, 0, -2.55],
    rotation: [0, -Math.PI / 4, 0],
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
  side_table: {
    key: 'side_table',
    position: [1.05, 0, 2.35],
    rotation: [0, 0, 0],
    footprint: [0.7, 0.7],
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
    position: [3.85, 1.55, -1.35],
    target: [-3.1, 1.35, -1.35],
  },
  wall_left_2: {
    key: 'wall_left_2',
    label: 'Estante Esquerda 2',
    position: [3.85, 1.55, 1.05],
    target: [-3.1, 1.35, 1.05],
  },
  wall_right_1: {
    key: 'wall_right_1',
    label: 'Parede Direita 1',
    position: [-1.35, 1.55, 3.85],
    target: [-1.35, 1.35, -3.1],
  },
  wall_right_2: {
    key: 'wall_right_2',
    label: 'Parede Direita 2',
    position: [1.05, 1.55, 3.85],
    target: [1.05, 1.35, -3.1],
  },
  corner_left: {
    key: 'corner_left',
    label: 'Canto Esquerdo',
    position: [2.4, 2.9, 6.2],
    target: [-2.5, 1.0, 2.6],
  },
  corner_right: {
    key: 'corner_right',
    label: 'Canto Direito',
    position: [6.2, 2.8, 2.4],
    target: [2.6, 0.95, -2.4],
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
  side_table: {
    key: 'side_table',
    label: 'Mesa Lateral',
    position: [4.6, 2.7, 5.4],
    target: [1.05, 0.55, 2.35],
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
 * Minimum OrbitControls distance compatible with both ROOM_BOUNDS.minDistance
 * and the nearest external camera coordinate for a given target.
 */
export function getMinCameraDistanceForTarget(target: Vec3): number {
  const distToXEdge = Math.max(0, ROOM_BOUNDS.minExternalCoord - target[0]);
  const distToZEdge = Math.max(0, ROOM_BOUNDS.minExternalCoord - target[2]);
  return Math.max(ROOM_BOUNDS.minDistance, Math.min(distToXEdge, distToZEdge));
}

/**
 * Ensures the camera always stays external to the isometric cutaway room
 * (outside at least one open +X or +Z side of the [-3.6, 3.6] footprint),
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

  let px = position[0];
  let py = Math.max(position[1], ROOM_BOUNDS.minCameraY);
  let pz = position[2];

  if (px < ROOM_BOUNDS.minExternalCoord && pz < ROOM_BOUNDS.minExternalCoord) {
    if (px >= pz) {
      px = ROOM_BOUNDS.minExternalCoord;
    } else {
      pz = ROOM_BOUNDS.minExternalCoord;
    }
  }

  let dx = px - clampedTarget[0];
  let dy = py - clampedTarget[1];
  let dz = pz - clampedTarget[2];
  let dist = Math.hypot(dx, dy, dz);

  if (dist < 0.0001) {
    dx = 1;
    dy = 0.5;
    dz = 1;
    dist = Math.hypot(dx, dy, dz);
  }

  const targetMinDist = getMinCameraDistanceForTarget(clampedTarget);
  if (dist < targetMinDist || dist > ROOM_BOUNDS.maxDistance) {
    const clampedDist = clampValue(dist, targetMinDist, ROOM_BOUNDS.maxDistance);
    const scale = clampedDist / dist;
    px = clampedTarget[0] + dx * scale;
    py = Math.max(ROOM_BOUNDS.minCameraY, clampedTarget[1] + dy * scale);
    pz = clampedTarget[2] + dz * scale;

    if (px < ROOM_BOUNDS.minExternalCoord && pz < ROOM_BOUNDS.minExternalCoord) {
      if (px >= pz) {
        px = ROOM_BOUNDS.minExternalCoord;
      } else {
        pz = ROOM_BOUNDS.minExternalCoord;
      }
    }
  }

  return {
    position: [px, py, pz],
    target: clampedTarget,
  };
}
