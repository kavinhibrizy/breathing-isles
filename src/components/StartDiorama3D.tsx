'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { Water } from 'three/examples/jsm/objects/Water.js';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { DecodedDem, DemBounds, DemMeta } from '../lib/demCodec';

// 7x vertical exaggeration: 1286.3m peak -> ~0.405 world units (stated in UI note)
const HEIGHT_SCALE = 0.000315;
const SUN_DIR = new THREE.Vector3(-0.60, 0.48, 0.64).normalize();
const HORIZON_COLOR = '#ECF2F5';
const POLAR_RAD = THREE.MathUtils.degToRad(35); // ~35 deg from top-down

const TERRAIN_VERTEX_SHADER = /* glsl */ `
  attribute float aRegion;
  attribute float aElev;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vRegion;
  varying float vElev;

  void main() {
    vUv = uv;
    vRegion = aRegion;
    vElev = aElev;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const TERRAIN_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uReliefTex;
  uniform vec3 uSunDir;
  uniform vec3 uHorizonColor;
  uniform float uFogStart;
  uniform float uFogEnd;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vRegion;
  varying float vElev;

  void main() {
    // Discard pure sea pixels cleanly so coastline sits crisply on the water plane
    if (vRegion < 0.25) discard;

    vec3 rel = texture2D(uReliefTex, vUv).rgb;
    float nx = rel.r * 2.0 - 1.0;
    float nz = rel.g * 2.0 - 1.0;
    float ny = sqrt(max(0.0, 1.0 - nx * nx - nz * nz));
    vec3 n = normalize(vec3(nx, ny, nz));
    float slope = 1.0 - n.y;
    float hillshade = rel.b;

    vec3 baseColor;
    if (vRegion < 0.75) {
      // Muted grey relief for Ireland and Isle of Man
      float hn = clamp(vElev / 800.0, 0.0, 1.0);
      vec3 irLow = vec3(0.73, 0.75, 0.76);
      vec3 irHigh = vec3(0.58, 0.60, 0.62);
      baseColor = mix(irLow, irHigh, smoothstep(0.0, 0.85, hn));
      baseColor = mix(baseColor, vec3(0.51, 0.53, 0.55), smoothstep(0.08, 0.35, slope));
    } else {
      // Slightly brighter, warmer British Isles greens + moorland + rocky highlands
      float hn = clamp(vElev / 920.0, 0.0, 1.0);
      vec3 cShore = vec3(0.62, 0.70, 0.48);
      vec3 cLow = vec3(0.50, 0.65, 0.36);
      vec3 cMid = vec3(0.55, 0.64, 0.38);
      vec3 cUpland = vec3(0.60, 0.58, 0.40);
      vec3 cMoor = vec3(0.53, 0.48, 0.37);
      vec3 cRock = vec3(0.47, 0.45, 0.42);
      vec3 cPeak = vec3(0.63, 0.61, 0.59);

      if (vElev < 8.0) {
        baseColor = mix(cShore, cLow, clamp(vElev / 8.0, 0.0, 1.0));
      } else if (hn < 0.16) {
        baseColor = mix(cLow, cMid, hn / 0.16);
      } else if (hn < 0.36) {
        baseColor = mix(cMid, cUpland, (hn - 0.16) / 0.20);
      } else if (hn < 0.62) {
        baseColor = mix(cUpland, cMoor, (hn - 0.36) / 0.26);
      } else {
        baseColor = mix(cMoor, cRock, clamp((hn - 0.62) / 0.30, 0.0, 1.0));
      }

      // Exposed rock on steeper Highland / Snowdonia / Lake District / Pennine faces
      baseColor = mix(baseColor, cRock, smoothstep(0.04, 0.28, slope) * smoothstep(35.0, 160.0, vElev) * 0.80);
      baseColor = mix(baseColor, cPeak, smoothstep(680.0, 1080.0, vElev) * 0.40);
    }

    // Stronger sun-side shading & valley contrast without raising the 7x exaggeration
    float ndl = max(0.0, dot(n, uSunDir));
    float shade = mix(0.46, 1.32, clamp(hillshade * 0.62 + (0.24 + ndl * 0.76) * 0.38, 0.0, 1.0));

    vec3 warmSun = vec3(1.06, 1.00, 0.90);
    vec3 coolShadow = vec3(0.86, 0.91, 0.95);
    vec3 lightTint = mix(coolShadow, warmSun, clamp(ndl * 1.15, 0.0, 1.0));
    vec3 col = baseColor * shade * lightTint;

    // Soft atmospheric perspective only far beyond the Isles
    float dist = length(cameraPosition - vWorldPos);
    float fogFactor = smoothstep(uFogStart, uFogEnd, dist) * 0.45;
    col = mix(col, uHorizonColor, fogFactor);

    gl_FragColor = vec4(col, 1.0);
  }
`;

// Underlying shallow-to-deep bathymetry seabed under Three.js Water (no cyan glow, soft shallow gradient, very faint foam)
const SEABED_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SEABED_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uCoastTex;
  uniform vec2 uDemHalfSize;
  uniform vec3 uHorizonColor;
  uniform float uFogStart;
  uniform float uFogEnd;

  varying vec3 vWorldPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.5);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  void main() {
    vec2 demUv = vec2(
      (vWorldPos.x + uDemHalfSize.x) / (uDemHalfSize.x * 2.0),
      1.0 - (vWorldPos.z + uDemHalfSize.y) / (uDemHalfSize.y * 2.0)
    );
    float inBounds = step(0.0, demUv.x) * step(demUv.x, 1.0) * step(0.0, demUv.y) * step(demUv.y, 1.0);
    float coast = mix(1.0, texture2D(uCoastTex, clamp(demUv, 0.0, 1.0)).r, inBounds);

    // Bright North Atlantic blue-teal (#2F6F86) -> narrower, crisper shallow coastal rim (#7FC0C4)
    vec3 deepCol = vec3(0.184, 0.435, 0.525);    // #2F6F86
    vec3 shallowCol = vec3(0.498, 0.753, 0.769); // #7FC0C4
    vec3 col = mix(shallowCol, deepCol, smoothstep(0.01, 0.14, coast));

    // Very faint shoreline foam whisper only
    float n = vnoise(vWorldPos.xz * 12.0);
    float faintFoam = (1.0 - smoothstep(0.004, 0.024, coast)) * smoothstep(0.58, 0.86, n) * 0.16;
    col = mix(col, vec3(0.95, 0.98, 0.99), faintFoam);

    float dist = length(cameraPosition - vWorldPos);
    float fogFactor = smoothstep(uFogStart, uFogEnd, dist);
    col = mix(col, uHorizonColor, fogFactor);

    gl_FragColor = vec4(col, 1.0);
  }
`;

function TerrainMesh({
  dem,
  meta,
  isMobile,
}: {
  dem: DecodedDem;
  meta: DemMeta;
  isMobile: boolean;
}) {
  const { size } = useThree();
  const reliefTexture = useMemo(() => {
    const tex = new THREE.Texture(dem.reliefImg);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return tex;
  }, [dem.reliefImg]);

  const geometry = useMemo(() => {
    const segW = isMobile ? 200 : 320;
    const segH = isMobile ? 260 : 416;
    const geom = new THREE.PlaneGeometry(meta.worldWidth, meta.worldDepth, segW, segH);
    geom.rotateX(-Math.PI / 2);

    const pos = geom.attributes.position as THREE.BufferAttribute;
    const count = pos.count;
    const regions = new Float32Array(count);
    const elevs = new Float32Array(count);

    const { width, height, heightsM, region } = dem;
    const cols = segW + 1;
    const rows = segH + 1;

    for (let r = 0; r < rows; r++) {
      const v = r / segH;
      const gy = Math.min(height - 1, Math.round(v * (height - 1)));
      for (let c = 0; c < cols; c++) {
        const u = c / segW;
        const gx = Math.min(width - 1, Math.round(u * (width - 1)));
        const vIdx = r * cols + c;
        const dIdx = gy * width + gx;
        const reg = region[dIdx];
        const elev = heightsM[dIdx];

        regions[vIdx] = reg === 1 ? 1.0 : reg === 2 ? 0.5 : 0.0;
        elevs[vIdx] = elev;

        if (reg === 0) {
          pos.setY(vIdx, -0.06);
        } else {
          pos.setY(vIdx, Math.max(0.012, elev * HEIGHT_SCALE + 0.01));
        }
      }
    }

    geom.setAttribute('aRegion', new THREE.BufferAttribute(regions, 1));
    geom.setAttribute('aElev', new THREE.BufferAttribute(elevs, 1));
    pos.needsUpdate = true;
    return geom;
  }, [dem, meta, isMobile]);

  const matRef = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(
    () => ({
      uReliefTex: { value: reliefTexture },
      uSunDir: { value: SUN_DIR.clone() },
      uHorizonColor: { value: new THREE.Color(HORIZON_COLOR) },
      uFogStart: { value: 36 },
      uFogEnd: { value: 64 },
    }),
    [reliefTexture]
  );

  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height);
    const d = computeFitDistance(meta.ukBounds, 35, aspect, POLAR_RAD);
    if (matRef.current) {
      matRef.current.uniforms.uFogStart.value = d + 12;
      matRef.current.uniforms.uFogEnd.value = d + 36;
    }
  }, [size.width, size.height, meta.ukBounds]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      reliefTexture.dispose();
    };
  }, [geometry, reliefTexture]);

  return (
    <mesh geometry={geometry}>
      <shaderMaterial
        ref={matRef}
        vertexShader={TERRAIN_VERTEX_SHADER}
        fragmentShader={TERRAIN_FRAGMENT_SHADER}
        uniforms={uniforms}
      />
    </mesh>
  );
}

function OfficialOcean({
  dem,
  meta,
  isMobile,
  isHidden,
}: {
  dem: DecodedDem;
  meta: DemMeta;
  isMobile: boolean;
  isHidden: boolean;
}) {
  const { size } = useThree();
  const seabedMatRef = useRef<THREE.ShaderMaterial>(null);
  const waterRef = useRef<Water | null>(null);
  const [waterObj, setWaterObj] = useState<Water | null>(null);

  const coastTexture = useMemo(() => {
    const tex = new THREE.Texture(dem.coastImg);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return tex;
  }, [dem.coastImg]);

  const seabedUniforms = useMemo(
    () => ({
      uCoastTex: { value: coastTexture },
      uDemHalfSize: { value: new THREE.Vector2(meta.worldWidth * 0.5, meta.worldDepth * 0.5) },
      uHorizonColor: { value: new THREE.Color(HORIZON_COLOR) },
      uFogStart: { value: 36 },
      uFogEnd: { value: 64 },
    }),
    [coastTexture, meta]
  );

  // Build official Three.js Water with MIT waternormals.jpg
  useEffect(() => {
    let cancelled = false;
    const loader = new THREE.TextureLoader();
    const tex = loader.load('/textures/waternormals.jpg', () => {
      if (cancelled) return;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.needsUpdate = true;

      const geo = new THREE.PlaneGeometry(140, 140);
      const w = new Water(geo, {
        textureWidth: isMobile ? 256 : 512,
        textureHeight: isMobile ? 256 : 512,
        waterNormals: tex,
        sunDirection: SUN_DIR.clone(),
        sunColor: 0xfff8ea,
        waterColor: 0x2f6f86,
        distortionScale: 0.38,
        alpha: 0.62, // lets the smooth #7FC0C4 shallow -> #2F6F86 deep seabed show softly beneath reflections
        fog: true,
      });
      w.rotation.x = -Math.PI / 2;
      w.position.y = 0;
      const mat = w.material as THREE.ShaderMaterial;
      // High frequency scale for fine subtle ripples with zero visible tiling
      mat.uniforms.size.value = 18.0;
      waterRef.current = w;
      setWaterObj(w);
    });

    return () => {
      cancelled = true;
      waterRef.current = null;
      tex.dispose();
    };
  }, [isMobile]);

  useEffect(() => {
    return () => {
      if (waterObj) {
        waterObj.geometry.dispose();
        (waterObj.material as THREE.Material).dispose();
      }
      coastTexture.dispose();
    };
  }, [waterObj, coastTexture]);

  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height);
    const d = computeFitDistance(meta.ukBounds, 35, aspect, POLAR_RAD);
    if (seabedMatRef.current) {
      seabedMatRef.current.uniforms.uFogStart.value = d + 12;
      seabedMatRef.current.uniforms.uFogEnd.value = d + 36;
    }
  }, [size.width, size.height, meta.ukBounds]);

  useFrame((state, delta) => {
    const w = waterRef.current;
    if (isHidden || !w) return;
    const mat = w.material as THREE.ShaderMaterial;
    mat.uniforms.time.value += Math.min(delta, 0.05) * 0.28;
    mat.uniforms.eye.value.copy(state.camera.position);
  });

  return (
    <group>
      {/* Smooth shallow (#7FC0C4) to deep (#2F6F86) seabed beneath reflective Three.js Water */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.015, 0]}>
        <planeGeometry args={[140, 140]} />
        <shaderMaterial
          ref={seabedMatRef}
          vertexShader={SEABED_VERTEX_SHADER}
          fragmentShader={SEABED_FRAGMENT_SHADER}
          uniforms={seabedUniforms}
        />
      </mesh>

      {waterObj && <primitive object={waterObj} />}
    </group>
  );
}

function CityLabelDots({
  visibleCities,
  onProject,
  isHidden,
}: {
  visibleCities: DemMeta['cities'];
  onProject: (projected: Array<{ name: string; x: number; y: number; visible: boolean }>) => void;
  isHidden: boolean;
}) {
  const projVec = useMemo(() => new THREE.Vector3(), []);

  useFrame((state) => {
    if (isHidden) return;
    const { width, height } = state.size;
    const out: Array<{ name: string; x: number; y: number; visible: boolean }> = [];
    for (const city of visibleCities) {
      const y = Math.max(0.03, city.elevM * HEIGHT_SCALE + 0.03);
      projVec.set(city.x, y + 0.04, city.z);
      projVec.project(state.camera);
      const inFront = projVec.z >= -1 && projVec.z <= 1;
      const sx = (projVec.x * 0.5 + 0.5) * width;
      const sy = (-projVec.y * 0.5 + 0.5) * height;
      const visible = inFront && sx >= -10 && sx <= width + 10 && sy >= -10 && sy <= height + 10;
      out.push({ name: city.name, x: sx, y: sy, visible });
    }
    onProject(out);
  });

  return (
    <group>
      {visibleCities.map((city) => {
        const y = Math.max(0.03, city.elevM * HEIGHT_SCALE + 0.03);
        return (
          <mesh key={city.name} position={[city.x, y, city.z]}>
            <sphereGeometry args={[0.068, 10, 10]} />
            <meshBasicMaterial color="#14232B" />
          </mesh>
        );
      })}
    </group>
  );
}

/**
 * Fit Great Britain (Cornwall & Kent to Shetland) and Northern Ireland tightly at ~85% of canvas height
 * on both desktop and mobile (Ireland may be partly cropped on narrow screens).
 */
function computeFitDistance(bounds: DemBounds, fovDeg: number, aspect: number, polarRad: number): number {
  const cx = (bounds.minX + bounds.maxX) * 0.5 + 0.28;
  const cz = (bounds.minZ + bounds.maxZ) * 0.5 - 0.18;
  const padX = 0.08;
  const padZ = 0.08;
  const corners = [
    [bounds.minX - padX, 0, bounds.minZ - padZ],
    [bounds.maxX + padX, 0, bounds.minZ - padZ],
    [bounds.minX - padX, 0.35, bounds.maxZ + padZ],
    [bounds.maxX + padX, 0.35, bounds.maxZ + padZ],
    [bounds.minX - padX, 0.35, bounds.minZ - padZ],
    [bounds.maxX + padX, 0, bounds.maxZ + padZ],
  ];

  const tanHalfV = Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));
  const tanHalfH = tanHalfV * Math.max(0.35, aspect);
  const sinP = Math.sin(polarRad);
  const cosP = Math.cos(polarRad);

  // Move camera a little closer and centre GB so less empty sea appears at the top
  const targetNdcX = 0.91;
  const targetNdcY = 0.91;

  let requiredDist = 11;
  for (const [wx, wy, wz] of corners) {
    const dx = wx - cx;
    const dy = wy;
    const dz = wz - cz;
    const depthOffset = dy * cosP + dz * sinP;
    const upOffset = Math.abs(dy * sinP - dz * cosP);
    const rightOffset = Math.abs(dx);

    const dForX = rightOffset / (targetNdcX * tanHalfH) + depthOffset;
    const dForY = upOffset / (targetNdcY * tanHalfV) + depthOffset;
    requiredDist = Math.max(requiredDist, dForX, dForY);
  }

  return Math.max(11, Math.min(44, requiredDist));
}

function CameraRigAndStats({
  bounds,
  fogRef,
  isHidden,
  flightActive,
  onFlightComplete,
}: {
  bounds: DemBounds;
  fogRef: React.RefObject<THREE.Fog | null>;
  isHidden: boolean;
  flightActive: boolean;
  onFlightComplete?: () => void;
}) {
  const { size, camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const draggingRef = useRef(false);
  const phaseRef = useRef(0);
  const framesRef = useRef(0);
  const elapsedRef = useRef(0);
  const didInitialFitRef = useRef(false);
  const flightTRef = useRef(0);
  const flightDoneRef = useRef(false);
  const flightStartPosRef = useRef(new THREE.Vector3());
  const flightStartTargetRef = useRef(new THREE.Vector3());
  const tmpPosRef = useRef(new THREE.Vector3());
  const tmpTargetRef = useRef(new THREE.Vector3());

  const baseTarget = useMemo(
    () =>
      new THREE.Vector3(
        (bounds.minX + bounds.maxX) * 0.5 + 0.28,
        0.06,
        (bounds.minZ + bounds.maxZ) * 0.5 - 0.18
      ),
    [bounds]
  );

  const aspect = size.width / Math.max(1, size.height);
  const fitDist = useMemo(() => computeFitDistance(bounds, 35, aspect, POLAR_RAD), [bounds, aspect]);

  useEffect(() => {
    if (flightActive) {
      flightTRef.current = 0;
      flightDoneRef.current = false;
      flightStartPosRef.current.copy(camera.position);
      if (controlsRef.current) {
        flightStartTargetRef.current.copy(controlsRef.current.target);
      } else {
        flightStartTargetRef.current.copy(baseTarget);
      }
    }
  }, [flightActive, camera, baseTarget]);

  useEffect(() => {
    if (flightActive) return;
    const cam = camera;
    const hDist = Math.sin(POLAR_RAD) * fitDist;
    const vDist = Math.cos(POLAR_RAD) * fitDist;
    cam.position.set(baseTarget.x, baseTarget.y + vDist, baseTarget.z + hDist);
    if (controlsRef.current) {
      controlsRef.current.target.copy(baseTarget);
      controlsRef.current.update();
    } else {
      cam.lookAt(baseTarget);
    }
    if (fogRef.current) {
      fogRef.current.near = fitDist + 12;
      fogRef.current.far = fitDist + 36;
    }
    didInitialFitRef.current = true;
  }, [fitDist, baseTarget, camera, fogRef, flightActive]);

  useFrame((state, delta) => {
    if (isHidden) return;
    const dt = Math.min(delta, 0.05);

    framesRef.current++;
    elapsedRef.current += delta;
    if (elapsedRef.current >= 0.5) {
      const fps = Math.round(framesRef.current / elapsedRef.current);
      (window as unknown as { __DIORAMA_FPS__?: number }).__DIORAMA_FPS__ = fps;
      framesRef.current = 0;
      elapsedRef.current = 0;
    }

    if (flightActive && !flightDoneRef.current) {
      // 3.2-second skippable tour opening sweep: south-east England -> Pennines/NI/Highlands -> top-down handover
      flightTRef.current = Math.min(1, flightTRef.current + dt / 3.2);
      const t = flightTRef.current;
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

      const p0 = flightStartPosRef.current;
      const p1 = new THREE.Vector3(baseTarget.x + 3.8, 7.2, baseTarget.z + 10.2);
      const p2 = new THREE.Vector3(baseTarget.x - 1.8, 9.6, baseTarget.z - 0.6);
      const p3 = new THREE.Vector3(baseTarget.x, fitDist * 0.96, baseTarget.z + fitDist * 0.14);

      const t0 = flightStartTargetRef.current;
      const t1 = new THREE.Vector3(baseTarget.x + 1.2, 0.1, baseTarget.z + 2.8);
      const t2 = new THREE.Vector3(baseTarget.x - 0.6, 0.1, baseTarget.z - 2.2);
      const t3 = baseTarget.clone();

      const pos = tmpPosRef.current;
      const tgt = tmpTargetRef.current;
      if (ease < 0.35) {
        const s = ease / 0.35;
        pos.lerpVectors(p0, p1, s);
        tgt.lerpVectors(t0, t1, s);
      } else if (ease < 0.72) {
        const s = (ease - 0.35) / 0.37;
        pos.lerpVectors(p1, p2, s);
        tgt.lerpVectors(t1, t2, s);
      } else {
        const s = (ease - 0.72) / 0.28;
        pos.lerpVectors(p2, p3, s);
        tgt.lerpVectors(t2, t3, s);
      }

      state.camera.position.copy(pos);
      if (controlsRef.current) {
        controlsRef.current.target.copy(tgt);
        controlsRef.current.update();
      } else {
        state.camera.lookAt(tgt);
      }

      if (t >= 1) {
        flightDoneRef.current = true;
        onFlightComplete?.();
      }
      return;
    }

    if (!draggingRef.current && controlsRef.current && didInitialFitRef.current) {
      phaseRef.current += dt * 0.14;
      const driftAzimuth = Math.sin(phaseRef.current) * 0.14;
      const hDist = Math.sin(POLAR_RAD) * fitDist;
      const vDist = Math.cos(POLAR_RAD) * fitDist;
      const cam = state.camera;
      const targetX = baseTarget.x + Math.sin(driftAzimuth) * hDist;
      const targetZ = baseTarget.z + Math.cos(driftAzimuth) * hDist;
      cam.position.set(
        THREE.MathUtils.lerp(cam.position.x, targetX, dt * 1.4),
        THREE.MathUtils.lerp(cam.position.y, baseTarget.y + vDist, dt * 1.4),
        THREE.MathUtils.lerp(cam.position.z, targetZ, dt * 1.4)
      );
      controlsRef.current.target.lerp(baseTarget, dt * 2.0);
      controlsRef.current.update();
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enabled={!flightActive}
      enablePan={false}
      enableDamping
      dampingFactor={0.07}
      minDistance={10}
      maxDistance={Math.max(38, fitDist * 1.45)}
      minPolarAngle={Math.PI * 0.14}
      maxPolarAngle={Math.PI * 0.42}
      minAzimuthAngle={-Math.PI * 0.35}
      maxAzimuthAngle={Math.PI * 0.35}
      target={[baseTarget.x, baseTarget.y, baseTarget.z]}
      onStart={() => {
        draggingRef.current = true;
      }}
      onEnd={() => {
        draggingRef.current = false;
      }}
    />
  );
}

export default function StartDiorama3D({
  dem,
  meta,
  isMobile,
  flightActive = false,
  onFlightComplete,
}: {
  dem: DecodedDem;
  meta: DemMeta;
  isMobile: boolean;
  flightActive?: boolean;
  onFlightComplete?: () => void;
}) {
  const [isHidden, setIsHidden] = useState(
    () => typeof document !== 'undefined' && document.visibilityState === 'hidden'
  );

  useEffect(() => {
    const onVis = () => {
      setIsHidden(document.visibilityState === 'hidden');
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const fogRef = useRef<THREE.Fog | null>(null);
  const labelRefs = useRef<Record<string, HTMLSpanElement | null>>({});
  const visibleCities = useMemo(
    () =>
      isMobile
        ? meta.cities.filter((c) => ['London', 'Edinburgh', 'Belfast', 'Cardiff'].includes(c.name))
        : meta.cities,
    [meta.cities, isMobile]
  );

  const handleProjectLabels = useMemo(
    () => (projected: Array<{ name: string; x: number; y: number; visible: boolean }>) => {
      const liftPx: Record<string, number> = {
        Edinburgh: 22,
        Cardiff: isMobile ? 27 : 7,
      };
      for (const p of projected) {
        const el = labelRefs.current[p.name];
        if (!el) continue;
        const dy = liftPx[p.name] ?? 7;
        el.style.opacity = p.visible ? '1' : '0';
        el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${(p.y - dy).toFixed(1)}px, 0) translate(-50%, -100%)`;
      }
    },
    [isMobile]
  );

  return (
    <div className="relative h-full w-full">
      <Canvas
        dpr={[1, 1.5]}
        frameloop={isHidden ? 'demand' : 'always'}
        camera={{
          position: [1.0, 22, 15],
          fov: 35,
          near: 0.2,
          far: 180,
        }}
        gl={{
          antialias: true,
          powerPreference: 'default',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.05,
        }}
        aria-label="3D elevation diorama of Great Britain, Northern Ireland and Ireland"
      >
        <color attach="background" args={[HORIZON_COLOR]} />
        <fog ref={fogRef} attach="fog" args={[HORIZON_COLOR, 36, 66]} />

        <TerrainMesh dem={dem} meta={meta} isMobile={isMobile} />
        <OfficialOcean dem={dem} meta={meta} isMobile={isMobile} isHidden={isHidden} />
        <CityLabelDots visibleCities={visibleCities} onProject={handleProjectLabels} isHidden={isHidden} />
        <CameraRigAndStats
          bounds={meta.ukBounds}
          fogRef={fogRef}
          isHidden={isHidden}
          flightActive={flightActive}
          onFlightComplete={onFlightComplete}
        />
      </Canvas>

      {/* Screen-space projected city labels directly above each marker dot */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {visibleCities.map((city) => (
          <span
            key={city.name}
            ref={(el) => {
              labelRefs.current[city.name] = el;
            }}
            style={{ opacity: 0 }}
            className="absolute left-0 top-0 whitespace-nowrap rounded border border-[#14232B]/20 bg-white/95 px-1.5 py-0.5 font-sans text-[10px] font-medium leading-none text-[#14232B] shadow-sm will-change-transform"
          >
            {city.name}
          </span>
        ))}
      </div>
    </div>
  );
}
