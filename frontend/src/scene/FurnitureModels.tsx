import { type ReactNode, useMemo } from 'react';
import type { RoomItemDTO } from '../types/api';
import {
  METAL_FINISHES,
  POT_FINISHES,
  UPHOLSTERY_FINISHES,
  WOOD_FINISHES,
  getFabricBumpTexture,
  getRugTexture,
  getWoodTextures,
} from './materials';
import { SLOT_TRANSFORMS, type RoomSlotKey } from './slotLayout';
import type { LightingConfig } from './themes';

interface BookcaseProps {
  item: RoomItemDTO;
  onFocusSlot?: (slotKey: string) => void;
  children?: ReactNode;
}

export const BOOKCASE_SHELF_Y = [0.36, 0.94, 1.52, 2.1] as const;

function BookcaseModel({ item, onFocusSlot, children }: BookcaseProps) {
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

function DeskModel({ item, onFocusSlot }: { item: RoomItemDTO; onFocusSlot?: (slotKey: string) => void }) {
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

function WallArtModel({ item }: { item: RoomItemDTO }) {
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

function FloorLampModel({
  item,
  lighting,
}: {
  item: RoomItemDTO;
  lighting: LightingConfig;
}) {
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

function PlantModel({ item }: { item: RoomItemDTO }) {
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

function RugModel({ item }: { item: RoomItemDTO }) {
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

function ArmchairModel({
  item,
  onFocusSlot,
}: {
  item: RoomItemDTO;
  onFocusSlot?: (slotKey: string) => void;
}) {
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

interface FurnitureModelsProps {
  items: RoomItemDTO[];
  lighting: LightingConfig;
  onFocusSlot?: (slotKey: string) => void;
  renderBookcaseContent?: (item: RoomItemDTO) => ReactNode;
}

export function FurnitureModels({
  items,
  lighting,
  onFocusSlot,
  renderBookcaseContent,
}: FurnitureModelsProps) {
  return (
    <group name="room-furniture">
      {items.map((item) => {
        const transform = SLOT_TRANSFORMS[item.slot_key as RoomSlotKey];
        if (!transform) return null;

        return (
          <group
            key={item.id}
            position={transform.position}
            rotation={transform.rotation}
          >
            {item.item_type === 'bookcase' && (
              <BookcaseModel item={item} onFocusSlot={onFocusSlot}>
                {renderBookcaseContent?.(item)}
              </BookcaseModel>
            )}
            {item.item_type === 'desk' && (
              <DeskModel item={item} onFocusSlot={onFocusSlot} />
            )}
            {item.item_type === 'wall_art' && <WallArtModel item={item} />}
            {item.item_type === 'floor_lamp' && (
              <FloorLampModel item={item} lighting={lighting} />
            )}
            {item.item_type === 'plant' && <PlantModel item={item} />}
            {item.item_type === 'rug' && <RugModel item={item} />}
            {item.item_type === 'armchair' && (
              <ArmchairModel item={item} onFocusSlot={onFocusSlot} />
            )}
          </group>
        );
      })}
    </group>
  );
}
