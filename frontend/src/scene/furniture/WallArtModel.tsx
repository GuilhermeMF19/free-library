import type { FurnitureItemProps } from './types';

export function WallArtModel({ item }: FurnitureItemProps) {
  const isBrass = item.finish_variant === 'brass';
  const isBlack = item.finish_variant === 'matte_black';
  const frameColor = isBrass ? '#c49d4e' : isBlack ? '#1f2124' : '#4f3321';
  const isBotanical = item.style_variant === 'botanical_frame';

  return (
    <group name={`wall-art-${item.slot_key}`} position={[0, 1.68, -0.275]}>
      {/* Outer Frame */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[1.18, 1.44, 0.05]} />
        <meshStandardMaterial
          color={frameColor}
          metalness={isBrass ? 0.85 : isBlack ? 0.35 : 0.05}
          roughness={isBrass ? 0.28 : 0.55}
        />
      </mesh>

      {/* Cream Mat Board */}
      <mesh position={[0, 0, 0.022]}>
        <boxGeometry args={[1.04, 1.3, 0.012]} />
        <meshStandardMaterial color="#efe9dd" roughness={0.92} />
      </mesh>

      {/* Artwork Inner Canvas */}
      <mesh position={[0, 0, 0.03]}>
        <boxGeometry args={[0.78, 1.02, 0.008]} />
        <meshStandardMaterial
          color={isBotanical ? '#dfe5da' : '#e6dfd1'}
          roughness={0.88}
        />
      </mesh>

      {/* Minimal geometric botanical or architectural motif */}
      {isBotanical ? (
        <group position={[0, 0, 0.036]}>
          <mesh position={[0, -0.06, 0]}>
            <boxGeometry args={[0.018, 0.58, 0.004]} />
            <meshStandardMaterial color="#3c543a" roughness={0.8} />
          </mesh>
          {[-0.14, 0.04, 0.2].map((ly, i) => (
            <mesh
              key={i}
              position={[i % 2 === 0 ? -0.1 : 0.1, ly, 0]}
              rotation={[0, 0, i % 2 === 0 ? 0.45 : -0.45]}
            >
              <boxGeometry args={[0.18, 0.09, 0.004]} />
              <meshStandardMaterial color="#4a6646" roughness={0.8} />
            </mesh>
          ))}
        </group>
      ) : (
        <group position={[0, 0, 0.036]}>
          <mesh position={[0, 0.12, 0]}>
            <torusGeometry args={[0.22, 0.008, 8, 32]} />
            <meshStandardMaterial color="#3d3832" roughness={0.7} />
          </mesh>
          <mesh position={[0, -0.18, 0]}>
            <boxGeometry args={[0.42, 0.22, 0.004]} />
            <meshStandardMaterial color="#b9afa0" roughness={0.85} />
          </mesh>
        </group>
      )}
    </group>
  );
}
