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
 * Minimum OrbitControls distance compatible with both ROOM_BOUNDS.minDistance
 * and the nearest external camera coordinate for a given target.
 */
export function getMinCameraDistanceForTarget(target: Vec3): number {
  const distToExternalBounds = Math.hypot(
    Math.max(0, ROOM_BOUNDS.minExternalCoord - target[0]),
    Math.max(0, ROOM_BOUNDS.minCameraY - target[1]),
    Math.max(0, ROOM_BOUNDS.minExternalCoord - target[2]),
  );
  return Math.max(ROOM_BOUNDS.minDistance, distToExternalBounds);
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

  const rawDx = position[0] - clampedTarget[0];
  const rawDy = position[1] - clampedTarget[1];
  const rawDz = position[2] - clampedTarget[2];
  const rawDist = Math.hypot(rawDx, rawDy, rawDz);

  // When the camera is in the external (+X, +Y, +Z) viewing octant relative to target,
  // clamp along the viewing ray so zooming in/out never snaps x/z laterally.
  if (rawDist >= 0.0001 && rawDx > 0 && rawDy > 0 && rawDz > 0) {
    const ux = rawDx / rawDist;
    const uy = rawDy / rawDist;
    const uz = rawDz / rawDist;

    const minDistX = (ROOM_BOUNDS.minExternalCoord - clampedTarget[0]) / ux;
    const minDistY = (ROOM_BOUNDS.minCameraY - clampedTarget[1]) / uy;
    const minDistZ = (ROOM_BOUNDS.minExternalCoord - clampedTarget[2]) / uz;
    const rayMinDist = Math.max(ROOM_BOUNDS.minDistance, minDistX, minDistY, minDistZ);

    if (rayMinDist <= ROOM_BOUNDS.maxDistance) {
      const clampedDist = clampValue(rawDist, rayMinDist, ROOM_BOUNDS.maxDistance);
      return {
        position: [
          clampedTarget[0] + ux * clampedDist,
          clampedTarget[1] + uy * clampedDist,
          clampedTarget[2] + uz * clampedDist,
        ],
        target: clampedTarget,
      };
    }
  }

  // Fallback for positions behind back walls, below floor, or steep grazing angles:
  // clamp to external bounds first, then enforce [minDistance, maxDistance]
  // without pushing any axis back inside the external bounds.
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
    let nextX = clampedTarget[0] + dx * scale;
    let nextY = clampedTarget[1] + dy * scale;
    let nextZ = clampedTarget[2] + dz * scale;

    let pinX = false;
    let pinY = false;
    let pinZ = false;

    for (let iter = 0; iter < 3; iter++) {
      const newPinX: boolean = pinX || nextX < ROOM_BOUNDS.minExternalCoord;
      const newPinY: boolean = pinY || nextY < ROOM_BOUNDS.minCameraY;
      const newPinZ: boolean = pinZ || nextZ < ROOM_BOUNDS.minExternalCoord;
      if (!newPinX && !newPinY && !newPinZ) break;
      if (iter > 0 && newPinX === pinX && newPinY === pinY && newPinZ === pinZ) break;

      pinX = newPinX;
      pinY = newPinY;
      pinZ = newPinZ;

      const fx = pinX ? ROOM_BOUNDS.minExternalCoord - clampedTarget[0] : dx;
      const fy = pinY ? ROOM_BOUNDS.minCameraY - clampedTarget[1] : dy;
      const fz = pinZ ? ROOM_BOUNDS.minExternalCoord - clampedTarget[2] : dz;

      const fixedSq =
        (pinX ? fx * fx : 0) + (pinY ? fy * fy : 0) + (pinZ ? fz * fz : 0);
      const freeSq =
        (pinX ? 0 : fx * fx) + (pinY ? 0 : fy * fy) + (pinZ ? 0 : fz * fz);
      const targetFreeSq = Math.max(
        0,
        ROOM_BOUNDS.minDistance * ROOM_BOUNDS.minDistance - fixedSq,
      );

      if (freeSq > 0.0001) {
        const freeScale = Math.sqrt(targetFreeSq / freeSq);
        nextX = clampedTarget[0] + (pinX ? fx : fx * freeScale);
        nextY = clampedTarget[1] + (pinY ? fy : fy * freeScale);
        nextZ = clampedTarget[2] + (pinZ ? fz : fz * freeScale);
      } else {
        nextX = pinX ? ROOM_BOUNDS.minExternalCoord : clampedTarget[0] + fx;
        nextZ = pinZ ? ROOM_BOUNDS.minExternalCoord : clampedTarget[2] + fz;
        nextY = Math.max(ROOM_BOUNDS.minCameraY, clampedTarget[1] + Math.sqrt(targetFreeSq));
        break;
      }
    }

    px = nextX;
    py = nextY;
    pz = nextZ;
  } else if (dist > ROOM_BOUNDS.maxDistance) {
    const scale = ROOM_BOUNDS.maxDistance / dist;
    px = Math.max(clampedTarget[0] + dx * scale, ROOM_BOUNDS.minExternalCoord);
    py = Math.max(clampedTarget[1] + dy * scale, ROOM_BOUNDS.minCameraY);
    pz = Math.max(clampedTarget[2] + dz * scale, ROOM_BOUNDS.minExternalCoord);
  }

  return {
    position: [px, py, pz],
    target: clampedTarget,
  };
}
