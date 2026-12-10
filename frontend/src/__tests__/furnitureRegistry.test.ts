import { describe, expect, it } from 'vitest';
import { BOOKCASE_SHELF_Y } from '../scene/FurnitureModels';
import { FURNITURE_REGISTRY } from '../scene/furniture/registry';

describe('FURNITURE_REGISTRY', () => {
  it('registers all 7 base furniture item types', () => {
    const baseTypes = [
      'bookcase',
      'desk',
      'wall_art',
      'floor_lamp',
      'plant',
      'rug',
      'armchair',
    ];

    for (const type of baseTypes) {
      expect(FURNITURE_REGISTRY[type]).toBeDefined();
    }
  });

  it('returns undefined silently for unknown item types', () => {
    expect(FURNITURE_REGISTRY['non_existent_item']).toBeUndefined();
  });

  it('preserves BOOKCASE_SHELF_Y constants for 3D book placement', () => {
    expect(BOOKCASE_SHELF_Y).toEqual([0.36, 0.94, 1.52, 2.1]);
  });
});
