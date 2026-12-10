import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { PlanLimitModal } from '../components/PlanLimitModal';
import { FurnitureModels } from '../scene/FurnitureModels';
import { GlobeStandModel } from '../scene/furniture/GlobeStandModel';
import { TrophyPedestalModel } from '../scene/furniture/TrophyPedestalModel';
import { WallClockModel } from '../scene/furniture/WallClockModel';
import { LIGHTING_CONFIGS } from '../scene/themes';
import { WOOD_FINISHES } from '../scene/materials';
import { useLibraryStore } from '../store/useLibraryStore';
import type { RoomItemDTO } from '../types/api';

describe('Bloco 4 components and edge cases', () => {
  beforeEach(() => {
    useLibraryStore.setState({ planLimitModal: null });
  });

  it('TrophyPedestalModel renders safely when userElo is null (demo / shared_readonly) or set', () => {
    const item: RoomItemDTO = {
      id: 'item-1',
      slot_key: 'corner_right',
      item_type: 'trophy_pedestal',
      style_variant: 'elo_pedestal',
      finish_variant: 'obsidian',
    };

    const { container: nullElo } = render(
      <TrophyPedestalModel
        item={item}
        lighting={LIGHTING_CONFIGS.warm}
        userElo={null}
      />,
    );
    expect(nullElo.querySelector('[name="trophy-pedestal-corner_right"]')).not.toBeNull();

    const { container: goldElo } = render(
      <TrophyPedestalModel
        item={item}
        lighting={LIGHTING_CONFIGS.warm}
        userElo="gold"
      />,
    );
    expect(goldElo.querySelector('[name="trophy-pedestal-corner_right"]')).not.toBeNull();
  });

  it('FurnitureModels ignores unknown item_type and prototype keys silently', () => {
    const items: RoomItemDTO[] = [
      {
        id: 'unknown-1',
        slot_key: 'corner_right',
        item_type: 'future_hologram',
        style_variant: 'default',
        finish_variant: 'default',
      },
      {
        id: 'proto-1',
        slot_key: 'side_table',
        item_type: 'toString',
        style_variant: 'default',
        finish_variant: 'default',
      },
    ];

    const { container } = render(
      <FurnitureModels items={items} lighting={LIGHTING_CONFIGS.warm} />,
    );
    const group = container.querySelector('[name="room-furniture"]');
    expect(group).not.toBeNull();
    expect(group?.children.length).toBe(0);
  });

  it('WallClockModel and GlobeStandModel apply walnut wood finish instead of brass fallback', () => {
    const clockItem: RoomItemDTO = {
      id: 'clock-1',
      slot_key: 'wall_right_2',
      item_type: 'wall_clock',
      style_variant: 'classic_brass',
      finish_variant: 'walnut',
    };
    const globeItem: RoomItemDTO = {
      id: 'globe-1',
      slot_key: 'corner_right',
      item_type: 'globe_stand',
      style_variant: 'antique_brass',
      finish_variant: 'walnut',
    };

    const { container: clockTree } = render(
      <WallClockModel item={clockItem} lighting={LIGHTING_CONFIGS.warm} />,
    );
    const clockMaterials = Array.from(clockTree.querySelectorAll('meshStandardMaterial'));
    expect(clockMaterials.some((m) => m.getAttribute('color') === WOOD_FINISHES.walnut.base)).toBe(true);

    const { container: globeTree } = render(
      <GlobeStandModel item={globeItem} lighting={LIGHTING_CONFIGS.warm} />,
    );
    const globeMaterials = Array.from(globeTree.querySelectorAll('meshStandardMaterial'));
    expect(globeMaterials.some((m) => m.getAttribute('color') === WOOD_FINISHES.walnut.base)).toBe(true);
  });

  it('PlanLimitModal shows friendly PT-BR copy for premium_furniture and 5 themes', () => {
    useLibraryStore.setState({
      planLimitModal: {
        code: 'PLAN_LIMIT_REACHED',
        resource: 'premium_furniture',
        limit: 0,
        current_plan: 'free',
      },
    });

    render(<PlanLimitModal />);
    expect(screen.queryByText(/0 premium_furniture/i)).toBeNull();
    expect(screen.getByText(/exclusivo do plano Premium/i)).toBeInTheDocument();
    expect(screen.getByText(/5 temas de biblioteca/i)).toBeInTheDocument();
  });
});
