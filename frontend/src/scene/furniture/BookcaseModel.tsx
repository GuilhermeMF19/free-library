import { useMemo } from 'react';
import { WOOD_FINISHES, getWoodTextures } from '../materials';
import type { FurnitureItemProps } from './types';

export const BOOKCASE_SHELF_Y = [0.36, 0.94, 1.52, 2.1] as const;

export function BookcaseModel({ item, onFocusSlot, children }: FurnitureItemProps) {
  const tone = WOOD_FINISHES[item.finish_variant] ?? WOOD_FINISHES.walnut;
  const woodTex = useMemo(
    () => getWoodTextures(item.finish_variant, tone.base, tone.grain, false),
    [item.finish_variant, tone.base, tone.grain],
  );

  const isClassic = item.style_variant === 'classic_walnut';
  const isTall = item.style_variant === 'amber_library';
  const isMinimal = item.style_variant === 'minimal_oak';
  const height = isTall ? 2.68 : 2.48;
  const width = 1.84;
  const depth = 0.44;
  const boardT = 0.04;

  return (
    <group
      name={`bookcase-${item.slot_key}`}
      onClick={(e) => {
        e.stopPropagation();
        onFocusSlot?.(item.slot_key);
      }}
    >
      {/* Plinth base */}
      <mesh position={[0, 0.07, 0]} castShadow receiveShadow>
        <boxGeometry args={[width, 0.14, depth]} />
        <meshPhysicalMaterial
          map={woodTex.map}
          bumpMap={woodTex.bumpMap}
          bumpScale={0.008}
          color={woodTex.map ? '#ffffff' : tone.base}
          roughness={tone.roughness}
          metalness={tone.metalness}
          clearcoat={tone.clearcoat ?? 0.15}
        />
      </mesh>

      {/* Back panel */}
      <mesh position={[0, height / 2 + 0.04, -depth / 2 + 0.015]} castShadow receiveShadow>
        <boxGeometry args={[width - 0.04, height - 0.08, 0.025]} />
        <meshStandardMaterial
          map={woodTex.map}
          color={tone.grain}
          roughness={Math.min(1, tone.roughness + 0.12)}
          metalness={tone.metalness}
        />
      </mesh>

      {/* Left & Right uprights */}
      {[-width / 2 + boardT / 2, width / 2 - boardT / 2].map((xPos, idx) => (
        <mesh key={idx} position={[xPos, height / 2 + 0.04, 0]} castShadow receiveShadow>
          <boxGeometry args={[boardT, height - 0.04, depth]} />
          <meshPhysicalMaterial
            map={woodTex.map}
            bumpMap={woodTex.bumpMap}
            bumpScale={0.008}
            color={woodTex.map ? '#ffffff' : tone.base}
            roughness={tone.roughness}
            metalness={tone.metalness}
            clearcoat={tone.clearcoat ?? 0.15}
          />
        </mesh>
      ))}

      {/* Minimal slatted side accents */}
      {isMinimal &&
        [-0.14, -0.04, 0.06, 0.16].map((zOff, i) => (
          <mesh key={i} position={[width / 2 + 0.006, height / 2, zOff]} castShadow>
            <boxGeometry args={[0.012, height - 0.16, 0.024]} />
            <meshStandardMaterial color={tone.grain} roughness={0.62} />
          </mesh>
        ))}

      {/* 4 horizontal shelves */}
      {BOOKCASE_SHELF_Y.map((shelfY, idx) => (
        <mesh key={idx} position={[0, shelfY, 0.01]} castShadow receiveShadow>
          <boxGeometry args={[width - boardT * 2, 0.032, depth - 0.03]} />
          <meshPhysicalMaterial
            map={woodTex.map}
            bumpMap={woodTex.bumpMap}
            bumpScale={0.006}
            color={woodTex.map ? '#ffffff' : tone.base}
            roughness={tone.roughness}
            metalness={tone.metalness}
            clearcoat={tone.clearcoat ?? 0.15}
          />
        </mesh>
      ))}

      {/* Top cap */}
      <mesh position={[0, height + 0.02, 0]} castShadow receiveShadow>
        <boxGeometry args={[width + (isClassic || isTall ? 0.08 : 0), 0.045, depth + (isClassic || isTall ? 0.05 : 0)]} />
        <meshPhysicalMaterial
          map={woodTex.map}
          bumpMap={woodTex.bumpMap}
          bumpScale={0.008}
          color={woodTex.map ? '#ffffff' : tone.base}
          roughness={tone.roughness}
          metalness={tone.metalness}
          clearcoat={tone.clearcoat ?? 0.18}
        />
      </mesh>

      {/* Crown cornice for classic & tall library styles */}
      {(isClassic || isTall) && (
        <mesh position={[0, height + 0.07, 0.015]} castShadow>
          <boxGeometry args={[width + 0.13, 0.055, depth + 0.08]} />
          <meshStandardMaterial color={tone.grain} roughness={0.46} metalness={0.06} />
        </mesh>
      )}

      {/* Optional brass library plaque on top rail */}
      {isTall && (
        <mesh position={[0, height + 0.02, depth / 2 + 0.028]}>
          <boxGeometry args={[0.24, 0.028, 0.01]} />
          <meshStandardMaterial color="#c49d4e" metalness={0.86} roughness={0.28} />
        </mesh>
      )}

      {children}
    </group>
  );
}
