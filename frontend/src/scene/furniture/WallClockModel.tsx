import { METAL_FINISHES } from '../materials';
import type { FurnitureItemProps } from './types';

export function WallClockModel({ item, onFocusSlot }: FurnitureItemProps) {
  const metal = METAL_FINISHES[item.finish_variant] ?? METAL_FINISHES.brass;
  const isClassic = item.style_variant === 'classic_brass';

  return (
    <group
      name={`wall-clock-${item.slot_key}`}
      position={[0, 1.85, -0.275]}
      onClick={(e) => {
        e.stopPropagation();
        onFocusSlot?.(item.slot_key);
      }}
    >
      {/* Outer bezel */}
      <mesh rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.38, 0.38, 0.06, 32]} />
        <meshStandardMaterial
          color={metal.color}
          metalness={metal.metalness}
          roughness={metal.roughness}
        />
      </mesh>

      {/* Clock dial */}
      <mesh position={[0, 0, 0.026]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.33, 0.33, 0.015, 32]} />
        <meshStandardMaterial
          color={isClassic ? '#f5eedc' : '#f4f4f2'}
          roughness={0.85}
        />
      </mesh>

      {/* Hour hand */}
      <mesh position={[0.05, 0.05, 0.04]} rotation={[0, 0, -0.7]}>
        <boxGeometry args={[0.018, 0.16, 0.008]} />
        <meshStandardMaterial color="#1e1e1e" roughness={0.4} />
      </mesh>

      {/* Minute hand */}
      <mesh position={[-0.07, 0.06, 0.044]} rotation={[0, 0, 0.85]}>
        <boxGeometry args={[0.012, 0.24, 0.008]} />
        <meshStandardMaterial color="#1e1e1e" roughness={0.4} />
      </mesh>

      {/* Center cap */}
      <mesh position={[0, 0, 0.048]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.022, 0.022, 0.012, 16]} />
        <meshStandardMaterial
          color={metal.color}
          metalness={metal.metalness}
          roughness={metal.roughness}
        />
      </mesh>
    </group>
  );
}
