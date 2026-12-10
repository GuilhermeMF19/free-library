import { useMemo } from 'react';
import { getFabricBumpTexture, getRugTexture } from '../materials';
import type { FurnitureItemProps } from './types';

export function RugModel({ item }: FurnitureItemProps) {
  const rugTex = useMemo(
    () => getRugTexture(item.style_variant, item.finish_variant),
    [item.style_variant, item.finish_variant],
  );
  const bumpTex = useMemo(() => getFabricBumpTexture(), []);

  return (
    <group name={`rug-${item.slot_key}`}>
      <mesh receiveShadow>
        <boxGeometry args={[2.55, 0.016, 1.95]} />
        <meshStandardMaterial
          map={rugTex}
          bumpMap={bumpTex}
          bumpScale={0.01}
          color={rugTex ? '#ffffff' : '#662426'}
          roughness={0.94}
          metalness={0}
        />
      </mesh>
      {/* Subtle woven fringe on left & right ends */}
      {[-1.3, 1.3].map((x, idx) => (
        <mesh key={idx} position={[x, -0.002, 0]} receiveShadow>
          <boxGeometry args={[0.06, 0.008, 1.9]} />
          <meshStandardMaterial color="#d8cfc0" roughness={0.95} />
        </mesh>
      ))}
    </group>
  );
}
