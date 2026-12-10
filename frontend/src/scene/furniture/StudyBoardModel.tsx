import { WOOD_FINISHES } from '../materials';
import type { FurnitureItemProps } from './types';

export function StudyBoardModel({ item, onFocusSlot }: FurnitureItemProps) {
  const tone = WOOD_FINISHES[item.finish_variant] ?? WOOD_FINISHES.oak;
  const isCork = item.style_variant === 'cork_pinboard';

  const notes = [
    { pos: [-0.32, 0.2, 0.03], rot: [0, 0, 0.06], color: '#f4e2a3' },
    { pos: [0.02, 0.24, 0.03], rot: [0, 0, -0.05], color: '#d7ead9' },
    { pos: [0.34, 0.16, 0.03], rot: [0, 0, 0.04], color: '#f2d0c9' },
    { pos: [-0.24, -0.18, 0.03], rot: [0, 0, -0.07], color: '#d6e4f2' },
    { pos: [0.16, -0.15, 0.03], rot: [0, 0, 0.05], color: '#f4e2a3' },
  ];

  return (
    <group
      name={`study-board-${item.slot_key}`}
      position={[0, 1.65, -0.275]}
      onClick={(e) => {
        e.stopPropagation();
        onFocusSlot?.(item.slot_key);
      }}
    >
      {/* Wooden frame */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[1.32, 0.94, 0.04]} />
        <meshStandardMaterial color={tone.base} roughness={tone.roughness} />
      </mesh>

      {/* Board surface */}
      <mesh position={[0, 0, 0.018]}>
        <boxGeometry args={[1.2, 0.82, 0.012]} />
        <meshStandardMaterial
          color={isCork ? '#b88b5a' : '#2d333b'}
          roughness={isCork ? 0.92 : 0.72}
        />
      </mesh>

      {/* Pinned study notes */}
      {notes.map((note, idx) => (
        <group
          key={idx}
          position={note.pos as [number, number, number]}
          rotation={note.rot as [number, number, number]}
        >
          <mesh>
            <boxGeometry args={[0.24, 0.24, 0.006]} />
            <meshStandardMaterial color={note.color} roughness={0.85} />
          </mesh>
          <mesh position={[0, 0.09, 0.008]}>
            <sphereGeometry args={[0.014, 10, 10]} />
            <meshStandardMaterial color="#b9382c" roughness={0.4} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
