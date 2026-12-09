import { describe, expect, it } from 'vitest';
import {
  CAMERA_PRESETS,
  ROOM_BOUNDS,
  SLOT_TRANSFORMS,
  clampCameraZoom,
  getCameraPreset,
  getMinCameraDistanceForTarget,
  type RoomSlotKey,
} from '../scene/slotLayout';

const EXPECTED_SLOTS: RoomSlotKey[] = [
  'wall_left_1',
  'wall_left_2',
  'wall_right_1',
  'wall_right_2',
  'corner_left',
  'center_floor',
  'seating',
];

function boxesOverlapXZ(
  a: { x: number; z: number; halfW: number; halfD: number },
  b: { x: number; z: number; halfW: number; halfD: number },
): boolean {
  const overlapX = Math.abs(a.x - b.x) < a.halfW + b.halfW;
  const overlapZ = Math.abs(a.z - b.z) < a.halfD + b.halfD;
  return overlapX && overlapZ;
}

describe('scene slotLayout & external camera constraints', () => {
  it('defines valid 3D transforms for all 7 catalog slots inside room bounds without collisions', () => {
    expect(Object.keys(SLOT_TRANSFORMS).sort()).toEqual([...EXPECTED_SLOTS].sort());

    const footprints: Array<{
      key: string;
      x: number;
      z: number;
      halfW: number;
      halfD: number;
    }> = [];

    for (const slotKey of EXPECTED_SLOTS) {
      const transform = SLOT_TRANSFORMS[slotKey];
      expect(transform).toBeDefined();
      expect(transform.position).toHaveLength(3);
      expect(transform.rotation).toHaveLength(3);
      expect(transform.footprint).toHaveLength(2);

      const [x, y, z] = transform.position;
      const [w, d] = transform.footprint;

      expect(y).toBeGreaterThanOrEqual(0);
      expect(Math.abs(x)).toBeLessThanOrEqual(ROOM_BOUNDS.halfSize);
      expect(Math.abs(z)).toBeLessThanOrEqual(ROOM_BOUNDS.halfSize);
      expect(w).toBeGreaterThan(0);
      expect(d).toBeGreaterThan(0);

      // Rug (center_floor) sits flat on the floor beneath other items' vertical space if needed,
      // but we still verify all non-rug items do not collide with each other.
      if (slotKey !== 'center_floor') {
        footprints.push({
          key: slotKey,
          x,
          z,
          halfW: w / 2,
          halfD: d / 2,
        });
      }
    }

    // Left wall slots share the -X wall and face +X
    expect(SLOT_TRANSFORMS.wall_left_1.position[0]).toBeLessThan(0);
    expect(SLOT_TRANSFORMS.wall_left_2.position[0]).toBeLessThan(0);
    expect(SLOT_TRANSFORMS.wall_left_1.rotation[1]).toBeCloseTo(Math.PI / 2, 4);
    expect(SLOT_TRANSFORMS.wall_left_2.rotation[1]).toBeCloseTo(Math.PI / 2, 4);

    // Right wall slots share the -Z wall and face +Z
    expect(SLOT_TRANSFORMS.wall_right_1.position[2]).toBeLessThan(0);
    expect(SLOT_TRANSFORMS.wall_right_2.position[2]).toBeLessThan(0);
    expect(SLOT_TRANSFORMS.wall_right_1.rotation[1]).toBeCloseTo(0, 4);
    expect(SLOT_TRANSFORMS.wall_right_2.rotation[1]).toBeCloseTo(0, 4);

    for (let i = 0; i < footprints.length; i++) {
      for (let j = i + 1; j < footprints.length; j++) {
        const a = footprints[i];
        const b = footprints[j];
        expect(
          boxesOverlapXZ(a, b),
          `Slots ${a.key} and ${b.key} should not collide`,
        ).toBe(false);
      }
    }
  });

  it('provides overview and per-slot camera presets all external to the room', () => {
    expect(CAMERA_PRESETS.overview).toBeDefined();
    for (const slotKey of ['wall_left_1', 'wall_left_2', 'wall_right_1', 'wall_right_2', 'seating']) {
      const preset = getCameraPreset(slotKey);
      expect(preset).toBeDefined();
      const [px, py, pz] = preset.position;
      expect(py).toBeGreaterThanOrEqual(ROOM_BOUNDS.minCameraY);
      expect(px > ROOM_BOUNDS.minExternalCoord || pz > ROOM_BOUNDS.minExternalCoord).toBe(true);
    }
  });

  it('clampCameraZoom keeps camera strictly external to the room and above the floor', () => {
    // Attempt to place camera inside the room (first-person / interior)
    const insideAttempt = clampCameraZoom([0, 1.2, 0], [0, 1.2, -3]);
    expect(insideAttempt.position[1]).toBeGreaterThanOrEqual(ROOM_BOUNDS.minCameraY);
    expect(
      insideAttempt.position[0] >= ROOM_BOUNDS.minExternalCoord ||
        insideAttempt.position[2] >= ROOM_BOUNDS.minExternalCoord,
    ).toBe(true);
    const dx = insideAttempt.position[0] - insideAttempt.target[0];
    const dy = insideAttempt.position[1] - insideAttempt.target[1];
    const dz = insideAttempt.position[2] - insideAttempt.target[2];
    const dist = Math.hypot(dx, dy, dz);
    expect(dist).toBeGreaterThanOrEqual(ROOM_BOUNDS.minDistance - 0.001);

    // Attempt to place camera behind the back walls or under the floor
    const behindWalls = clampCameraZoom([-8, -3, -8], [0, 1, 0]);
    expect(behindWalls.position[0]).toBeGreaterThanOrEqual(ROOM_BOUNDS.minExternalCoord);
    expect(behindWalls.position[2]).toBeGreaterThanOrEqual(ROOM_BOUNDS.minExternalCoord);
    expect(behindWalls.position[1]).toBeGreaterThanOrEqual(ROOM_BOUNDS.minCameraY);

    // Attempt to zoom too far out
    const tooFar = clampCameraZoom([40, 35, 40], [0, 1, 0]);
    const farDist = Math.hypot(
      tooFar.position[0] - tooFar.target[0],
      tooFar.position[1] - tooFar.target[1],
      tooFar.position[2] - tooFar.target[2],
    );
    expect(farDist).toBeLessThanOrEqual(ROOM_BOUNDS.maxDistance + 0.001);
  });

  it('enforces minDistance without lateral x/z snap on seating and wall_left_1 zoom clamping', () => {
    // 1. Seating (+X/+Z target): close position on the interior side must still satisfy minDistance and external bounds
    const seating = getCameraPreset('seating');
    const seatingInterior = clampCameraZoom([1.5, 1.9, 1.5], seating.target);
    expect(seatingInterior.position[0]).toBeGreaterThanOrEqual(ROOM_BOUNDS.minExternalCoord);
    expect(seatingInterior.position[1]).toBeGreaterThanOrEqual(ROOM_BOUNDS.minCameraY);
    expect(seatingInterior.position[2]).toBeGreaterThanOrEqual(ROOM_BOUNDS.minExternalCoord);
    const seatingDist = Math.hypot(
      seatingInterior.position[0] - seatingInterior.target[0],
      seatingInterior.position[1] - seatingInterior.target[1],
      seatingInterior.position[2] - seatingInterior.target[2],
    );
    expect(seatingDist).toBeGreaterThanOrEqual(ROOM_BOUNDS.minDistance - 0.001);

    // Seating zoom-in along preset ray stops at minDistance with exact ray direction preserved
    const sx = seating.position[0] - seating.target[0];
    const sy = seating.position[1] - seating.target[1];
    const sz = seating.position[2] - seating.target[2];
    const sDist = Math.hypot(sx, sy, sz);
    const seatingZoomIn = clampCameraZoom(
      [
        seating.target[0] + (sx / sDist) * 1.5,
        seating.target[1] + (sy / sDist) * 1.5,
        seating.target[2] + (sz / sDist) * 1.5,
      ],
      seating.target,
    );
    const szDist = Math.hypot(
      seatingZoomIn.position[0] - seatingZoomIn.target[0],
      seatingZoomIn.position[1] - seatingZoomIn.target[1],
      seatingZoomIn.position[2] - seatingZoomIn.target[2],
    );
    expect(szDist).toBeCloseTo(ROOM_BOUNDS.minDistance, 3);
    expect((seatingZoomIn.position[0] - seatingZoomIn.target[0]) / szDist).toBeCloseTo(sx / sDist, 4);
    expect((seatingZoomIn.position[2] - seatingZoomIn.target[2]) / szDist).toBeCloseTo(sz / sDist, 4);

    // 2. wall_left_1 (-X wall target): zooming in along preset ray clamps smoothly along the ray without lateral x/z snap
    const wallLeft = getCameraPreset('wall_left_1');
    const wx = wallLeft.position[0] - wallLeft.target[0];
    const wy = wallLeft.position[1] - wallLeft.target[1];
    const wz = wallLeft.position[2] - wallLeft.target[2];
    const wDist = Math.hypot(wx, wy, wz);
    const wallZoomIn = clampCameraZoom(
      [
        wallLeft.target[0] + (wx / wDist) * 4.2,
        wallLeft.target[1] + (wy / wDist) * 4.2,
        wallLeft.target[2] + (wz / wDist) * 4.2,
      ],
      wallLeft.target,
    );
    expect(wallZoomIn.position[0]).toBeGreaterThanOrEqual(ROOM_BOUNDS.minExternalCoord - 0.0001);
    expect(wallZoomIn.position[1]).toBeGreaterThanOrEqual(ROOM_BOUNDS.minCameraY - 0.0001);
    expect(wallZoomIn.position[2]).toBeGreaterThanOrEqual(ROOM_BOUNDS.minExternalCoord - 0.0001);
    const wzDist = Math.hypot(
      wallZoomIn.position[0] - wallZoomIn.target[0],
      wallZoomIn.position[1] - wallZoomIn.target[1],
      wallZoomIn.position[2] - wallZoomIn.target[2],
    );
    expect(wzDist).toBeGreaterThanOrEqual(getMinCameraDistanceForTarget(wallLeft.target) - 0.001);
    // Direction vector preserved (no lateral x/z snap)
    expect((wallZoomIn.position[0] - wallZoomIn.target[0]) / wzDist).toBeCloseTo(wx / wDist, 4);
    expect((wallZoomIn.position[1] - wallZoomIn.target[1]) / wzDist).toBeCloseTo(wy / wDist, 4);
    expect((wallZoomIn.position[2] - wallZoomIn.target[2]) / wzDist).toBeCloseTo(wz / wDist, 4);
  });
});
