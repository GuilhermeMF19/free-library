import { type ReactNode, useEffect, useMemo } from 'react';
import { ContactShadows } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { useLibraryStore } from '../store/useLibraryStore';
import type { RoomItemDTO } from '../types/api';
import { CameraRig } from './CameraRig';
import { BOOKCASE_SHELF_Y, FurnitureModels } from './FurnitureModels';
import { RoomDiorama } from './RoomDiorama';
import { ShelfGroup } from './ShelfGroup';
import { CAMERA_PRESETS } from './slotLayout';
import { getLightingConfig, getThemeConfig } from './themes';

interface LibraryCanvasProps {
  renderBookcaseContent?: (item: RoomItemDTO) => ReactNode;
  onOpenShelfDrawer?: (shelfId: string) => void;
  children?: ReactNode;
}

function isWebGLAvailable(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl')),
    );
  } catch {
    return false;
  }
}

export function LibraryCanvas({
  renderBookcaseContent,
  onOpenShelfDrawer,
  children,
}: LibraryCanvasProps) {
  const library = useLibraryStore((s) => s.library);
  const user = useLibraryStore((s) => s.user);
  const cameraFocus = useLibraryStore((s) => s.cameraFocus);
  const setCameraFocus = useLibraryStore((s) => s.setCameraFocus);
  const openBook = useLibraryStore((s) => s.openBook);

  const webglReady = useMemo(() => isWebGLAvailable(), []);
  const theme = useMemo(() => getThemeConfig(library?.room_theme), [library?.room_theme]);
  const lighting = useMemo(
    () => getLightingConfig(library?.lighting_preset, theme),
    [library?.lighting_preset, theme],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && cameraFocus && cameraFocus !== 'overview') {
        setCameraFocus('overview');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cameraFocus, setCameraFocus]);

  if (!library) {
    return null;
  }

  if (!webglReady) {
    return (
      <div
        data-testid="library-canvas-fallback"
        className="flex h-full w-full items-center justify-center bg-black text-xs text-zinc-500"
      >
        Cena 3D Isométrica ({library.name})
      </div>
    );
  }

  return (
    <div className="relative h-full w-full bg-black">
      <Canvas
        shadows="soft"
        dpr={[1, 2]}
        camera={{
          position: CAMERA_PRESETS.overview.position,
          fov: 34,
          near: 0.1,
          far: 80,
        }}
        gl={{
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.05,
        }}
        onPointerMissed={() => {
          if (cameraFocus && cameraFocus !== 'overview') {
            setCameraFocus('overview');
          }
        }}
      >
        <color attach="background" args={['#000000']} />

        {/* Architectural ambient & hemisphere lighting */}
        <ambientLight color={lighting.ambientColor} intensity={lighting.ambientIntensity} />
        <hemisphereLight
          args={[lighting.hemiSky, lighting.hemiGround, lighting.hemiIntensity]}
        />

        {/* Primary warm/daylight directional key light */}
        <directionalLight
          position={[7.5, 10.5, 6.5]}
          color={lighting.keyLightColor}
          intensity={lighting.keyLightIntensity}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-bias={-0.0004}
          shadow-camera-near={1}
          shadow-camera-far={28}
          shadow-camera-left={-6}
          shadow-camera-right={6}
          shadow-camera-top={6}
          shadow-camera-bottom={-6}
        />

        {/* Soft cool fill light from the open front */}
        <directionalLight
          position={[-5, 6, 8]}
          color={lighting.fillLightColor}
          intensity={lighting.fillLightIntensity}
        />

        <RoomDiorama theme={theme} />

        <FurnitureModels
          items={library.room_items}
          lighting={lighting}
          userElo={user?.elo?.key ?? null}
          onFocusSlot={(slotKey) => setCameraFocus(slotKey)}
          renderBookcaseContent={
            renderBookcaseContent ??
            ((item) => (
              <ShelfGroup
                item={item}
                shelves={library.shelves}
                books={library.books}
                shelfYPositions={BOOKCASE_SHELF_Y}
                onOpenBook={(bookId) => void openBook(bookId)}
                onOpenShelfDrawer={onOpenShelfDrawer}
              />
            ))
          }
        />

        <ContactShadows
          position={[0, 0.003, 0]}
          opacity={0.42}
          scale={8.5}
          blur={1.8}
          far={3.5}
          resolution={512}
          color="#090705"
        />

        <CameraRig cameraFocus={cameraFocus} />
        {children}
      </Canvas>
    </div>
  );
}
