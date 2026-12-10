import { METAL_FINISHES } from '../materials';
import type { FurnitureItemProps } from './types';

export function GlobeStandModel({ item, onFocusSlot }: FurnitureItemProps) {
  const metal = METAL_FINISHES[item.finish_variant] ?? METAL_FINISHES.brass;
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
        <meshStandardMaterial color="#3b2619" roughness={0.52} />
      </mesh>

      {/* Turned central column */}
      <mesh position={[0, 0.44, 0]} castShadow>
        <cylinderGeometry args={[0.032, 0.048, 0.78, 16]} />
        <meshStandardMaterial color="#4a3020" roughness={0.48} />
      </mesh>

      {/* Brass collar */}
      <mesh position={[0, 0.84, 0]} castShadow>
        <cylinderGeometry args={[0.055, 0.042, 0.05, 18]} />
        <meshStandardMaterial
          color={metal.color}
          metalness={metal.metalness}
          roughness={metal.roughness}
        />
      </mesh>

      {/* Meridian ring */}
      <mesh position={[0, 1.12, 0]} rotation={[0.35, 0.2, 0]} castShadow>
        <torusGeometry args={[0.27, 0.014, 12, 36]} />
        <meshStandardMaterial
          color={metal.color}
          metalness={metal.metalness}
          roughness={metal.roughness}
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
          color={metal.color}
          metalness={metal.metalness}
          roughness={metal.roughness}
        />
      </mesh>
    </group>
  );
}
