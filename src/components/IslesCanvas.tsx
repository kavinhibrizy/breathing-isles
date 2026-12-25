'use client';

import { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import BathymetryField from './BathymetryField';
import CoastlineLayer from './CoastlineLayer';
import DataPointsLayer from './DataPointsLayer';
import {
  DESKTOP_DEFAULT_CAMERA,
  MOBILE_DEFAULT_CAMERA,
  useAtlasStore,
} from '@/lib/atlasStore';

const GROUND_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const tmpHit = new THREE.Vector3();
const tmpOffsetHit = new THREE.Vector3();
const tmpVec = new THREE.Vector3();

function CameraAndPickingController({
  isMobile,
  onRegionPreviewChange,
}: {
  isMobile: boolean;
  onRegionPreviewChange: (
    preview: { cx: number; cy: number; rx: number; ry: number } | null
  ) => void;
}) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { camera, gl, size, invalidate } = useThree();

  const spatialIndex = useAtlasStore((s) => s.spatialIndex);
  const decoded = useAtlasStore((s) => s.decoded);
  const activeCountry = useAtlasStore((s) => s.activeCountry);
  const selectedIndex = useAtlasStore((s) => s.selectedIndex);
  const compareIndex = useAtlasStore((s) => s.compareIndex);
  const cityCallouts = useAtlasStore((s) => s.cityCallouts);
  const regionSelectMode = useAtlasStore((s) => s.regionSelectMode);
  const introDone = useAtlasStore((s) => s.introDone);
  const cameraFlight = useAtlasStore((s) => s.cameraFlight);

  const setHoveredIndex = useAtlasStore((s) => s.setHoveredIndex);
  const selectArea = useAtlasStore((s) => s.selectArea);
  const skipIntro = useAtlasStore((s) => s.skipIntro);
  const setSelectedScreen = useAtlasStore((s) => s.setSelectedScreen);
  const setCompareScreen = useAtlasStore((s) => s.setCompareScreen);
  const setCityCalloutScreens = useAtlasStore((s) => s.setCityCalloutScreens);
  const selectRegionCircle = useAtlasStore((s) => s.selectRegionCircle);

  const flightState = useRef<{
    id: number;
    active: boolean;
    elapsed: number;
    duration: number;
    fromPos: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toPos: THREE.Vector3;
    toTarget: THREE.Vector3;
  } | null>(null);

  const pointerDownPos = useRef<{ x: number; y: number } | null>(null);
  const regionDragRef = useRef<{
    active: boolean;
    startClientX: number;
    startClientY: number;
    worldOrigin: THREE.Vector3;
  } | null>(null);
  const raycaster = useRef(new THREE.Raycaster());

  useEffect(() => {
    const base = isMobile ? MOBILE_DEFAULT_CAMERA : DESKTOP_DEFAULT_CAMERA;
    camera.position.set(...base.position);
    if (controlsRef.current) {
      controlsRef.current.target.set(...base.target);
      controlsRef.current.update();
    }
    invalidate();
  }, [isMobile, camera, invalidate]);

  useEffect(() => {
    if (!cameraFlight || !controlsRef.current) return;
    if (cameraFlight.instant) {
      camera.position.set(...cameraFlight.position);
      controlsRef.current.target.set(...cameraFlight.target);
      controlsRef.current.update();
      flightState.current = null;
      invalidate();
      return;
    }
    flightState.current = {
      id: cameraFlight.id,
      active: true,
      elapsed: 0,
      duration: 0.95,
      fromPos: camera.position.clone(),
      fromTarget: controlsRef.current.target.clone(),
      toPos: new THREE.Vector3(...cameraFlight.position),
      toTarget: new THREE.Vector3(...cameraFlight.target),
    };
    invalidate();
  }, [cameraFlight, camera, invalidate]);

  const projectIndexToScreen = (idx: number, yOffset: number) => {
    if (!decoded) return null;
    const x = decoded.xNorm[idx];
    const z = decoded.zNorm[idx];
    tmpVec.set(x, yOffset, z).project(camera);
    return {
      x: (tmpVec.x * 0.5 + 0.5) * size.width,
      y: (-tmpVec.y * 0.5 + 0.5) * size.height,
    };
  };

  const updateProjectedMarkers = () => {
    const state = useAtlasStore.getState();
    if (state.selectedIndex !== null) {
      const pt = projectIndexToScreen(state.selectedIndex, 0.012);
      if (pt) setSelectedScreen(pt);
    }
    if (state.compareIndex !== null) {
      const ptB = projectIndexToScreen(state.compareIndex, 0.012);
      if (ptB) setCompareScreen(ptB);
    }
    if (state.cityCallouts) {
      setCityCalloutScreens({
        best: projectIndexToScreen(state.cityCallouts.bestIdx, 0),
        worst: projectIndexToScreen(state.cityCallouts.worstIdx, 0),
      });
    }
  };

  useEffect(() => {
    if (selectedIndex === null) setSelectedScreen(null);
    if (compareIndex === null) setCompareScreen(null);
    if (!cityCallouts) setCityCalloutScreens({ best: null, worst: null });
    updateProjectedMarkers();
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedIndex, compareIndex, cityCallouts, size.width, size.height]);

  useFrame((_, delta) => {
    const f = flightState.current;
    if (f && f.active && controlsRef.current) {
      f.elapsed += Math.min(delta, 0.05);
      const t = Math.min(f.elapsed / f.duration, 1);
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

      camera.position.lerpVectors(f.fromPos, f.toPos, ease);
      controlsRef.current.target.lerpVectors(f.fromTarget, f.toTarget, ease);
      controlsRef.current.update();

      if (t >= 1) {
        f.active = false;
      } else {
        invalidate();
      }
    }
    updateProjectedMarkers();
  });

  const clientPosToGround = (clientX: number, clientY: number): THREE.Vector3 | null => {
    const rect = gl.domElement.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.current.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
    const out = new THREE.Vector3();
    return raycaster.current.ray.intersectPlane(GROUND_PLANE, out);
  };

  const pickPointAtClientPos = (clientX: number, clientY: number, isTouch: boolean): number | null => {
    if (!spatialIndex || !decoded) return null;
    const rect = gl.domElement.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.current.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
    const hit = raycaster.current.ray.intersectPlane(GROUND_PLANE, tmpHit);
    if (!hit) return null;

    const pxRadius = isTouch ? 24 : 12;
    const ndcDx = (pxRadius / rect.width) * 2;
    raycaster.current.setFromCamera(new THREE.Vector2(ndcX + ndcDx, ndcY), camera);
    const offsetHit = raycaster.current.ray.intersectPlane(GROUND_PLANE, tmpOffsetHit);
    const worldRadius = offsetHit ? hit.distanceTo(offsetHit) : 0.02;

    const candidates = spatialIndex.within(hit.x, hit.z, worldRadius);
    let bestIdx: number | null = null;
    let bestDistSq = Infinity;

    for (const idx of candidates) {
      if (activeCountry !== null && decoded.country[idx] !== activeCountry) continue;
      const dx = decoded.xNorm[idx] - hit.x;
      const dz = decoded.zNorm[idx] - hit.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = idx;
      }
    }
    return bestIdx;
  };

  useEffect(() => {
    const dom = gl.domElement;

    const onPointerMove = (ev: PointerEvent) => {
      const reg = regionDragRef.current;
      if (reg && reg.active) {
        const rect = dom.getBoundingClientRect();
        const cx = reg.startClientX - rect.left;
        const cy = reg.startClientY - rect.top;
        const radius = Math.hypot(ev.clientX - reg.startClientX, ev.clientY - reg.startClientY);
        onRegionPreviewChange({ cx, cy, rx: radius, ry: radius });
        return;
      }
      if (ev.pointerType === 'touch') return;
      if (ev.target !== dom) {
        dom.style.cursor = 'default';
        setHoveredIndex(null, null, null);
        return;
      }
      if (regionSelectMode || ev.altKey) {
        dom.style.cursor = 'crosshair';
        return;
      }
      const idx = pickPointAtClientPos(ev.clientX, ev.clientY, false);
      dom.style.cursor = idx !== null ? 'pointer' : 'grab';
      const rect = dom.getBoundingClientRect();
      const pointerPt =
        idx !== null ? { x: ev.clientX - rect.left, y: ev.clientY - rect.top } : null;
      const hoverPt = idx !== null ? projectIndexToScreen(idx, 0) : null;
      setHoveredIndex(idx, pointerPt, hoverPt);
      invalidate();
    };

    const onPointerDown = (ev: PointerEvent) => {
      if (!introDone) skipIntro();
      if (ev.target === dom && (ev.altKey || regionSelectMode)) {
        const origin = clientPosToGround(ev.clientX, ev.clientY);
        if (origin) {
          if (controlsRef.current) controlsRef.current.enabled = false;
          regionDragRef.current = {
            active: true,
            startClientX: ev.clientX,
            startClientY: ev.clientY,
            worldOrigin: origin,
          };
          const rect = dom.getBoundingClientRect();
          onRegionPreviewChange({
            cx: ev.clientX - rect.left,
            cy: ev.clientY - rect.top,
            rx: 8,
            ry: 8,
          });
        }
        return;
      }
      pointerDownPos.current = { x: ev.clientX, y: ev.clientY };
    };

    const onPointerUp = (ev: PointerEvent) => {
      const reg = regionDragRef.current;
      if (reg && reg.active) {
        regionDragRef.current = null;
        onRegionPreviewChange(null);
        if (controlsRef.current) controlsRef.current.enabled = true;

        const edgeWorld = clientPosToGround(ev.clientX, ev.clientY);
        const radiusWorld = edgeWorld ? reg.worldOrigin.distanceTo(edgeWorld) : 0;
        const effectiveRadius = Math.max(radiusWorld, 0.04);
        selectRegionCircle({
          xNorm: reg.worldOrigin.x,
          zNorm: reg.worldOrigin.z,
          radiusNorm: Math.min(effectiveRadius, 0.9),
        });
        invalidate();
        return;
      }

      if (!pointerDownPos.current) return;
      const dx = ev.clientX - pointerDownPos.current.x;
      const dy = ev.clientY - pointerDownPos.current.y;
      pointerDownPos.current = null;
      if (Math.hypot(dx, dy) >= 5) return;

      const idx = pickPointAtClientPos(ev.clientX, ev.clientY, ev.pointerType === 'touch');
      selectArea(idx);
      invalidate();
    };

    const onPointerLeave = () => {
      dom.style.cursor = 'grab';
      setHoveredIndex(null, null, null);
      if (regionDragRef.current?.active) {
        regionDragRef.current = null;
        onRegionPreviewChange(null);
        if (controlsRef.current) controlsRef.current.enabled = true;
      }
      invalidate();
    };

    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('pointerleave', onPointerLeave);
    return () => {
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('pointerleave', onPointerLeave);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, spatialIndex, decoded, activeCountry, regionSelectMode, introDone]);

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minPolarAngle={0}
      maxPolarAngle={Math.PI / 6}
      minAzimuthAngle={-Math.PI / 9}
      maxAzimuthAngle={Math.PI / 9}
      minDistance={0.14}
      maxDistance={4.4}
      onStart={() => {
        if (flightState.current) flightState.current.active = false;
      }}
      onChange={() => {
        if (controlsRef.current) {
          controlsRef.current.target.x = Math.max(-1.2, Math.min(1.2, controlsRef.current.target.x));
          controlsRef.current.target.z = Math.max(-1.2, Math.min(1.2, controlsRef.current.target.z));
          controlsRef.current.target.y = 0;
        }
        updateProjectedMarkers();
        invalidate();
      }}
    />
  );
}

function checkWebGL2(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2'));
  } catch {
    return false;
  }
}

export default function IslesCanvas({ isMobile }: { isMobile: boolean }) {
  const [tabHidden, setTabHidden] = useState(false);
  const [hasWebGL2, setHasWebGL2] = useState(true);
  const [regionPreview, setRegionPreview] = useState<{
    cx: number;
    cy: number;
    rx: number;
    ry: number;
  } | null>(null);
  const reducedMotion = useAtlasStore((s) => s.reducedMotion);
  const setReducedMotion = useAtlasStore((s) => s.setReducedMotion);

  useEffect(() => {
    setHasWebGL2(checkWebGL2());
    const onVis = () => setTabHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);

    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotion = () => setReducedMotion(mq.matches);
    syncMotion();
    mq.addEventListener('change', syncMotion);

    return () => {
      document.removeEventListener('visibilitychange', onVis);
      mq.removeEventListener('change', syncMotion);
    };
  }, [setReducedMotion]);

  if (!hasWebGL2) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-sea text-chalk p-6">
        <div className="max-w-md border border-haze/30 bg-deep p-5 text-sm leading-relaxed">
          <p className="font-medium mb-2">WebGL2 is unavailable in this browser</p>
          <p className="text-mist">
            The interactive 3D map requires WebGL2. Enable hardware acceleration or open this page in a modern desktop or mobile browser.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full">
      <Canvas
        dpr={[1, 1.5]}
        frameloop={tabHidden ? 'never' : reducedMotion ? 'demand' : 'always'}
        camera={{
          fov: 38,
          near: 0.02,
          far: 30,
          position: isMobile ? MOBILE_DEFAULT_CAMERA.position : DESKTOP_DEFAULT_CAMERA.position,
        }}
        gl={{
          antialias: true,
          alpha: false,
          powerPreference: 'high-performance',
        }}
        onCreated={({ gl }) => {
          gl.setClearColor(new THREE.Color('#0B141B'), 1);
        }}
      >
        <BathymetryField />
        <CoastlineLayer />
        <DataPointsLayer />
        <CameraAndPickingController
          isMobile={isMobile}
          onRegionPreviewChange={setRegionPreview}
        />
      </Canvas>

      {regionPreview && (
        <svg
          className="fixed inset-0 w-full h-full pointer-events-none z-20"
          aria-hidden="true"
        >
          <circle
            cx={regionPreview.cx}
            cy={regionPreview.cy}
            r={Math.max(regionPreview.rx, 8)}
            fill="#4FB8E0"
            fillOpacity="0.08"
            stroke="#D9E2E1"
            strokeWidth="1.25"
            strokeDasharray="4 4"
          />
        </svg>
      )}
    </div>
  );
}
