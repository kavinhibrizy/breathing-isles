'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { DecodedDem, DemMeta } from '../lib/demCodec';

// Height scale: 1185.9m peak -> ~0.64 world units (moderate 12x vertical exaggeration, stated in UI)
const HEIGHT_SCALE = 0.00054;
const SUN_DIR = new THREE.Vector3(-0.62, 0.42, 0.66).normalize();

const CITY_LABEL_OFFSETS: Record<string, [number, number, number]> = {
  London: [0.35, 0.16, 0.12],
  Manchester: [0.05, 0.16, -0.05],
  Birmingham: [0.22, 0.16, 0.12],
  Edinburgh: [0.68, 0.16, -0.22],
  Glasgow: [-0.62, 0.16, 0.14],
  Cardiff: [-0.36, 0.16, 0.16],
  Belfast: [-0.52, 0.16, -0.08],
};

const OCEAN_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform int uWaveCount;
  varying vec3 vWorldPos;
  varying vec3 vWaveNormal;
  varying vec2 vCoastUv;

  vec3 gerstnerWave(vec4 wave, vec3 p, inout vec3 tangent, inout vec3 binormal) {
    float steepness = wave.z;
    float wavelength = wave.w;
    float k = 6.2831853 / wavelength;
    float c = sqrt(9.8 / k);
    vec2 d = normalize(wave.xy);
    float f = k * (dot(d, p.xz) - c * uTime * 0.42);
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

    // Calm layered Gerstner swells (fewer waves on mobile via uWaveCount)
    vec3 offset = vec3(0.0);
    offset += gerstnerWave(vec4(0.85, 0.52, 0.028, 3.8), p, tangent, binormal);
    offset += gerstnerWave(vec4(-0.42, 0.90, 0.022, 2.3), p, tangent, binormal);
    if (uWaveCount >= 3) {
      offset += gerstnerWave(vec4(0.32, -0.94, 0.016, 1.5), p, tangent, binormal);
    }
    if (uWaveCount >= 4) {
      offset += gerstnerWave(vec4(-0.92, -0.38, 0.012, 0.95), p, tangent, binormal);
    }

    p += offset;
    vec3 normal = normalize(cross(binormal, tangent));
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vWorldPos = wp.xyz;
    vWaveNormal = normalize(mat3(modelMatrix) * normal);
    vCoastUv = uv;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const OCEAN_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform sampler2D uCoastTex;
  uniform vec2 uDemHalfSize;
  uniform vec3 uSunDir;
  uniform vec3 uSkyColor;

  varying vec3 vWorldPos;
  varying vec3 vWaveNormal;
  varying vec2 vCoastUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  void main() {
    // Map ocean plane world XZ into DEM coastline distance texture UV
    vec2 demUv = vec2(
      (vWorldPos.x + uDemHalfSize.x) / (uDemHalfSize.x * 2.0),
      1.0 - (vWorldPos.z + uDemHalfSize.y) / (uDemHalfSize.y * 2.0)
    );

    float inDem = step(0.0, demUv.x) * step(demUv.x, 1.0) * step(0.0, demUv.y) * step(demUv.y, 1.0);
    float rawDist = mix(1.0, texture2D(uCoastTex, clamp(demUv, 0.0, 1.0)).r, inDem);

    // Shallow teal to calm deep blue gradient
    vec3 shallowCol = vec3(0.32, 0.65, 0.68);
    vec3 midCol = vec3(0.18, 0.45, 0.56);
    vec3 deepCol = vec3(0.11, 0.28, 0.42);
    vec3 waterCol = mix(shallowCol, midCol, smoothstep(0.04, 0.42, rawDist));
    waterCol = mix(waterCol, deepCol, smoothstep(0.35, 0.95, rawDist));

    // View & Fresnel sky reflection
    vec3 N = normalize(vWaveNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);
    waterCol = mix(waterCol, uSkyColor * 0.95, fresnel * 0.52);

    // Soft diffuse shading from low afternoon sun
    float diff = max(dot(N, uSunDir), 0.0);
    waterCol *= (0.76 + 0.30 * diff);

    // Gentle low-sun glints
    vec3 H = normalize(uSunDir + V);
    float spec = pow(max(dot(N, H), 0.0), 180.0);
    float broadSpec = pow(max(dot(N, H), 0.0), 28.0);
    waterCol += vec3(1.0, 0.95, 0.85) * (spec * 0.68 + broadSpec * 0.11);

    // Subtle animated coastal foam hugging the shoreline
    float ripple = sin(rawDist * 68.0 - uTime * 1.4 + vWorldPos.x * 0.8 + vWorldPos.z * 0.6) * 0.5 + 0.5;
    float shoreBand = 1.0 - smoothstep(0.005, 0.075, rawDist);
    float secondaryBand = (1.0 - smoothstep(0.035, 0.125, rawDist)) * smoothstep(0.015, 0.055, rawDist) * ripple * 0.42;
    float micro = hash21(floor(vWorldPos.xz * 7.5)) * 0.15;
    float foam = clamp((shoreBand * (0.55 + 0.35 * ripple) + secondaryBand) - micro * 0.4, 0.0, 0.85) * inDem;
    waterCol = mix(waterCol, vec3(0.93, 0.96, 0.97), foam * 0.78);

    // Feather far ocean plane gently into the pale coastal horizon
    float edgeDist = length(vWorldPos.xz);
    float horizonFade = smoothstep(13.5, 29.0, edgeDist);
    waterCol = mix(waterCol, uSkyColor, horizonFade);

    gl_FragColor = vec4(waterCol, 1.0);
  }
`;

function smoothLandHeights(
  heightsM: Float32Array,
  region: Uint8Array,
  width: number,
  height: number,
  passes = 2
): Float32Array {
  let cur = Float32Array.from(heightsM);
  let next = new Float32Array(cur.length);

  for (let pass = 0; pass < passes; pass++) {
    for (let z = 0; z < height; z++) {
      for (let x = 0; x < width; x++) {
        const idx = z * width + x;
        if (region[idx] === 0) {
          next[idx] = 0;
          continue;
        }
        let sum = cur[idx] * 4;
        let w = 4;
        for (let dz = -1; dz <= 1; dz++) {
          const nz = z + dz;
          if (nz < 0 || nz >= height) continue;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dz === 0) continue;
            const nx = x + dx;
            if (nx < 0 || nx >= width) continue;
            const nIdx = nz * width + nx;
            if (region[nIdx] === 0) continue;
            const weight = dx === 0 || dz === 0 ? 2 : 1;
            sum += cur[nIdx] * weight;
            w += weight;
          }
        }
        next[idx] = sum / w;
      }
    }
    const tmp = cur;
    cur = next;
    next = tmp;
  }
  return cur;
}

function TerrainMesh({
  dem,
  meta,
  castShadows,
}: {
  dem: DecodedDem;
  meta: DemMeta;
  castShadows: boolean;
}) {
  const geometry = useMemo(() => {
    const { width, height, heightsM, region } = dem;
    const smoothH = smoothLandHeights(heightsM, region, width, height, 2);
    const geom = new THREE.PlaneGeometry(meta.worldWidth, meta.worldDepth, width - 1, height - 1);
    geom.rotateX(-Math.PI / 2);

    const pos = geom.attributes.position as THREE.BufferAttribute;
    const count = pos.count;

    // 1. Displace vertex heights directly from smoothed Copernicus DEM GLO-30
    for (let i = 0; i < count; i++) {
      const reg = region[i];
      if (reg === 0) {
        pos.setY(i, -0.09);
      } else {
        const h = Math.max(0.018, smoothH[i] * HEIGHT_SCALE + 0.022);
        pos.setY(i, h);
      }
    }

    // 2. Compute vertex normals for real slope-based colouring
    geom.computeVertexNormals();
    const norm = geom.attributes.normal as THREE.BufferAttribute;
    const colors = new Float32Array(count * 3);

    const cShore = new THREE.Color('#9BAE84');
    const cLowGreen = new THREE.Color('#6D965C');
    const cMidGreen = new THREE.Color('#809F60');
    const cUpland = new THREE.Color('#999661');
    const cMoor = new THREE.Color('#8A795E');
    const cRock = new THREE.Color('#77756D');
    const cPeak = new THREE.Color('#A8AAA3');
    const cIreLow = new THREE.Color('#C4CACD');
    const cIreHigh = new THREE.Color('#98A0A6');
    const cSeaBed = new THREE.Color('#477884');
    const tmp = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const reg = region[i];
      if (reg === 0) {
        tmp.copy(cSeaBed);
      } else if (reg === 2) {
        // Republic of Ireland & Isle of Man in muted grey
        const hn = Math.min(1, smoothH[i] / 720);
        tmp.copy(cIreLow).lerp(cIreHigh, hn);
        const slope = 1 - Math.max(0, norm.getY(i));
        if (slope > 0.08) {
          tmp.lerp(cIreHigh, Math.min(0.6, (slope - 0.08) * 3.0));
        }
      } else {
        const elev = smoothH[i];
        const hn = Math.min(1, elev / 920);
        const slope = 1 - Math.max(0, norm.getY(i));

        if (elev < 6) {
          tmp.copy(cShore).lerp(cLowGreen, elev / 6);
        } else if (hn < 0.2) {
          tmp.copy(cLowGreen).lerp(cMidGreen, hn / 0.2);
        } else if (hn < 0.42) {
          tmp.copy(cMidGreen).lerp(cUpland, (hn - 0.2) / 0.22);
        } else if (hn < 0.68) {
          tmp.copy(cUpland).lerp(cMoor, (hn - 0.42) / 0.26);
        } else {
          tmp.copy(cMoor).lerp(cRock, Math.min(1, (hn - 0.68) / 0.28));
        }

        // Exposed rock on steeper Highland / Snowdonia / Lake District slopes
        if (slope > 0.065 && elev > 85) {
          tmp.lerp(cRock, Math.min(0.85, (slope - 0.065) * 4.5));
        }
        if (elev > 760) {
          tmp.lerp(cPeak, Math.min(0.45, (elev - 760) / 320));
        }
      }

      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    pos.needsUpdate = true;
    return geom;
  }, [dem, meta]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  return (
    <mesh geometry={geometry} castShadow={castShadows} receiveShadow={castShadows}>
      <meshStandardMaterial vertexColors roughness={0.92} metalness={0.02} />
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
  const matRef = useRef<THREE.ShaderMaterial>(null);

  const coastTexture = useMemo(() => {
    const tex = new THREE.DataTexture(dem.coastDist, dem.width, dem.height, THREE.RedFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.flipY = true;
    tex.needsUpdate = true;
    return tex;
  }, [dem]);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uWaveCount: { value: waveCount },
      uCoastTex: { value: coastTexture },
      uDemHalfSize: { value: new THREE.Vector2(meta.worldWidth * 0.5, meta.worldDepth * 0.5) },
      uSunDir: { value: SUN_DIR.clone() },
      uSkyColor: { value: new THREE.Color('#DCE9EF') },
    }),
    [coastTexture, meta, waveCount]
  );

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

  const segs = waveCount <= 2 ? 72 : 120;

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow={false}>
      <planeGeometry args={[62, 62, segs, segs]} />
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
      const y = Math.max(0.055, city.elevM * HEIGHT_SCALE + 0.055);
      const offset = CITY_LABEL_OFFSETS[city.name] ?? [0, 0.16, 0];
      projVec.set(city.x + offset[0], y + offset[1], city.z + offset[2]);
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
        const y = Math.max(0.055, city.elevM * HEIGHT_SCALE + 0.055);
        return (
          <mesh key={city.name} position={[city.x, y, city.z]}>
            <sphereGeometry args={[0.06, 8, 8]} />
            <meshBasicMaterial color="#14232B" />
          </mesh>
        );
      })}
    </group>
  );
}

function CameraRigAndStats({
  isHidden,
  isMobile,
}: {
  isHidden: boolean;
  isMobile: boolean;
}) {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const draggingRef = useRef(false);
  const phaseRef = useRef(0);
  const framesRef = useRef(0);
  const elapsedRef = useRef(0);

  const baseTarget = useMemo(() => new THREE.Vector3(0.9, 0.15, 0.7), []);

  useFrame((state, delta) => {
    if (isHidden) return;
    const dt = Math.min(delta, 0.05);

    // Measure rolling FPS cleanly for verification
    framesRef.current++;
    elapsedRef.current += delta;
    if (elapsedRef.current >= 0.5) {
      const fps = Math.round(framesRef.current / elapsedRef.current);
      (window as unknown as { __DIORAMA_FPS__?: number }).__DIORAMA_FPS__ = fps;
      framesRef.current = 0;
      elapsedRef.current = 0;
    }

    // Slow calm camera drift when user is not dragging
    if (!draggingRef.current && controlsRef.current) {
      phaseRef.current += dt * 0.11;
      const driftAzimuth = Math.sin(phaseRef.current) * 0.24;
      const radius = isMobile ? 21.5 : 17.8;
      const height = isMobile ? 11.4 : 9.6;
      const cam = state.camera;
      const targetX = baseTarget.x + Math.sin(driftAzimuth) * radius * 0.72;
      const targetZ = baseTarget.z + Math.cos(driftAzimuth) * radius * 0.92;
      cam.position.set(
        THREE.MathUtils.lerp(cam.position.x, targetX, dt * 1.1),
        THREE.MathUtils.lerp(cam.position.y, height, dt * 1.1),
        THREE.MathUtils.lerp(cam.position.z, targetZ, dt * 1.1)
      );
      controlsRef.current.target.lerp(baseTarget, dt * 2);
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
      minDistance={9}
      maxDistance={28}
      minPolarAngle={Math.PI * 0.16}
      maxPolarAngle={Math.PI * 0.43}
      minAzimuthAngle={-Math.PI * 0.35}
      maxAzimuthAngle={Math.PI * 0.35}
      target={[0.9, 0.15, 0.7]}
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
  const shadowsEnabled = !isMobile;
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
      for (const p of projected) {
        const el = labelRefs.current[p.name];
        if (!el) continue;
        el.style.opacity = p.visible ? '1' : '0';
        el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      }
    },
    []
  );

  return (
    <div className="relative h-full w-full">
      <Canvas
        shadows={shadowsEnabled}
        dpr={[1, 1.5]}
        frameloop={isHidden ? 'demand' : 'always'}
        camera={{
          position: isMobile ? [1.2, 11.4, 20.5] : [1.8, 9.6, 16.8],
          fov: 37,
          near: 0.2,
          far: 120,
        }}
        gl={{
          antialias: true,
          powerPreference: 'default',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.02,
        }}
        aria-label="3D elevation diorama of Great Britain, Northern Ireland and Ireland"
      >
        <color attach="background" args={['#DCE9EF']} />
        <fog attach="fog" args={['#DCE9EF', 18, 42]} />

        <hemisphereLight args={['#DDEEF6', '#8FA095', 0.95]} />
        <directionalLight
          position={[SUN_DIR.x * 20, SUN_DIR.y * 20, SUN_DIR.z * 20]}
          intensity={1.55}
          color="#FFF2DA"
          castShadow={shadowsEnabled}
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
          shadow-camera-left={-11}
          shadow-camera-right={11}
          shadow-camera-top={11}
          shadow-camera-bottom={-11}
          shadow-bias={-0.0005}
        />
        <directionalLight position={[10, 8, -12]} intensity={0.32} color="#B8D8EA" />

        <TerrainMesh dem={dem} meta={meta} castShadows={shadowsEnabled} />
        <OceanPlane dem={dem} meta={meta} waveCount={waveCount} isHidden={isHidden} />
        <CityLabelDots visibleCities={visibleCities} onProject={handleProjectLabels} isHidden={isHidden} />
        <CameraRigAndStats isHidden={isHidden} isMobile={isMobile} />
      </Canvas>

      {/* Screen-space projected city labels (avoids drei Html portal quirks and keeps FPS fast) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {visibleCities.map((city) => (
          <span
            key={city.name}
            ref={(el) => {
              labelRefs.current[city.name] = el;
            }}
            style={{ opacity: 0 }}
            className="absolute left-0 top-0 whitespace-nowrap rounded border border-[#14232B]/15 bg-white/90 px-1.5 py-0.5 font-sans text-[10px] font-medium leading-none text-[#14232B] shadow-sm will-change-transform"
          >
            {city.name}
          </span>
        ))}
      </div>
    </div>
  );
}
