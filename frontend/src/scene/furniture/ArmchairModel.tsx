import { useMemo } from 'react';
import { UPHOLSTERY_FINISHES, getFabricBumpTexture } from '../materials';
import type { FurnitureItemProps } from './types';

export function ArmchairModel({ item, onFocusSlot }: FurnitureItemProps) {
  const upholstery =
    UPHOLSTERY_FINISHES[item.finish_variant] ?? UPHOLSTERY_FINISHES.cognac_leather;
  const bumpTex = useMemo(() => getFabricBumpTexture(), []);
  const isChesterfield = item.style_variant === 'chesterfield';

  return (
    <group
      name={`armchair-${item.slot_key}`}
      onClick={(e) => {
        e.stopPropagation();
        onFocusSlot?.(item.slot_key);
      }}
    >
      {/* Turned walnut legs */}
      {[
        [-0.36, 0.09, -0.34],
        [0.36, 0.09, -0.34],
        [-0.36, 0.09, 0.34],
        [0.36, 0.09, 0.34],
      ].map((pos, idx) => (
        <mesh key={idx} position={pos as [number, number, number]} castShadow>
          <cylinderGeometry args={[0.032, 0.02, 0.18, 12]} />
          <meshStandardMaterial color="#3b2518" roughness={0.5} />
        </mesh>
      ))}

      {/* Base frame */}
      <mesh position={[0, 0.24, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.88, 0.16, 0.84]} />
        <meshPhysicalMaterial
          color={upholstery.color}
          bumpMap={bumpTex}
          bumpScale={upholstery.bumpScale}
          roughness={upholstery.roughness}
          sheen={upholstery.sheen}
          sheenRoughness={upholstery.sheenRoughness}
        />
      </mesh>

      {/* Seat cushion */}
      <mesh position={[0, 0.38, 0.04]} castShadow receiveShadow>
        <boxGeometry args={[0.66, 0.14, 0.68]} />
        <meshPhysicalMaterial
          color={upholstery.color}
          bumpMap={bumpTex}
          bumpScale={upholstery.bumpScale}
          roughness={upholstery.roughness}
          sheen={upholstery.sheen}
          sheenRoughness={upholstery.sheenRoughness}
        />
      </mesh>

      {/* Backrest */}
      <mesh
        position={[0, isChesterfield ? 0.62 : 0.68, -0.32]}
        rotation={isChesterfield ? [0, 0, 0] : [-0.14, 0, 0]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[0.88, isChesterfield ? 0.62 : 0.72, 0.2]} />
        <meshPhysicalMaterial
          color={upholstery.color}
          bumpMap={bumpTex}
          bumpScale={upholstery.bumpScale}
          roughness={upholstery.roughness}
          sheen={upholstery.sheen}
          sheenRoughness={upholstery.sheenRoughness}
        />
      </mesh>

      {/* Armrests */}
      {[-0.38, 0.38].map((x, idx) => (
        <mesh
          key={idx}
          position={[x, isChesterfield ? 0.5 : 0.46, 0]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[0.14, isChesterfield ? 0.38 : 0.28, 0.8]} />
          <meshPhysicalMaterial
            color={upholstery.color}
            bumpMap={bumpTex}
            bumpScale={upholstery.bumpScale}
            roughness={upholstery.roughness}
            sheen={upholstery.sheen}
            sheenRoughness={upholstery.sheenRoughness}
          />
        </mesh>
      ))}
    </group>
  );
}
