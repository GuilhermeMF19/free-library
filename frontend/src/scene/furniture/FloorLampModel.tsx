import { METAL_FINISHES } from '../materials';
import type { FurnitureItemProps } from './types';

export function FloorLampModel({ item, lighting }: FurnitureItemProps) {
  const metal = METAL_FINISHES[item.finish_variant] ?? METAL_FINISHES.brass;
  const isArch = item.style_variant === 'brass_arch';

  return (
    <group name={`floor-lamp-${item.slot_key}`}>
      {/* Base */}
      {isArch ? (
        <>
          <mesh position={[0, 0.025, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.24, 0.26, 0.05, 28]} />
            <meshStandardMaterial color="#252321" roughness={0.4} metalness={0.15} />
          </mesh>
          <mesh position={[0, 0.92, 0]} castShadow>
            <cylinderGeometry args={[0.02, 0.024, 1.8, 16]} />
            <meshStandardMaterial
              color={metal.color}
              metalness={metal.metalness}
              roughness={metal.roughness}
            />
          </mesh>
          <mesh position={[0.18, 1.85, 0]} rotation={[0, 0, -0.42]} castShadow>
            <cylinderGeometry args={[0.016, 0.018, 0.56, 16]} />
            <meshStandardMaterial
              color={metal.color}
              metalness={metal.metalness}
              roughness={metal.roughness}
            />
          </mesh>
        </>
      ) : (
        <>
          {/* Tripod legs */}
          {[0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].map((angle, idx) => (
            <mesh
              key={idx}
              position={[Math.cos(angle) * 0.14, 0.68, Math.sin(angle) * 0.14]}
              rotation={[Math.sin(angle) * 0.16, 0, -Math.cos(angle) * 0.16]}
              castShadow
            >
              <cylinderGeometry args={[0.016, 0.02, 1.42, 12]} />
              <meshStandardMaterial
                color={metal.color}
                metalness={metal.metalness}
                roughness={metal.roughness}
              />
            </mesh>
          ))}
          <mesh position={[0, 1.48, 0]} castShadow>
            <cylinderGeometry args={[0.022, 0.022, 0.34, 14]} />
            <meshStandardMaterial
              color={metal.color}
              metalness={metal.metalness}
              roughness={metal.roughness}
            />
          </mesh>
        </>
      )}

      {/* Linen shade */}
      <group position={isArch ? [0.34, 1.88, 0] : [0, 1.72, 0]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.16, 0.24, 0.3, 28, 1, true]} />
          <meshStandardMaterial
            color="#f5ead6"
            emissive={lighting.lampColor}
            emissiveIntensity={0.35}
            roughness={0.85}
            side={2}
          />
        </mesh>
        {/* Warm bulb */}
        <mesh position={[0, -0.02, 0]}>
          <sphereGeometry args={[0.045, 16, 16]} />
          <meshStandardMaterial
            color="#fff3d6"
            emissive={lighting.lampColor}
            emissiveIntensity={1.6}
          />
        </mesh>
        <pointLight
          position={[0, -0.08, 0]}
          color={lighting.lampColor}
          intensity={lighting.lampIntensity}
          distance={6.5}
          decay={1.8}
        />
      </group>
    </group>
  );
}
