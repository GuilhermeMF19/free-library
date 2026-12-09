import { useEffect, useRef } from 'react';
import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { ROOM_BOUNDS, clampCameraZoom, getCameraPreset } from './slotLayout';

interface CameraRigProps {
  cameraFocus: string | null;
}

export function CameraRig({ cameraFocus }: CameraRigProps) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { camera } = useThree();

  const desiredPos = useRef(new THREE.Vector3(...getCameraPreset('overview').position));
  const desiredTarget = useRef(new THREE.Vector3(...getCameraPreset('overview').target));
  const transitioning = useRef(false);

  useEffect(() => {
    const preset = getCameraPreset(cameraFocus);
    const clamped = clampCameraZoom(preset.position, preset.target);
    desiredPos.current.set(...clamped.position);
    desiredTarget.current.set(...clamped.target);
    transitioning.current = true;
  }, [cameraFocus]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    if (transitioning.current) {
      const alpha = 1 - Math.exp(-6.5 * Math.min(delta, 0.1));
      camera.position.lerp(desiredPos.current, alpha);
      controls.target.lerp(desiredTarget.current, alpha);

      if (
        camera.position.distanceTo(desiredPos.current) < 0.03 &&
        controls.target.distanceTo(desiredTarget.current) < 0.02
      ) {
        camera.position.copy(desiredPos.current);
        controls.target.copy(desiredTarget.current);
        transitioning.current = false;
      }
    }

    const clamped = clampCameraZoom(
      [camera.position.x, camera.position.y, camera.position.z],
      [controls.target.x, controls.target.y, controls.target.z],
    );
    camera.position.set(...clamped.position);
    controls.target.set(...clamped.target);
    controls.update();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      enablePan={false}
      minDistance={ROOM_BOUNDS.minDistance}
      maxDistance={ROOM_BOUNDS.maxDistance}
      minPolarAngle={0.35}
      maxPolarAngle={Math.PI / 2 - 0.14}
      minAzimuthAngle={0.18}
      maxAzimuthAngle={Math.PI / 2 - 0.18}
      onStart={() => {
        transitioning.current = false;
      }}
    />
  );
}
