import { useMemo } from 'react';
import { WOOD_FINISHES, getWoodTextures } from '../materials';
import type { FurnitureItemProps } from './types';

export function CoffeeTableModel({ item, onFocusSlot }: FurnitureItemProps) {
  const tone = WOOD_FINISHES[item.finish_variant] ?? WOOD_FINISHES.walnut;
  const woodTex = useMemo(
    () => getWoodTextures(item.finish_variant, tone.base, tone.grain, false),
    [item.finish_variant, tone.base, tone.grain],
  );
  const isRound = item.style_variant === 'round_side';

  return (
    <group
      name={`coffee-table-${item.slot_key}`}
      onClick={(e) => {
        e.stopPropagation();
        onFocusSlot?.(item.slot_key);
      }}
    >
      {/* Tabletop */}
      {isRound ? (
        <mesh position={[0, 0.52, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.31, 0.31, 0.036, 28]} />
          <meshPhysicalMaterial
            map={woodTex.map}
            bumpMap={woodTex.bumpMap}
            bumpScale={0.006}
            color={woodTex.map ? '#ffffff' : tone.base}
            roughness={tone.roughness}
            metalness={tone.metalness}
            clearcoat={tone.clearcoat ?? 0.2}
          />
        </mesh>
      ) : (
        <mesh position={[0, 0.52, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.58, 0.036, 0.58]} />
          <meshPhysicalMaterial
            map={woodTex.map}
            bumpMap={woodTex.bumpMap}
            bumpScale={0.006}
            color={woodTex.map ? '#ffffff' : tone.base}
            roughness={tone.roughness}
            metalness={tone.metalness}
            clearcoat={tone.clearcoat ?? 0.2}
          />
        </mesh>
      )}

      {/* Lower shelf */}
      {isRound ? (
        <mesh position={[0, 0.16, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.24, 0.24, 0.024, 24]} />
          <meshStandardMaterial
            map={woodTex.map}
            color={woodTex.map ? '#ffffff' : tone.grain}
            roughness={tone.roughness}
          />
        </mesh>
      ) : (
        <mesh position={[0, 0.16, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.46, 0.024, 0.46]} />
          <meshStandardMaterial
            map={woodTex.map}
            color={woodTex.map ? '#ffffff' : tone.grain}
            roughness={tone.roughness}
          />
        </mesh>
      )}

      {/* Legs */}
      {(isRound
        ? [
            [0.18, 0.26, 0.18],
            [-0.18, 0.26, 0.18],
            [0.18, 0.26, -0.18],
            [-0.18, 0.26, -0.18],
          ]
        : [
            [0.23, 0.26, 0.23],
            [-0.23, 0.26, 0.23],
            [0.23, 0.26, -0.23],
            [-0.23, 0.26, -0.23],
          ]
      ).map((pos, idx) => (
        <mesh key={idx} position={pos as [number, number, number]} castShadow>
          <cylinderGeometry args={[0.02, 0.014, 0.5, 10]} />
          <meshStandardMaterial color={tone.grain} roughness={0.55} />
        </mesh>
      ))}

      {/* Stacked books on tabletop */}
      <mesh position={[-0.08, 0.558, 0.04]} rotation={[0, 0.18, 0]} castShadow>
        <boxGeometry args={[0.22, 0.036, 0.16]} />
        <meshStandardMaterial color="#6b2d26" roughness={0.75} />
      </mesh>
      <mesh position={[-0.07, 0.592, 0.03]} rotation={[0, -0.12, 0]} castShadow>
        <boxGeometry args={[0.19, 0.03, 0.14]} />
        <meshStandardMaterial color="#2b4c5e" roughness={0.72} />
      </mesh>

      {/* Ceramic mug */}
      <mesh position={[0.12, 0.58, -0.05]} castShadow>
        <cylinderGeometry args={[0.038, 0.034, 0.085, 16]} />
        <meshStandardMaterial color="#ede6d8" roughness={0.35} />
      </mesh>
    </group>
  );
}
