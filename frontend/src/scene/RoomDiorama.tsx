import { useMemo } from 'react';
import { getPlasterTextures, getWoodTextures } from './materials';
import { ROOM_BOUNDS } from './slotLayout';
import type { ThemeConfig } from './themes';

interface RoomDioramaProps {
  theme: ThemeConfig;
}

export function RoomDiorama({ theme }: RoomDioramaProps) {
  const { halfSize, size, wallHeight, wallThickness, floorThickness } = ROOM_BOUNDS;

  const floorTex = useMemo(
    () => getWoodTextures(`floor:${theme.key}`, theme.floorColor, theme.floorGrainColor, true),
    [theme.key, theme.floorColor, theme.floorGrainColor],
  );

  const wallTex = useMemo(
    () => getPlasterTextures(theme.key, theme.wallColor),
    [theme.key, theme.wallColor],
  );

  const totalWallSpan = size + wallThickness;
  const wallCenterOffset = -halfSize - wallThickness / 2;
  const cornerOffset = -halfSize - wallThickness / 2;
  const wainscotHeight = 0.72;

  return (
    <group name="room-diorama">
      {/* Floor slab: top sits at y = 0 */}
      <mesh
        position={[0, -floorThickness / 2, 0]}
        receiveShadow
        castShadow
      >
        <boxGeometry args={[size, floorThickness, size]} />
        <meshStandardMaterial
          map={floorTex.map}
          bumpMap={floorTex.bumpMap}
          bumpScale={0.015}
          color={floorTex.map ? '#ffffff' : theme.floorColor}
          roughness={theme.floorRoughness}
          metalness={0.04}
        />
      </mesh>

      {/* Architectural cutaway plinth underneath floor */}
      <mesh position={[0, -floorThickness - 0.03, 0]} receiveShadow>
        <boxGeometry args={[size + 0.06, 0.06, size + 0.06]} />
        <meshStandardMaterial
          color={theme.cutawayEdgeColor}
          roughness={0.85}
          metalness={0.12}
        />
      </mesh>

      {/* Left Back Wall (-X, running along Z) */}
      <group position={[wallCenterOffset, wallHeight / 2, 0]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[wallThickness, wallHeight, size]} />
          <meshStandardMaterial
            map={wallTex.map}
            bumpMap={wallTex.bumpMap}
            bumpScale={0.008}
            color={wallTex.map ? '#ffffff' : theme.wallColor}
            roughness={theme.wallRoughness}
            metalness={0.02}
          />
        </mesh>

        {/* Wainscot lower paneling on inner (+X) face */}
        <mesh
          position={[wallThickness / 2 + 0.012, -wallHeight / 2 + wainscotHeight / 2, 0]}
          receiveShadow
        >
          <boxGeometry args={[0.024, wainscotHeight, size]} />
          <meshStandardMaterial
            color={theme.wainscotColor}
            roughness={0.62}
            metalness={0.05}
          />
        </mesh>

        {/* Chair rail molding */}
        <mesh
          position={[wallThickness / 2 + 0.024, -wallHeight / 2 + wainscotHeight, 0]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[0.042, 0.045, size]} />
          <meshStandardMaterial
            color={theme.trimColor}
            roughness={0.48}
            metalness={0.08}
          />
        </mesh>

        {/* Baseboard */}
        <mesh
          position={[wallThickness / 2 + 0.022, -wallHeight / 2 + 0.065, 0]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[0.04, 0.13, size]} />
          <meshStandardMaterial
            color={theme.trimColor}
            roughness={0.5}
            metalness={0.06}
          />
        </mesh>

        {/* Crown molding */}
        <mesh
          position={[wallThickness / 2 + 0.025, wallHeight / 2 - 0.055, 0]}
          castShadow
        >
          <boxGeometry args={[0.055, 0.11, size]} />
          <meshStandardMaterial
            color={theme.trimColor}
            roughness={0.5}
            metalness={0.06}
          />
        </mesh>
      </group>

      {/* Right Back Wall (-Z, running along X) */}
      <group position={[0, wallHeight / 2, wallCenterOffset]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[size, wallHeight, wallThickness]} />
          <meshStandardMaterial
            map={wallTex.map}
            bumpMap={wallTex.bumpMap}
            bumpScale={0.008}
            color={wallTex.map ? '#ffffff' : theme.wallColor}
            roughness={theme.wallRoughness}
            metalness={0.02}
          />
        </mesh>

        {/* Wainscot lower paneling on inner (+Z) face */}
        <mesh
          position={[0, -wallHeight / 2 + wainscotHeight / 2, wallThickness / 2 + 0.012]}
          receiveShadow
        >
          <boxGeometry args={[size, wainscotHeight, 0.024]} />
          <meshStandardMaterial
            color={theme.wainscotColor}
            roughness={0.62}
            metalness={0.05}
          />
        </mesh>

        {/* Chair rail molding */}
        <mesh
          position={[0, -wallHeight / 2 + wainscotHeight, wallThickness / 2 + 0.024]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[size, 0.045, 0.042]} />
          <meshStandardMaterial
            color={theme.trimColor}
            roughness={0.48}
            metalness={0.08}
          />
        </mesh>

        {/* Baseboard */}
        <mesh
          position={[0, -wallHeight / 2 + 0.065, wallThickness / 2 + 0.022]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[size, 0.13, 0.04]} />
          <meshStandardMaterial
            color={theme.trimColor}
            roughness={0.5}
            metalness={0.06}
          />
        </mesh>

        {/* Crown molding */}
        <mesh
          position={[0, wallHeight / 2 - 0.055, wallThickness / 2 + 0.025]}
          castShadow
        >
          <boxGeometry args={[size, 0.11, 0.055]} />
          <meshStandardMaterial
            color={theme.trimColor}
            roughness={0.5}
            metalness={0.06}
          />
        </mesh>
      </group>

      {/* Corner column joining the two back walls cleanly */}
      <mesh
        position={[cornerOffset, wallHeight / 2, cornerOffset]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[wallThickness, wallHeight, wallThickness]} />
        <meshStandardMaterial
          color={theme.trimColor}
          roughness={0.56}
          metalness={0.06}
        />
      </mesh>

      {/* Subtle architectural brass/accent inlay along floor edge */}
      <mesh position={[0, -0.01, halfSize + 0.005]}>
        <boxGeometry args={[totalWallSpan - wallThickness, 0.018, 0.01]} />
        <meshStandardMaterial
          color={theme.accentColor}
          metalness={theme.accentMetalness}
          roughness={theme.accentRoughness}
        />
      </mesh>
      <mesh position={[halfSize + 0.005, -0.01, 0]}>
        <boxGeometry args={[0.01, 0.018, totalWallSpan - wallThickness]} />
        <meshStandardMaterial
          color={theme.accentColor}
          metalness={theme.accentMetalness}
          roughness={theme.accentRoughness}
        />
      </mesh>
    </group>
  );
}
