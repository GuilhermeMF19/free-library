import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Html } from '@react-three/drei';
import { type ThreeEvent, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { PlacedBook } from './shelfPacking';

export interface TouchActionResult {
  nextSelectedId: string | null;
  shouldOpen: boolean;
}

/**
 * Pure 2-step touch state transition:
 * - First tap on a book highlights/pulls it out (`shouldOpen: false`).
 * - Second tap on the already-selected book opens it (`shouldOpen: true`).
 */
export function resolveBookTouchAction(
  selectedBookId: string | null,
  tappedBookId: string,
): TouchActionResult {
  if (selectedBookId === tappedBookId) {
    return { nextSelectedId: null, shouldOpen: true };
  }
  return { nextSelectedId: tappedBookId, shouldOpen: false };
}

const spineTextureCache = new Map<string, THREE.CanvasTexture>();

function isLightColor(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.58;
}

function getSpineTexture(
  bookId: string,
  title: string,
  color: string,
  style: string,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const cacheKey = `${bookId}:${title}:${color}:${style}:v2`;
  const cached = spineTextureCache.get(cacheKey);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Base spine leather/cloth color
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle vertical shading along spine edges
  const grad = ctx.createLinearGradient(0, 0, canvas.width, 0);
  grad.addColorStop(0, 'rgba(0,0,0,0.30)');
  grad.addColorStop(0.22, 'rgba(255,255,255,0.08)');
  grad.addColorStop(0.78, 'rgba(0,0,0,0.04)');
  grad.addColorStop(1, 'rgba(0,0,0,0.34)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const isClassic = style === 'classic' || style === 'leather';
  const lightSpine = isLightColor(color);
  const accentColor = lightSpine
    ? '#3f2e18'
    : isClassic
      ? '#e2be6d'
      : '#e4e4e7';
  const textColor = lightSpine
    ? '#18181b'
    : isClassic
      ? '#faecc8'
      : '#fafafa';

  // Decorative top & bottom bands
  ctx.fillStyle = accentColor;
  if (isClassic) {
    ctx.fillRect(12, 36, canvas.width - 24, 7);
    ctx.fillRect(12, 52, canvas.width - 24, 3);
    ctx.fillRect(12, canvas.height - 56, canvas.width - 24, 3);
    ctx.fillRect(12, canvas.height - 42, canvas.width - 24, 7);
  } else {
    ctx.fillRect(18, 44, canvas.width - 36, 4);
    ctx.fillRect(18, canvas.height - 48, canvas.width - 36, 4);
  }

  // Vertical title text with crisp shadow for readability at bookcase zoom
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = textColor;
  ctx.shadowColor = lightSpine ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.75)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 1;
  ctx.font = isClassic
    ? '900 36px Georgia, serif'
    : '900 34px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const truncated = title.length > 24 ? `${title.slice(0, 22)}…` : title;
  ctx.fillText(truncated, 0, 0, 500);
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  spineTextureCache.set(cacheKey, texture);
  return texture;
}

interface Book3DProps {
  placed: PlacedBook;
  shelfSurfaceY: number;
  selectedTouchId: string | null;
  onSelectTouch: (bookId: string | null) => void;
  onOpenBook: (bookId: string) => void;
}

export function Book3D({
  placed,
  shelfSurfaceY,
  selectedTouchId,
  onSelectTouch,
  onOpenBook,
}: Book3DProps) {
  const { book, x, thickness, height, depth, color } = placed;
  const groupRef = useRef<THREE.Group>(null);
  const lastPointerTypeRef = useRef<string | null>(null);
  const [hovered, setHovered] = useState(false);

  const isTouchSelected = selectedTouchId === book.id;
  const isPulledOut = hovered || isTouchSelected;

  const spineTex = useMemo(
    () => getSpineTexture(book.id, book.title, color, book.spine_style),
    [book.id, book.title, color, book.spine_style],
  );

  useEffect(() => {
    return () => {
      if (typeof document !== 'undefined' && hovered) {
        document.body.style.cursor = 'auto';
      }
    };
  }, [hovered]);

  const baseZ = 0.08;
  const baseY = shelfSurfaceY + height / 2;

  useLayoutEffect(() => {
    if (groupRef.current?.position) {
      groupRef.current.position.z = baseZ;
    }
  }, [baseZ]);

  useFrame((_, delta) => {
    const grp = groupRef.current;
    if (!grp) return;
    const targetZ = isPulledOut ? baseZ + 0.095 : baseZ;
    const targetRotX = isPulledOut ? -0.06 : 0;
    const speed = Math.min(1, delta * 12);
    grp.position.z = THREE.MathUtils.lerp(grp.position.z, targetZ, speed);
    grp.rotation.x = THREE.MathUtils.lerp(grp.rotation.x, targetRotX, speed);
  });

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (e.nativeEvent.pointerType === 'touch') return;
    setHovered(true);
    if (typeof document !== 'undefined') {
      document.body.style.cursor = 'pointer';
    }
  };

  const handlePointerOut = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (e.nativeEvent.pointerType === 'touch') return;
    setHovered(false);
    if (typeof document !== 'undefined') {
      document.body.style.cursor = 'auto';
    }
  };

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    lastPointerTypeRef.current = e.nativeEvent.pointerType || null;
  };

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const pointerType =
      lastPointerTypeRef.current ??
      ((e.nativeEvent as Partial<PointerEvent>).pointerType || null);
    lastPointerTypeRef.current = null;
    if (pointerType === 'touch') {
      const action = resolveBookTouchAction(selectedTouchId, book.id);
      onSelectTouch(action.nextSelectedId);
      if (action.shouldOpen) {
        onOpenBook(book.id);
      }
      return;
    }

    onSelectTouch(null);
    onOpenBook(book.id);
  };

  const pageThickness = Math.max(0.02, thickness - 0.008);
  const pageHeight = height - 0.014;
  const pageDepth = depth - 0.01;

  return (
    <group
      ref={groupRef}
      name={`book-${book.id}`}
      position-x={x}
      position-y={baseY}
      onPointerOver={handlePointerOver}
      onPointerOut={handlePointerOut}
      onPointerDown={handlePointerDown}
      onClick={handleClick}
    >
      {/* Cream page block */}
      <mesh position={[0, 0, -0.004]} castShadow receiveShadow>
        <boxGeometry args={[pageThickness, pageHeight, pageDepth]} />
        <meshStandardMaterial color="#efe6d2" roughness={0.9} metalness={0} />
      </mesh>

      {/* Left & right hard cover boards */}
      {[-thickness / 2 + 0.0025, thickness / 2 - 0.0025].map((cx, idx) => (
        <mesh key={idx} position={[cx, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.0045, height, depth]} />
          <meshStandardMaterial color={color} roughness={0.62} metalness={0.05} />
        </mesh>
      ))}

      {/* Spine facing +Z with subtle emissive map so shelf shadows never obscure the title */}
      <mesh position={[0, 0, depth / 2 + 0.002]} castShadow receiveShadow>
        <planeGeometry args={[thickness, height]} />
        <meshStandardMaterial
          map={spineTex}
          emissiveMap={spineTex}
          emissive="#ffffff"
          emissiveIntensity={isPulledOut ? 0.48 : 0.28}
          color={spineTex ? '#ffffff' : color}
          roughness={0.54}
          metalness={0.08}
        />
      </mesh>

      {isPulledOut && (
        <Html
          position={[0, height / 2 + 0.14, depth / 2 + 0.02]}
          center
          zIndexRange={[10, 0]}
          calculatePosition={(el, camera, size) => {
            const pos = new THREE.Vector3().setFromMatrixPosition(el.matrixWorld);
            pos.project(camera);
            const rawX = (pos.x * size.width) / 2 + size.width / 2;
            const rawY = -(pos.y * size.height) / 2 + size.height / 2;
            const padX = Math.min(115, size.width / 2 - 8);
            return [
              Math.min(size.width - padX, Math.max(padX, rawX)),
              Math.max(48, rawY),
            ];
          }}
          style={{ pointerEvents: 'none' }}
        >
          <div className="w-max max-w-[210px] rounded-xl border border-amber-500/50 bg-zinc-950/95 px-3 py-1.5 text-center text-xs leading-snug font-medium text-zinc-100 shadow-2xl backdrop-blur-md">
            <span>{book.title}</span>
            {isTouchSelected && (
              <span className="mt-0.5 block text-[10px] font-normal text-amber-400">
                Toque novamente para abrir
              </span>
            )}
          </div>
        </Html>
      )}
    </group>
  );
}
