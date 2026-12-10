import { POT_FINISHES } from '../materials';
import type { FurnitureItemProps } from './types';

export function PlantModel({ item }: FurnitureItemProps) {
  const pot = POT_FINISHES[item.finish_variant] ?? POT_FINISHES.terracotta;
  const isFiddle = item.style_variant === 'fiddle_leaf';

  const leaves = isFiddle
    ? [
        { pos: [0, 0.92, 0], rot: [0.3, 0.2, 0.2], scale: [0.16, 0.24, 0.02] },
        { pos: [-0.14, 0.82, 0.1], rot: [0.5, 0.8, 0.4], scale: [0.18, 0.26, 0.02] },
        { pos: [0.15, 0.85, -0.08], rot: [-0.4, -0.6, -0.4], scale: [0.17, 0.25, 0.02] },
        { pos: [0.08, 0.68, 0.15], rot: [0.6, -0.3, -0.2], scale: [0.15, 0.22, 0.02] },
        { pos: [-0.12, 0.64, -0.14], rot: [-0.5, 0.5, 0.3], scale: [0.16, 0.23, 0.02] },
        { pos: [0.02, 1.05, -0.02], rot: [0.15, 0.9, -0.1], scale: [0.14, 0.21, 0.02] },
      ]
    : [
        { pos: [-0.18, 0.64, 0.12], rot: [0.7, 0.5, 0.2], scale: [0.22, 0.26, 0.02] },
        { pos: [0.2, 0.68, 0.08], rot: [0.6, -0.7, -0.3], scale: [0.21, 0.25, 0.02] },
        { pos: [0.05, 0.78, -0.18], rot: [-0.7, 0.2, 0.1], scale: [0.2, 0.24, 0.02] },
        { pos: [-0.1, 0.84, -0.05], rot: [-0.4, 0.9, 0.3], scale: [0.19, 0.22, 0.02] },
        { pos: [0.12, 0.88, 0.06], rot: [0.3, -0.5, -0.2], scale: [0.18, 0.22, 0.02] },
      ];

  return (
    <group name={`plant-${item.slot_key}`}>
      {/* Planter pot */}
      <mesh position={[0, 0.18, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.21, 0.15, 0.36, 24]} />
        <meshStandardMaterial color={pot.color} roughness={pot.roughness} metalness={0.04} />
      </mesh>
      {/* Soil */}
      <mesh position={[0, 0.345, 0]} receiveShadow>
        <cylinderGeometry args={[0.19, 0.19, 0.02, 20]} />
        <meshStandardMaterial color="#2b1f17" roughness={0.96} />
      </mesh>
      {/* Main woody stem */}
      <mesh position={[0, 0.62, 0]} castShadow>
        <cylinderGeometry args={[0.018, 0.028, 0.58, 10]} />
        <meshStandardMaterial color="#4a3928" roughness={0.88} />
      </mesh>
      {/* Foliage */}
      {leaves.map((leaf, idx) => (
        <mesh
          key={idx}
          position={leaf.pos as [number, number, number]}
          rotation={leaf.rot as [number, number, number]}
          scale={leaf.scale as [number, number, number]}
          castShadow
        >
          <sphereGeometry args={[1, 14, 12]} />
          <meshStandardMaterial
            color={idx % 2 === 0 ? '#2f5934' : '#3a6b3e'}
            roughness={0.48}
            metalness={0.02}
          />
        </mesh>
      ))}
    </group>
  );
}
