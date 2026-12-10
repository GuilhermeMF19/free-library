import type { FurnitureItemProps } from './types';

const ELO_TROPHY_COLORS: Record<string, { color: string; emissive: string }> = {
  iron: { color: '#71717a', emissive: '#27272a' },
  bronze: { color: '#b45309', emissive: '#451a03' },
  silver: { color: '#cbd5e1', emissive: '#334155' },
  gold: { color: '#f59e0b', emissive: '#78350f' },
  platinum: { color: '#2dd4bf', emissive: '#115e59' },
  diamond: { color: '#38bdf8', emissive: '#075985' },
  master: { color: '#c084fc', emissive: '#581c87' },
};

const PEDESTAL_FINISHES: Record<string, { color: string; roughness: number }> = {
  obsidian: { color: '#1f2024', roughness: 0.35 },
  brass: { color: '#8f7236', roughness: 0.3 },
  marble_white: { color: '#e8e4dc', roughness: 0.45 },
};

export function TrophyPedestalModel({
  item,
  onFocusSlot,
  userElo,
}: FurnitureItemProps) {
  const eloKey = userElo && userElo in ELO_TROPHY_COLORS ? userElo : 'iron';
  const trophyTone = ELO_TROPHY_COLORS[eloKey];
  const plinth =
    PEDESTAL_FINISHES[item.finish_variant] ?? PEDESTAL_FINISHES.obsidian;
  const isGallery = item.style_variant === 'gallery_plinth';

  return (
    <group
      name={`trophy-pedestal-${item.slot_key}`}
      onClick={(e) => {
        e.stopPropagation();
        onFocusSlot?.(item.slot_key);
      }}
    >
      {/* Plinth base */}
      <mesh position={[0, 0.04, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.48, 0.08, 0.48]} />
        <meshStandardMaterial color={plinth.color} roughness={plinth.roughness} />
      </mesh>

      {/* Column */}
      <mesh position={[0, 0.54, 0]} castShadow receiveShadow>
        <boxGeometry args={isGallery ? [0.34, 0.92, 0.34] : [0.3, 0.92, 0.3]} />
        <meshStandardMaterial color={plinth.color} roughness={plinth.roughness} />
      </mesh>

      {/* Top cap */}
      <mesh position={[0, 1.02, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.42, 0.05, 0.42]} />
        <meshStandardMaterial color={plinth.color} roughness={plinth.roughness} />
      </mesh>

      {/* Trophy base */}
      <mesh position={[0, 1.09, 0]} castShadow>
        <cylinderGeometry args={[0.09, 0.11, 0.08, 18]} />
        <meshStandardMaterial
          color={trophyTone.color}
          emissive={trophyTone.emissive}
          emissiveIntensity={0.45}
          metalness={0.85}
          roughness={0.22}
        />
      </mesh>

      {/* Trophy stem */}
      <mesh position={[0, 1.22, 0]} castShadow>
        <cylinderGeometry args={[0.028, 0.045, 0.18, 14]} />
        <meshStandardMaterial
          color={trophyTone.color}
          emissive={trophyTone.emissive}
          emissiveIntensity={0.45}
          metalness={0.85}
          roughness={0.22}
        />
      </mesh>

      {/* Trophy cup / crystal */}
      <mesh position={[0, 1.4, 0]} castShadow>
        <octahedronGeometry args={[0.14, 0]} />
        <meshStandardMaterial
          color={trophyTone.color}
          emissive={trophyTone.emissive}
          emissiveIntensity={0.65}
          metalness={0.82}
          roughness={0.18}
        />
      </mesh>
    </group>
  );
}
