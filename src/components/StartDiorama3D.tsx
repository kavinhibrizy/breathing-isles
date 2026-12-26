'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { DecodedDem, DemBounds, DemMeta } from '../lib/demCodec';

// 7x vertical exaggeration: 1185.9m peak -> ~0.37 world units (stated in UI note)
const HEIGHT_SCALE = 0.000315;
const SUN_DIR = new THREE.Vector3(-0.62, 0.42, 0.66).normalize();
const HORIZON_COLOR = '#ECF2F5';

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
    // Discard pure sea pixels cleanly so coastline sits crisply on the ocean plane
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
      vec3 irLow = vec3(0.70, 0.72, 0.73);
      vec3 irHigh = vec3(0.56, 0.58, 0.60);
      baseColor = mix(irLow, irHigh, smoothstep(0.0, 0.85, hn));
      baseColor = mix(baseColor, vec3(0.49, 0.51, 0.53), smoothstep(0.08, 0.35, slope));
    } else {
      // Natural British Isles height + slope colours
      float hn = clamp(vElev / 920.0, 0.0, 1.0);
      vec3 cShore = vec3(0.56, 0.63, 0.45);
      vec3 cLow = vec3(0.42, 0.56, 0.32);
      vec3 cMid = vec3(0.47, 0.55, 0.34);
      vec3 cUpland = vec3(0.52, 0.51, 0.36);
      vec3 cMoor = vec3(0.47, 0.43, 0.34);
      vec3 cRock = vec3(0.43, 0.41, 0.39);
      vec3 cPeak = vec3(0.59, 0.58, 0.56);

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
      baseColor = mix(baseColor, cRock, smoothstep(0.04, 0.28, slope) * smoothstep(35.0, 160.0, vElev) * 0.85);
      baseColor = mix(baseColor, cPeak, smoothstep(680.0, 1080.0, vElev) * 0.42);
    }

    // Combine real-time directional diffuse (normal map) with baked multi-azimuth hillshade
    float ndl = max(0.0, dot(n, uSunDir));
    float shade = mix(0.52, 1.18, clamp(hillshade * 0.62 + (0.28 + ndl * 0.72) * 0.38, 0.0, 1.0));

    // Gentle sky ambient cool-warm split
    vec3 warmSun = vec3(1.04, 0.99, 0.91);
    vec3 coolShadow = vec3(0.84, 0.90, 0.94);
    vec3 lightTint = mix(coolShadow, warmSun, clamp(ndl * 1.15, 0.0, 1.0));
    vec3 col = baseColor * shade * lightTint;

    // Very soft atmospheric perspective far beyond the Isles toward the light horizon
    float dist = length(cameraPosition - vWorldPos);
    float fogFactor = smoothstep(uFogStart, uFogEnd, dist) * 0.45;
    col = mix(col, uHorizonColor, fogFactor);

    gl_FragColor = vec4(col, 1.0);
  }
`;

const OCEAN_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform int uWaveCount;
  varying vec3 vWorldPos;
  varying vec3 vWaveNormal;

  vec3 gerstnerWave(vec4 wave, vec3 p, inout vec3 tangent, inout vec3 binormal) {
    float steepness = wave.z;
    float wavelength = wave.w;
    float k = 6.2831853 / wavelength;
    float c = sqrt(9.8 / k);
    vec2 d = normalize(wave.xy);
    float f = k * (dot(d, p.xz) - c * uTime * 0.45);
    float a = steepness / k;

    tangent += vec3(
      -d.x * d.x * (steepness * sin(f)),
      d.x * (steepness * cos(f)),
      -d.x * d.y * (steepness * sin(f))
    );
    binormal += vec3(
      -d.x * d.y * (steepness * sin(f)),
      d.y * (steepness * cos(f)),
      -d.y * d.y * (steepness * sin(f))
    );
    return vec3(d.x * (a * cos(f)), a * sin(f), d.y * (a * cos(f)));
  }

  void main() {
    vec3 p = position;
    vec3 tangent = vec3(1.0, 0.0, 0.0);
    vec3 binormal = vec3(0.0, 0.0, 1.0);

    vec3 offset = vec3(0.0);
    offset += gerstnerWave(vec4(0.86, 0.51, 0.036, 3.2), p, tangent, binormal);
    offset += gerstnerWave(vec4(-0.45, 0.89, 0.028, 1.9), p, tangent, binormal);
    if (uWaveCount >= 3) {
      offset += gerstnerWave(vec4(0.28, -0.96, 0.020, 1.25), p, tangent, binormal);
    }
    if (uWaveCount >= 4) {
      offset += gerstnerWave(vec4(-0.91, -0.41, 0.014, 0.82), p, tangent, binormal);
    }

    p += offset;
    vec3 normal = normalize(cross(binormal, tangent));
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vWorldPos = wp.xyz;
    vWaveNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const OCEAN_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform sampler2D uCoastTex;
  uniform vec2 uDemHalfSize;
  uniform vec3 uSunDir;
  uniform vec3 uHorizonColor;
  uniform float uFogStart;
  uniform float uFogEnd;

  varying vec3 vWorldPos;
  varying vec3 vWaveNormal;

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

  // Two-scale analytical wave normal perturbation so rolling swells read unmistakably in a still frame
  vec2 waveSlopeAt(vec2 xz, float t, float camDist) {
    float farDamp = 1.0 - smoothstep(22.0, 75.0, camDist);

    // Primary coherent Atlantic swell bands (broad enough to read across the full-UK framing)
    float w1 = cos(dot(xz, vec2(1.05, 0.62)) - t * 0.85) * 0.42;
    float w2 = cos(dot(xz, vec2(0.58, 1.28)) - t * 1.05) * 0.30;
    float w3 = cos(dot(xz, vec2(-0.78, 1.52)) - t * 0.92) * 0.20;
    vec2 gradMed =
      vec2(1.05, 0.62) * w1 +
      vec2(0.58, 1.28) * w2 +
      vec2(-0.78, 1.52) * w3;

    // Fine wind-chop ripple band (scaled down smoothly with distance)
    float f1 = cos(dot(xz, vec2(3.4, 2.0)) - t * 1.45) * 0.14;
    float f2 = cos(dot(xz, vec2(-2.7, 4.1)) - t * 1.25) * 0.11;
    float f3 = cos(dot(xz, vec2(4.9, -2.6)) + t * 1.68) * 0.08;
    vec2 gradFine =
      (vec2(3.4, 2.0) * f1 +
       vec2(-2.7, 4.1) * f2 +
       vec2(4.9, -2.6) * f3) * (0.40 + 0.60 * farDamp);

    return (gradMed * 0.45 + gradFine * 0.18);
  }

  void main() {
    vec2 demUv = vec2(
      (vWorldPos.x + uDemHalfSize.x) / (uDemHalfSize.x * 2.0),
      1.0 - (vWorldPos.z + uDemHalfSize.y) / (uDemHalfSize.y * 2.0)
    );
    float inBounds = step(0.0, demUv.x) * step(demUv.x, 1.0) * step(0.0, demUv.y) * step(demUv.y, 1.0);
    float coast = mix(1.0, texture2D(uCoastTex, clamp(demUv, 0.0, 1.0)).r, inBounds);

    float camDist = length(cameraPosition - vWorldPos);
    vec2 slope = waveSlopeAt(vWorldPos.xz, uTime, camDist);
    // Scale wave normal strength smoothly to camera distance
    float normalBoost = mix(0.85, 1.25, smoothstep(14.0, 42.0, camDist));
    vec3 N = normalize(vec3(-slope.x * normalBoost, 1.0, -slope.y * normalBoost) + (vWaveNormal - vec3(0.0, 1.0, 0.0)) * 0.6);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 H = normalize(uSunDir + V);

    // Rich darker deep Atlantic/North Sea fading up to shallow coastal teal
    vec3 deepWater = vec3(0.042, 0.148, 0.238);
    vec3 midWater = vec3(0.088, 0.268, 0.372);
    vec3 shallowWater = vec3(0.185, 0.475, 0.540);
    vec3 waterCol = mix(midWater, deepWater, smoothstep(0.06, 0.48, coast));
    waterCol = mix(shallowWater, waterCol, smoothstep(0.0, 0.12, coast));

    // Distinct crest/trough shading from low sun so waves are unmistakably visible in still frames
    float waveLight = dot(N, uSunDir);
    waterCol *= mix(0.62, 1.56, smoothstep(0.16, 0.68, waveLight));

    // Fresnel soft sky reflection (matching light horizon)
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);
    waterCol = mix(waterCol, uHorizonColor * 0.96, fresnel * 0.30);

    // Warm low-sun specular glints across lit wave faces
    float specBroad = pow(max(dot(N, H), 0.0), 16.0) * 0.28;
    float specSharp = pow(max(dot(N, H), 0.0), 96.0) * 0.90;
    waterCol += vec3(1.0, 0.96, 0.86) * (specBroad + specSharp);

    // Thin, broken, gently animated coastal foam (no solid pale halo)
    float foamNoiseA = vnoise(vWorldPos.xz * 7.8 + vec2(uTime * 0.16, -uTime * 0.12));
    float foamNoiseB = vnoise(vWorldPos.xz * 16.5 - vec2(uTime * 0.22, uTime * 0.11));
    float foamBreak = foamNoiseA * 0.58 + foamNoiseB * 0.42;
    float pulse = 0.008 * sin(uTime * 1.2 + vWorldPos.x * 2.1 + vWorldPos.z * 1.7);
    float innerEdge = (1.0 - smoothstep(0.005, 0.040 + pulse, coast)) * smoothstep(0.56, 0.78, foamBreak);
    float thinLine = (1.0 - smoothstep(0.0, 0.020, abs(coast - (0.040 + pulse)))) * smoothstep(0.64, 0.86, foamBreak) * 0.55;
    float foam = clamp(innerEdge * 0.92 + thinLine, 0.0, 0.85);
    waterCol = mix(waterCol, vec3(0.95, 0.98, 0.99), foam);

    // Light horizon blend only far past the Isles (no fog wash over GB/NI, no dark band)
    float fogFactor = smoothstep(uFogStart, uFogEnd, camDist);
    waterCol = mix(waterCol, uHorizonColor, fogFactor);

    gl_FragColor = vec4(waterCol, 1.0);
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
  const { size, camera } = useThree();
  const baseDistRef = useRef(28);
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
          // Slight lift above sea-level Gerstner troughs so coastline doesn't flicker
          pos.setY(vIdx, Math.max(0.015, elev * HEIGHT_SCALE + 0.012));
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

  // Keep fog distance safely past the fitted camera distance so UK & NI never wash out
  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height);
    const d = computeFitDistance(meta.ukBounds, 35, aspect, 0.62);
    baseDistRef.current = d;
    if (matRef.current) {
      matRef.current.uniforms.uFogStart.value = d + 10;
      matRef.current.uniforms.uFogEnd.value = d + 34;
    }
  }, [size.width, size.height, meta.ukBounds, camera]);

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

function OceanPlane({
  dem,
  meta,
  waveCount,
  isHidden,
}: {
  dem: DecodedDem;
  meta: DemMeta;
  waveCount: number;
  isHidden: boolean;
}) {
  const { size } = useThree();
  const matRef = useRef<THREE.ShaderMaterial>(null);

  const coastTexture = useMemo(() => {
    const tex = new THREE.Texture(dem.coastImg);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return tex;
  }, [dem.coastImg]);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uWaveCount: { value: waveCount },
      uCoastTex: { value: coastTexture },
      uDemHalfSize: { value: new THREE.Vector2(meta.worldWidth * 0.5, meta.worldDepth * 0.5) },
      uSunDir: { value: SUN_DIR.clone() },
      uHorizonColor: { value: new THREE.Color(HORIZON_COLOR) },
      uFogStart: { value: 38 },
      uFogEnd: { value: 64 },
    }),
    [coastTexture, meta, waveCount]
  );

  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height);
    const d = computeFitDistance(meta.ukBounds, 35, aspect, 0.62);
    if (matRef.current) {
      matRef.current.uniforms.uFogStart.value = d + 11;
      matRef.current.uniforms.uFogEnd.value = d + 34;
    }
  }, [size.width, size.height, meta.ukBounds]);

  useEffect(() => {
    if (matRef.current) {
      matRef.current.uniforms.uWaveCount.value = waveCount;
    }
  }, [waveCount]);

  useEffect(() => {
    return () => {
      coastTexture.dispose();
    };
  }, [coastTexture]);

  useFrame((_, delta) => {
    if (isHidden || !matRef.current) return;
    matRef.current.uniforms.uTime.value += Math.min(delta, 0.05);
  });

  const segs = waveCount <= 2 ? 84 : 132;
  const oceanGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(120, 120, segs, segs);
    g.rotateX(-Math.PI / 2); // Orient natively into world XZ plane so Gerstner Y waves push upward!
    return g;
  }, [segs]);

  useEffect(() => {
    return () => {
      oceanGeo.dispose();
    };
  }, [oceanGeo]);

  return (
    <mesh geometry={oceanGeo} position={[0, 0, 0]}>
      <shaderMaterial
        ref={matRef}
        vertexShader={OCEAN_VERTEX_SHADER}
        fragmentShader={OCEAN_FRAGMENT_SHADER}
        uniforms={uniforms}
      />
    </mesh>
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
      // Zero lateral offset: every label sits dead-centre directly above its own dot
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
 * Compute camera distance so the entire UK bounding box (Cornwall & Kent to Shetland + NI)
 * fits comfortably within NDC margins for any viewport aspect ratio (1440x900, 1024x940, 390x844).
 */
function computeFitDistance(bounds: DemBounds, fovDeg: number, aspect: number, polarRad: number): number {
  const cx = (bounds.minX + bounds.maxX) * 0.5;
  const cz = (bounds.minZ + bounds.maxZ) * 0.5;
  const padX = 0.55;
  const padZ = 0.65;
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

  // Camera sits along (0, cosP, sinP) looking toward target (cx, 0, cz)
  // Camera basis: right=(1,0,0), forward=(0,-cosP,-sinP), up=(0,sinP,-cosP)
  const targetNdcX = 0.86;
  const targetNdcY = 0.82;

  let requiredDist = 14;
  for (const [wx, wy, wz] of corners) {
    const dx = wx - cx;
    const dy = wy;
    const dz = wz - cz;
    const depthOffset = dy * cosP + dz * sinP; // positive = closer to camera
    const upOffset = Math.abs(dy * sinP - dz * cosP);
    const rightOffset = Math.abs(dx);

    const dForX = rightOffset / (targetNdcX * tanHalfH) + depthOffset;
    const dForY = upOffset / (targetNdcY * tanHalfV) + depthOffset;
    requiredDist = Math.max(requiredDist, dForX, dForY);
  }

  return Math.max(12, Math.min(48, requiredDist));
}

function CameraRigAndStats({
  bounds,
  isHidden,
}: {
  bounds: DemBounds;
  isHidden: boolean;
}) {
  const { size, camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const draggingRef = useRef(false);
  const phaseRef = useRef(0);
  const framesRef = useRef(0);
  const elapsedRef = useRef(0);
  const didInitialFitRef = useRef(false);

  const baseTarget = useMemo(
    () => new THREE.Vector3((bounds.minX + bounds.maxX) * 0.5, 0.08, (bounds.minZ + bounds.maxZ) * 0.5),
    [bounds]
  );

  const aspect = size.width / Math.max(1, size.height);
  const polarRad = 0.62; // ~35.5° tilt from vertical — regal aerial chart angle showing all coasts clearly
  const fitDist = useMemo(() => computeFitDistance(bounds, 35, aspect, polarRad), [bounds, aspect]);

  // Snap camera immediately on mount and whenever viewport aspect changes significantly
  useEffect(() => {
    const cam = camera;
    const hDist = Math.sin(polarRad) * fitDist;
    const vDist = Math.cos(polarRad) * fitDist;
    cam.position.set(baseTarget.x, baseTarget.y + vDist, baseTarget.z + hDist);
    if (controlsRef.current) {
      controlsRef.current.target.copy(baseTarget);
      controlsRef.current.update();
    } else {
      cam.lookAt(baseTarget);
    }
    didInitialFitRef.current = true;
  }, [fitDist, baseTarget, camera]);

  useFrame((state, delta) => {
    if (isHidden) return;
    const dt = Math.min(delta, 0.05);

    // Measure rolling FPS for verification
    framesRef.current++;
    elapsedRef.current += delta;
    if (elapsedRef.current >= 0.5) {
      const fps = Math.round(framesRef.current / elapsedRef.current);
      (window as unknown as { __DIORAMA_FPS__?: number }).__DIORAMA_FPS__ = fps;
      framesRef.current = 0;
      elapsedRef.current = 0;
    }

    // Gentle calm camera drift keeping full UK bounding box framed at all times
    if (!draggingRef.current && controlsRef.current && didInitialFitRef.current) {
      phaseRef.current += dt * 0.14;
      const driftAzimuth = Math.sin(phaseRef.current) * 0.16;
      const hDist = Math.sin(polarRad) * fitDist;
      const vDist = Math.cos(polarRad) * fitDist;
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
      enablePan={false}
      enableDamping
      dampingFactor={0.07}
      minDistance={10}
      maxDistance={Math.max(40, fitDist * 1.45)}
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
}: {
  dem: DecodedDem;
  meta: DemMeta;
  isMobile: boolean;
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

  const waveCount = isMobile ? 2 : 4;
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
      // Stagger purely vertically (never laterally) where close city pairs could touch
      const liftPx: Record<string, number> = {
        Edinburgh: 22,
        Cardiff: isMobile ? 22 : 7,
      };
      for (const p of projected) {
        const el = labelRefs.current[p.name];
        if (!el) continue;
        const dy = liftPx[p.name] ?? 7;
        el.style.opacity = p.visible ? '1' : '0';
        // Dead-centre directly above the black city marker dot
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
          position: [1.0, 22, 16],
          fov: 35,
          near: 0.2,
          far: 160,
        }}
        gl={{
          antialias: true,
          powerPreference: 'default',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.04,
        }}
        aria-label="3D elevation diorama of Great Britain, Northern Ireland and Ireland"
      >
        <color attach="background" args={[HORIZON_COLOR]} />

        <TerrainMesh dem={dem} meta={meta} isMobile={isMobile} />
        <OceanPlane dem={dem} meta={meta} waveCount={waveCount} isHidden={isHidden} />
        <CityLabelDots visibleCities={visibleCities} onProject={handleProjectLabels} isHidden={isHidden} />
        <CameraRigAndStats bounds={meta.ukBounds} isHidden={isHidden} />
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
