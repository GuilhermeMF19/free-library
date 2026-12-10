import { METAL_FINISHES, WOOD_FINISHES } from '../materials';
import type { FurnitureItemProps } from './types';

export function GlobeStandModel({ item, onFocusSlot }: FurnitureItemProps) {
  const isWalnut = item.finish_variant === 'walnut';
  const isBlack = item.finish_variant === 'matte_black';
  const ringFinish = isWalnut
    ? {
        color: WOOD_FINISHES.walnut.base,
        metalness: 0.08,
        roughness: WOOD_FINISHES.walnut.roughness,
      }
    : (METAL_FINISHES[item.finish_variant] ?? METAL_FINISHES.brass);
  const standBaseColor = isWalnut
    ? WOOD_FINISHES.walnut.base
    : isBlack
      ? '#1f2124'
      : '#3b2619';
  const standColumnColor = isWalnut
    ? WOOD_FINISHES.walnut.grain
    : isBlack
      ? '#2b2d31'
      : '#4a3020';
  const isAntique = item.style_variant === 'antique_brass';

  return (
    <group
      name={`globe-stand-${item.slot_key}`}
      onClick={(e) => {
        e.stopPropagation();
        onFocusSlot?.(item.slot_key);
      }}
    >
      {/* Pedestal base */}
      <mesh position={[0, 0.03, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.22, 0.25, 0.06, 24]} />
        <meshStandardMaterial color={standBaseColor} roughness={0.52} />
      </mesh>

      {/* Turned central column */}
      <mesh position={[0, 0.44, 0]} castShadow>
        <cylinderGeometry args={[0.032, 0.048, 0.78, 16]} />
        <meshStandardMaterial color={standColumnColor} roughness={0.48} />
      </mesh>

      {/* Collar */}
      <mesh position={[0, 0.84, 0]} castShadow>
        <cylinderGeometry args={[0.055, 0.042, 0.05, 18]} />
        <meshStandardMaterial
          color={ringFinish.color}
          metalness={ringFinish.metalness}
          roughness={ringFinish.roughness}
        />
      </mesh>

      {/* Meridian ring */}
      <mesh position={[0, 1.12, 0]} rotation={[0.35, 0.2, 0]} castShadow>
        <torusGeometry args={[0.27, 0.014, 12, 36]} />
        <meshStandardMaterial
          color={ringFinish.color}
          metalness={ringFinish.metalness}
          roughness={ringFinish.roughness}
        />
      </mesh>

      {/* Globe sphere */}
      <mesh position={[0, 1.12, 0]} rotation={[0.35, 0.4, 0]} castShadow>
        <sphereGeometry args={[0.23, 28, 22]} />
        <meshStandardMaterial
          color={isAntique ? '#d9c69e' : '#3a5d75'}
          roughness={isAntique ? 0.58 : 0.44}
          metalness={0.08}
        />
      </mesh>

      {/* Equator band */}
      <mesh position={[0, 1.12, 0]} rotation={[Math.PI / 2 + 0.35, 0, 0]}>
        <torusGeometry args={[0.233, 0.005, 8, 36]} />
        <meshStandardMaterial
          color={ringFinish.color}
          metalness={ringFinish.metalness}
          roughness={ringFinish.roughness}
        />
      </mesh>
    </group>
  );
}
