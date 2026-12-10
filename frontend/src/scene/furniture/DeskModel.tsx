import { useMemo } from 'react';
import { WOOD_FINISHES, getWoodTextures } from '../materials';
import type { FurnitureItemProps } from './types';

export function DeskModel({ item, onFocusSlot }: FurnitureItemProps) {
  const tone = WOOD_FINISHES[item.finish_variant] ?? WOOD_FINISHES.walnut;
  const woodTex = useMemo(
    () => getWoodTextures(item.finish_variant, tone.base, tone.grain, false),
    [item.finish_variant, tone.base, tone.grain],
  );
  const isStudio = item.style_variant === 'studio_desk';

  return (
    <group
      name={`desk-${item.slot_key}`}
      onClick={(e) => {
        e.stopPropagation();
        onFocusSlot?.(item.slot_key);
      }}
    >
      {/* Desktop (shifted forward in +Z so back edge at -0.22 sits cleanly in front of -Z wall molding at -3.555) */}
      <mesh position={[0, 0.76, 0.14]} castShadow receiveShadow>
        <boxGeometry args={[1.64, 0.05, 0.72]} />
        <meshPhysicalMaterial
          map={woodTex.map}
          bumpMap={woodTex.bumpMap}
          bumpScale={0.008}
          color={woodTex.map ? '#ffffff' : tone.base}
          roughness={tone.roughness}
          metalness={tone.metalness}
          clearcoat={tone.clearcoat ?? 0.2}
        />
      </mesh>

      {/* Leather desk blotter */}
      <mesh position={[0, 0.788, 0.2]} receiveShadow>
        <boxGeometry args={[0.72, 0.008, 0.42]} />
        <meshStandardMaterial color="#2a221d" roughness={0.72} />
      </mesh>

      {/* Legs or Drawer pedestals */}
      {isStudio ? (
        [-0.72, 0.72].map((x, idx) => (
          <group key={idx} position={[x, 0.37, 0.14]}>
            <mesh position={[0, 0, -0.26]} castShadow receiveShadow>
              <boxGeometry args={[0.045, 0.74, 0.045]} />
              <meshStandardMaterial color="#222428" metalness={0.65} roughness={0.42} />
            </mesh>
            <mesh position={[0, 0, 0.26]} castShadow receiveShadow>
              <boxGeometry args={[0.045, 0.74, 0.045]} />
              <meshStandardMaterial color="#222428" metalness={0.65} roughness={0.42} />
            </mesh>
          </group>
        ))
      ) : (
        [-0.58, 0.58].map((x, idx) => (
          <group key={idx} position={[x, 0.37, 0.14]}>
            <mesh castShadow receiveShadow>
              <boxGeometry args={[0.38, 0.74, 0.64]} />
              <meshStandardMaterial
                map={woodTex.map}
                color={woodTex.map ? '#ffffff' : tone.base}
                roughness={tone.roughness}
              />
            </mesh>
            {/* Brass drawer pulls */}
            {[0.18, -0.06, -0.26].map((dy, j) => (
              <mesh key={j} position={[0, dy, 0.328]}>
                <boxGeometry args={[0.1, 0.018, 0.016]} />
                <meshStandardMaterial color="#c49d4e" metalness={0.85} roughness={0.28} />
              </mesh>
            ))}
          </group>
        ))
      )}

      {/* Small brass banker/desk lamp */}
      <group position={[-0.52, 0.785, -0.04]}>
        <mesh position={[0, 0.015, 0]} castShadow>
          <cylinderGeometry args={[0.08, 0.09, 0.03, 20]} />
          <meshStandardMaterial color="#c49d4e" metalness={0.86} roughness={0.26} />
        </mesh>
        <mesh position={[0, 0.18, 0]} castShadow>
          <cylinderGeometry args={[0.012, 0.015, 0.32, 12]} />
          <meshStandardMaterial color="#c49d4e" metalness={0.86} roughness={0.26} />
        </mesh>
        <mesh position={[0, 0.33, 0.04]} rotation={[0.25, 0, 0]} castShadow>
          <cylinderGeometry args={[0.05, 0.11, 0.09, 20, 1, true]} />
          <meshStandardMaterial color="#2c4f3b" roughness={0.35} side={2} />
        </mesh>
      </group>
    </group>
  );
}
