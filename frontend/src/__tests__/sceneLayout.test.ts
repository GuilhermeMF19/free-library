import { describe, expect, it } from 'vitest';
import {
  CAMERA_PRESETS,
  ROOM_BOUNDS,
  SLOT_TRANSFORMS,
  clampCameraZoom,
  getCameraPreset,
  type RoomSlotKey,
} from '../scene/slotLayout';
import { getThemeConfig } from '../scene/themes';

const EXPECTED_SLOTS: RoomSlotKey[] = [
  'wall_left_1',
  'wall_left_2',
  'wall_right_1',
  'wall_right_2',
  'corner_left',
  'corner_right',
  'center_floor',
  'seating',
  'side_table',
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
    for (const slotKey of [
      'wall_left_1',
      'wall_left_2',
      'wall_right_1',
      'wall_right_2',
      'corner_left',
      'corner_right',
      'seating',
      'side_table',
    ]) {
      const preset = getCameraPreset(slotKey);
      expect(preset).toBeDefined();
      expect(CAMERA_PRESETS[slotKey]).toBeDefined();
      const [px, py, pz] = preset.position;
      expect(py).toBeGreaterThanOrEqual(ROOM_BOUNDS.minCameraY);
      expect(px > ROOM_BOUNDS.minExternalCoord || pz > ROOM_BOUNDS.minExternalCoord).toBe(true);
      const clamped = clampCameraZoom(preset.position, preset.target);
      expect(
        clamped.position[0] >= ROOM_BOUNDS.minExternalCoord ||
          clamped.position[2] >= ROOM_BOUNDS.minExternalCoord,
      ).toBe(true);
    }
  });

  it('returns distinct palettes for new premium themes jardim_botanico and atelier_minimalista', () => {
    const fallback = getThemeConfig('nogueira_classica');
    const jardim = getThemeConfig('jardim_botanico');
    const atelier = getThemeConfig('atelier_minimalista');

    expect(jardim.key).toBe('jardim_botanico');
    expect(atelier.key).toBe('atelier_minimalista');
    expect(jardim.wallColor).not.toBe(fallback.wallColor);
    expect(atelier.wallColor).not.toBe(fallback.wallColor);
    expect(jardim.wallColor).not.toBe(atelier.wallColor);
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
    expect(
      behindWalls.position[0] >= ROOM_BOUNDS.minExternalCoord ||
        behindWalls.position[2] >= ROOM_BOUNDS.minExternalCoord,
    ).toBe(true);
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

  it('allows straight-on frontal bookcase views while keeping camera external to the room', () => {
    for (const slotKey of ['wall_left_1', 'wall_left_2', 'wall_right_1', 'wall_right_2']) {
      const preset = getCameraPreset(slotKey);
      const clamped = clampCameraZoom(preset.position, preset.target);
      expect(
        clamped.position[0] >= ROOM_BOUNDS.minExternalCoord ||
          clamped.position[2] >= ROOM_BOUNDS.minExternalCoord,
      ).toBe(true);
      if (slotKey.startsWith('wall_left')) {
        // Straight-on perpendicular: camera Z matches target Z
        expect(clamped.position[2]).toBeCloseTo(preset.target[2], 3);
      } else {
        // Straight-on perpendicular: camera X matches target X
        expect(clamped.position[0]).toBeCloseTo(preset.target[0], 3);
      }
    }

    const seating = getCameraPreset('seating');
    const seatingInterior = clampCameraZoom([1.5, 1.9, 1.5], seating.target);
    expect(
      seatingInterior.position[0] >= ROOM_BOUNDS.minExternalCoord ||
        seatingInterior.position[2] >= ROOM_BOUNDS.minExternalCoord,
    ).toBe(true);
    expect(seatingInterior.position[1]).toBeGreaterThanOrEqual(ROOM_BOUNDS.minCameraY);
  });
});
