import { useEffect, useRef } from 'react';
import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import {
  ROOM_BOUNDS,
  clampCameraZoom,
  getCameraPreset,
  getMinCameraDistanceForTarget,
} from './slotLayout';

interface CameraRigProps {
  cameraFocus: string | null;
}

export function CameraRig({ cameraFocus }: CameraRigProps) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { camera, size } = useThree();

  const desiredPos = useRef(new THREE.Vector3(...getCameraPreset('overview').position));
  const desiredTarget = useRef(new THREE.Vector3(...getCameraPreset('overview').target));
  const desiredZoom = useRef(1);
  const transitioning = useRef(false);

  const activePreset = getCameraPreset(cameraFocus);
  const minDistance = getMinCameraDistanceForTarget(activePreset.target);

  useEffect(() => {
    const preset = getCameraPreset(cameraFocus);
    const clamped = clampCameraZoom(preset.position, preset.target);
    desiredPos.current.set(...clamped.position);
    desiredTarget.current.set(...clamped.target);
    if (cameraFocus?.startsWith('wall_')) {
      const aspect = Math.max(0.35, size.width / Math.max(1, size.height));
      const dist = Math.hypot(
        clamped.position[0] - clamped.target[0],
        clamped.position[1] - clamped.target[1],
        clamped.position[2] - clamped.target[2],
      );
      const visibleWidthAtZoom1 = 2 * dist * Math.tan(THREE.MathUtils.degToRad(19)) * aspect;
      // Fit the 1.84m bookcase + margin without cutting off left/right books on portrait mobile
      const idealZoom = visibleWidthAtZoom1 / 2.02;
      desiredZoom.current = Math.min(2.6, Math.max(1.02, idealZoom));
    } else {
      desiredZoom.current = 1;
    }
    transitioning.current = true;
  }, [cameraFocus, size.width, size.height]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    if (transitioning.current) {
      const alpha = 1 - Math.exp(-6.5 * Math.min(delta, 0.1));
      camera.position.lerp(desiredPos.current, alpha);
      controls.target.lerp(desiredTarget.current, alpha);
      if (Math.abs(camera.zoom - desiredZoom.current) > 0.005) {
        camera.zoom = THREE.MathUtils.lerp(camera.zoom, desiredZoom.current, alpha);
        camera.updateProjectionMatrix();
      }

      if (
        camera.position.distanceTo(desiredPos.current) < 0.03 &&
        controls.target.distanceTo(desiredTarget.current) < 0.02 &&
        Math.abs(camera.zoom - desiredZoom.current) < 0.01
      ) {
        camera.position.copy(desiredPos.current);
        controls.target.copy(desiredTarget.current);
        camera.zoom = desiredZoom.current;
        camera.updateProjectionMatrix();
        transitioning.current = false;
      }

      const clamped = clampCameraZoom(
        [camera.position.x, camera.position.y, camera.position.z],
        [controls.target.x, controls.target.y, controls.target.z],
      );
      camera.position.set(...clamped.position);
      controls.target.set(...clamped.target);
      controls.update();
      return;
    }

    const clamped = clampCameraZoom(
      [camera.position.x, camera.position.y, camera.position.z],
      [controls.target.x, controls.target.y, controls.target.z],
    );
    if (
      Math.abs(camera.position.x - clamped.position[0]) > 1e-4 ||
      Math.abs(camera.position.y - clamped.position[1]) > 1e-4 ||
      Math.abs(camera.position.z - clamped.position[2]) > 1e-4
    ) {
      camera.position.set(...clamped.position);
    }
    if (
      Math.abs(controls.target.x - clamped.target[0]) > 1e-4 ||
      Math.abs(controls.target.y - clamped.target[1]) > 1e-4 ||
      Math.abs(controls.target.z - clamped.target[2]) > 1e-4
    ) {
      controls.target.set(...clamped.target);
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      target={getCameraPreset('overview').target}
      enableDamping
      dampingFactor={0.08}
      enablePan
      screenSpacePanning
      minDistance={minDistance}
      maxDistance={ROOM_BOUNDS.maxDistance}
      minPolarAngle={0.3}
      maxPolarAngle={Math.PI / 2 - 0.04}
      minAzimuthAngle={0}
      maxAzimuthAngle={Math.PI / 2}
      onStart={() => {
        transitioning.current = false;
      }}
    />
  );
}
