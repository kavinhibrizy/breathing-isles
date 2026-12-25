'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getActiveClip, useAtlasStore } from '@/lib/atlasStore';

const VERT = /* glsl */ `
  attribute float aNormValue;
  attribute float aPrevNormValue;
  attribute float aHasData;
  attribute float aIsZero;
  attribute float aPrevIsZero;
  attribute float aCountry;
  attribute float aOverlap;
  attribute float aSeed;

  uniform float uTime;
  uniform float uMotion;
  uniform float uIntro;
  uniform float uRippleProgress;
  uniform vec2 uRippleOrigin;
  uniform float uRangeActive;
  uniform float uRangeMin;
  uniform float uRangeMax;
  uniform float uPixelRatio;
  uniform float uActiveCountry;
  uniform float uCostOnly;
  uniform float uRampPower;

  varying float vNormValue;
  varying float vHasData;
  varying float vIsZero;
  varying float vDimmed;
  varying float vZoomMix;
  varying float vOverlapAtten;
  varying float vCostHighlight;
  varying float vMotionMod;
  varying float vRippleCrest;
  varying float vIntroAlpha;

  void main() {
    vec2 posXZ = position.xz;

    // Outward radial category-switch ripple morphing previous values into current ones
    float waveFront = uRippleProgress * 2.35;
    float distR = length(posXZ - uRippleOrigin);
    float rippleMix = uRippleProgress >= 0.999
      ? 1.0
      : smoothstep(waveFront + 0.04, waveFront - 0.14, distR);
    float effNorm = mix(aPrevNormValue, aNormValue, rippleMix);
    float effZero = mix(aPrevIsZero, aIsZero, rippleMix);

    float crest = (uRippleProgress < 0.999 && uMotion > 0.5)
      ? exp(-pow((distR - waveFront) / 0.085, 2.0)) * sin(uRippleProgress * 3.14159)
      : 0.0;
    vRippleCrest = crest;

    vNormValue = effNorm;
    vHasData = aHasData;
    vIsZero = effZero;

    bool isCountryMatch = (uActiveCountry < -0.5 || abs(aCountry - uActiveCountry) <= 0.25);
    bool isCostPoint = (aHasData > 0.5 && effNorm < 0.0);
    bool inRange = (uRangeActive < 0.5) || (aHasData > 0.5 && effNorm >= uRangeMin && effNorm <= uRangeMax);

    float dimmed = 0.0;
    if (!isCountryMatch) {
      dimmed = 1.0;
    } else if (uCostOnly > 0.5 && !isCostPoint) {
      dimmed = 1.0;
    } else if (!inRange) {
      dimmed = 1.0;
    }
    vDimmed = dimmed;

    float costHighlight = (uCostOnly > 0.5 && isCountryMatch && isCostPoint) ? 1.0 : 0.0;
    vCostHighlight = costHighlight;

    // Opening sea-to-isles convergence (<= 2.2s, skippable, disabled on reduced motion)
    float introRemain = 1.0 - clamp(uIntro, 0.0, 1.0);
    vec2 centerOffset = posXZ - vec2(-0.04, 0.08);
    float cLen = max(length(centerOffset), 0.01);
    vec2 radialDir = centerOffset / cLen;
    vec2 swirlDir = vec2(-radialDir.y, radialDir.x);
    vec2 driftOffset = (radialDir * (0.28 + aSeed * 0.42) + swirlDir * (aSeed - 0.5) * 0.34)
      * (introRemain * introRemain);
    vIntroAlpha = smoothstep(0.0, 0.35, clamp(uIntro, 0.0, 1.0));

    vec3 displacedPos = position + vec3(driftOffset.x, crest * 0.014, driftOffset.y);
    vec4 mvPosition = modelViewMatrix * vec4(displacedPos, 1.0);
    float dist = max(-mvPosition.z, 0.12);

    float zoomMix = clamp((2.35 - dist) / 2.0, 0.0, 1.0);
    vZoomMix = zoomMix;

    // Living motion once settled: 6s breathing for benefit, restless tremor for cost
    float activeMotion = uMotion * step(0.95, uIntro);
    float motionSizeScale = 1.0;
    vMotionMod = 1.0;
    vec2 jitterXZ = vec2(0.0);

    if (activeMotion > 0.5 && aHasData > 0.5 && effZero < 0.5) {
      if (effNorm > 0.0) {
        float breathPhase = uTime * 1.04719755 + posXZ.x * 2.9 + posXZ.y * 2.1;
        float breath = sin(breathPhase);
        motionSizeScale = 1.0 + 0.09 * breath;
        vMotionMod = 1.0 + 0.13 * breath;
      } else {
        float tick = floor(uTime * 8.5 + aSeed * 23.0);
        float jx = fract(sin(tick * 12.9898 + aSeed * 78.233) * 43758.5453) - 0.5;
        float jz = fract(sin(tick * 39.3468 + aSeed * 11.135) * 24634.6345) - 0.5;
        float jAmp = 0.0015 * mix(1.0, 0.22, zoomMix) * clamp(-effNorm + 0.30, 0.4, 1.0);
        jitterXZ = vec2(jx, jz) * jAmp;
        float flicker = fract(sin(tick * 7.13 + aSeed * 43.1) * 9134.1);
        motionSizeScale = 0.96 + 0.10 * flicker;
        vMotionMod = 0.88 + 0.22 * flicker;
      }
    }

    if (length(jitterXZ) > 0.0) {
      mvPosition = modelViewMatrix * vec4(displacedPos + vec3(jitterXZ.x, 0.0, jitterXZ.y), 1.0);
    }

    float overlapDenom = mix(pow(max(aOverlap, 1.0), 0.44), 1.0, zoomMix);
    vOverlapAtten = costHighlight > 0.5 ? 1.0 : (1.0 / overlapDenom);

    float denseMix = clamp((aOverlap - 1.0) / 20.0, 0.0, 1.0) * (1.0 - zoomMix);
    float mag = abs(effNorm);
    float shapedMag = pow(mag, uRampPower);

    float basePx = mix(2.05, 3.7, shapedMag);
    if (aHasData < 0.5) {
      basePx = 4.4;
    } else if (effZero > 0.5) {
      basePx = 1.9;
    }

    if (costHighlight > 0.5) {
      basePx = max(basePx, 4.1);
    } else {
      basePx *= mix(1.0, 0.72, denseMix);
    }

    basePx *= motionSizeScale * (1.0 + crest * 0.28);

    float zoomScale = mix(1.0, 1.72, zoomMix);
    float finalPx = basePx * zoomScale * uPixelRatio;
    if (dimmed > 0.5) {
      finalPx *= 0.82;
    }

    gl_PointSize = clamp(finalPx, 1.5, 11.8);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FRAG = /* glsl */ `
  uniform float uRampPower;
  uniform float uCostOnly;

  varying float vNormValue;
  varying float vHasData;
  varying float vIsZero;
  varying float vDimmed;
  varying float vZoomMix;
  varying float vOverlapAtten;
  varying float vCostHighlight;
  varying float vMotionMod;
  varying float vRippleCrest;
  varying float vIntroAlpha;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float r = length(uv);
    if (r > 0.5) discard;

    vec3 benefitPeak = vec3(0.3098, 0.7216, 0.8784);  // #4FB8E0
    vec3 benefitLow  = vec3(0.165, 0.345, 0.451);     // #2A5873
    vec3 costPeak    = vec3(0.9490, 0.6196, 0.2980);  // #F29E4C
    vec3 costLow     = vec3(0.455, 0.298, 0.161);     // #744C29
    vec3 zeroColor   = vec3(0.290, 0.376, 0.427);
    vec3 noDataColor = vec3(0.667, 0.729, 0.757);     // #AABAC1

    float zoomAlphaLift = mix(0.0, 0.12, vZoomMix);
    vec3 col = zeroColor;
    float alpha = 0.0;

    if (vHasData < 0.5) {
      float ring = smoothstep(0.47, 0.41, r) * smoothstep(0.26, 0.32, r);
      float angle = atan(uv.y, uv.x);
      float dash = step(0.0, sin(angle * 4.0));
      col = noDataColor;
      alpha = ring * mix(0.50, 0.94, dash);
    } else if (vIsZero > 0.5 || abs(vNormValue) < 1e-7) {
      float dotMask = smoothstep(0.34, 0.14, r);
      col = zeroColor;
      alpha = dotMask * (0.42 + zoomAlphaLift) * vOverlapAtten;
    } else if (vNormValue > 0.0) {
      float t = pow(clamp(vNormValue, 0.0, 1.0), uRampPower);
      float core = smoothstep(0.22, 0.0, r);
      float disc = smoothstep(0.46, 0.22, r);
      col = mix(benefitLow, benefitPeak, t);
      col = mix(col, min(col + 0.10, 1.0), core * 0.32 * t);
      alpha = disc * (mix(0.56, 0.94, t) + zoomAlphaLift * 0.35) * vOverlapAtten * vMotionMod;
    } else {
      float t = pow(clamp(-vNormValue, 0.0, 1.0), uRampPower);
      float ring = smoothstep(0.47, 0.41, r) * smoothstep(0.26, 0.33, r);
      col = mix(costLow, costPeak, t);
      if (vCostHighlight > 0.5) {
        col = mix(col, costPeak, 0.35);
        alpha = ring * mix(0.84, 0.96, t) * vMotionMod;
      } else {
        alpha = ring * (mix(0.48, 0.86, t) + zoomAlphaLift * 0.4) * vOverlapAtten * vMotionMod;
      }
    }

    if (vRippleCrest > 0.01) {
      col = mix(col, vec3(0.851, 0.886, 0.882), vRippleCrest * 0.32);
      alpha += vRippleCrest * 0.14;
    }

    alpha *= vIntroAlpha;

    if (vDimmed > 0.5) {
      alpha *= (uCostOnly > 0.5 ? 0.07 : 0.10);
    }

    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.96));
  }
`;

export default function DataPointsLayer() {
  const { invalidate, gl } = useThree();
  const meta = useAtlasStore((s) => s.meta);
  const decoded = useAtlasStore((s) => s.decoded);
  const spatialIndex = useAtlasStore((s) => s.spatialIndex);
  const selectedCategory = useAtlasStore((s) => s.selectedCategory);
  const viewMode = useAtlasStore((s) => s.viewMode);
  const activeCountry = useAtlasStore((s) => s.activeCountry);
  const costOnly = useAtlasStore((s) => s.costOnly);
  const rampMode = useAtlasStore((s) => s.rampMode);
  const reducedMotion = useAtlasStore((s) => s.reducedMotion);
  const introDone = useAtlasStore((s) => s.introDone);
  const skipIntro = useAtlasStore((s) => s.skipIntro);
  const rippleId = useAtlasStore((s) => s.rippleId);
  const rippleOrigin = useAtlasStore((s) => s.rippleOrigin);
  const rangeNorm = useAtlasStore((s) => s.rangeNorm);
  const regionSummary = useAtlasStore((s) => s.regionSummary);
  const activeColumnValues = useAtlasStore((s) => s.activeColumnValues);
  const selectedIndex = useAtlasStore((s) => s.selectedIndex);

  const introRef = useRef({ elapsed: 0, completed: introDone });
  const rippleRef = useRef({ id: 0, progress: 1 });
  const hasLoadedFirstColRef = useRef(false);

  useEffect(() => {
    if (introDone) {
      introRef.current.completed = true;
    }
  }, [introDone]);

  const { geometry, material } = useMemo(() => {
    if (!decoded || !meta || !spatialIndex) return { geometry: null, material: null };
    const n = decoded.count;
    const positions = new Float32Array(n * 3);
    const normValues = new Float32Array(n);
    const prevNormValues = new Float32Array(n);
    const hasDataArr = new Float32Array(n);
    const isZeroArr = new Float32Array(n);
    const prevIsZeroArr = new Float32Array(n);
    const countryArr = new Float32Array(n);
    const overlapArr = new Float32Array(n);
    const seedArr = new Float32Array(n);

    for (let i = 0; i < n; i++) {
      const x = decoded.xNorm[i];
      const z = decoded.zNorm[i];
      positions[i * 3] = x;
      positions[i * 3 + 1] = 0;
      positions[i * 3 + 2] = z;
      hasDataArr[i] = decoded.hasData[i];
      countryArr[i] = decoded.country[i];
      overlapArr[i] = spatialIndex.within(x, z, 0.011).length;
      seedArr[i] = ((i * 2654435761) >>> 0) / 4294967295;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aNormValue', new THREE.BufferAttribute(normValues, 1));
    geom.setAttribute('aPrevNormValue', new THREE.BufferAttribute(prevNormValues, 1));
    geom.setAttribute('aHasData', new THREE.BufferAttribute(hasDataArr, 1));
    geom.setAttribute('aIsZero', new THREE.BufferAttribute(isZeroArr, 1));
    geom.setAttribute('aPrevIsZero', new THREE.BufferAttribute(prevIsZeroArr, 1));
    geom.setAttribute('aCountry', new THREE.BufferAttribute(countryArr, 1));
    geom.setAttribute('aOverlap', new THREE.BufferAttribute(overlapArr, 1));
    geom.setAttribute('aSeed', new THREE.BufferAttribute(seedArr, 1));

    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uTime: { value: 0 },
        uMotion: { value: reducedMotion ? 0.0 : 1.0 },
        uIntro: { value: introDone || reducedMotion ? 1.0 : 0.0 },
        uRippleProgress: { value: 1.0 },
        uRippleOrigin: { value: new THREE.Vector2(-0.04, 0.08) },
        uRangeActive: { value: 0.0 },
        uRangeMin: { value: -1.0 },
        uRangeMax: { value: 1.0 },
        uPixelRatio: { value: Math.min(gl.getPixelRatio(), 1.5) },
        uActiveCountry: { value: -1.0 },
        uCostOnly: { value: 0.0 },
        uRampPower: { value: rampMode === 'linear' ? 1.0 : 0.5 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    return { geometry: geom, material: mat };
  }, [decoded, meta, spatialIndex, gl, rampMode, reducedMotion, introDone]);

  // Snapshot previous category into aPrev* before writing new category values, then launch ripple
  useEffect(() => {
    if (!geometry || !decoded || !meta || !activeColumnValues) return;
    const clip = getActiveClip(meta, selectedCategory, viewMode);
    const invClip = clip > 0 ? 1 / clip : 0;

    const normAttr = geometry.getAttribute('aNormValue') as THREE.BufferAttribute;
    const prevNormAttr = geometry.getAttribute('aPrevNormValue') as THREE.BufferAttribute;
    const zeroAttr = geometry.getAttribute('aIsZero') as THREE.BufferAttribute;
    const prevZeroAttr = geometry.getAttribute('aPrevIsZero') as THREE.BufferAttribute;

    const normArr = normAttr.array as Float32Array;
    const prevNormArr = prevNormAttr.array as Float32Array;
    const zeroArr = zeroAttr.array as Float32Array;
    const prevZeroArr = prevZeroAttr.array as Float32Array;

    if (hasLoadedFirstColRef.current) {
      prevNormArr.set(normArr);
      prevZeroArr.set(zeroArr);
    }

    for (let i = 0; i < decoded.count; i++) {
      if (decoded.hasData[i] === 0) {
        normArr[i] = 0;
        zeroArr[i] = 0;
        continue;
      }
      const v = activeColumnValues[i];
      if (v === 0) {
        normArr[i] = 0;
        zeroArr[i] = 1;
      } else {
        const s = v * invClip;
        normArr[i] = s > 1 ? 1 : s < -1 ? -1 : s;
        zeroArr[i] = 0;
      }
    }

    if (!hasLoadedFirstColRef.current) {
      prevNormArr.set(normArr);
      prevZeroArr.set(zeroArr);
      hasLoadedFirstColRef.current = true;
    }

    normAttr.needsUpdate = true;
    prevNormAttr.needsUpdate = true;
    zeroAttr.needsUpdate = true;
    prevZeroAttr.needsUpdate = true;

    if (material && rippleId > 0 && !reducedMotion) {
      material.uniforms.uRippleOrigin.value.set(rippleOrigin[0], rippleOrigin[1]);
      rippleRef.current = { id: rippleId, progress: 0 };
      material.uniforms.uRippleProgress.value = 0;
    } else if (material) {
      rippleRef.current.progress = 1;
      material.uniforms.uRippleProgress.value = 1;
    }
    invalidate();
  }, [
    geometry,
    material,
    decoded,
    meta,
    activeColumnValues,
    selectedCategory,
    viewMode,
    rippleId,
    rippleOrigin,
    reducedMotion,
    invalidate,
  ]);

  // Sync scalar uniforms cleanly
  useEffect(() => {
    if (!material) return;
    material.uniforms.uActiveCountry.value = activeCountry === null ? -1.0 : activeCountry;
    material.uniforms.uCostOnly.value = costOnly ? 1.0 : 0.0;
    material.uniforms.uRampPower.value = rampMode === 'linear' ? 1.0 : 0.5;
    material.uniforms.uMotion.value = reducedMotion ? 0.0 : 1.0;
    material.uniforms.uRangeActive.value = rangeNorm ? 1.0 : 0.0;
    if (rangeNorm) {
      material.uniforms.uRangeMin.value = rangeNorm[0];
      material.uniforms.uRangeMax.value = rangeNorm[1];
    }
    if (reducedMotion || introDone) {
      material.uniforms.uIntro.value = 1.0;
    }
    invalidate();
  }, [material, activeCountry, costOnly, rampMode, reducedMotion, rangeNorm, introDone, invalidate]);

  // Step opening convergence, category ripple, and continuous 6s breathing / cost jitter
  useFrame((state, delta) => {
    if (!material) return;
    const dt = Math.min(delta, 0.05);

    if (!reducedMotion) {
      material.uniforms.uTime.value = state.clock.getElapsedTime();

      if (!introRef.current.completed) {
        introRef.current.elapsed += dt;
        const p = Math.min(introRef.current.elapsed / 2.2, 1);
        const eased = 1 - Math.pow(1 - p, 3);
        material.uniforms.uIntro.value = eased;
        if (p >= 1) {
          introRef.current.completed = true;
          skipIntro();
        }
      } else {
        material.uniforms.uIntro.value = 1.0;
      }

      if (rippleRef.current.progress < 1) {
        rippleRef.current.progress = Math.min(rippleRef.current.progress + dt / 0.72, 1);
        material.uniforms.uRippleProgress.value = rippleRef.current.progress;
      }
    } else {
      material.uniforms.uTime.value = 0;
      material.uniforms.uIntro.value = 1;
      material.uniforms.uRippleProgress.value = 1;
    }
  });

  const selectedPos = useMemo(() => {
    if (selectedIndex === null || !decoded) return null;
    return [decoded.xNorm[selectedIndex], 0, decoded.zNorm[selectedIndex]] as const;
  }, [selectedIndex, decoded]);

  const stemGeometry = useMemo(() => {
    if (!selectedPos) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      'position',
      new THREE.BufferAttribute(
        new Float32Array([
          selectedPos[0],
          0,
          selectedPos[2],
          selectedPos[0],
          0.012,
          selectedPos[2],
        ]),
        3
      )
    );
    return g;
  }, [selectedPos]);

  const regionCircleGeometry = useMemo(() => {
    if (!regionSummary) return null;
    const { xNorm, zNorm, radiusNorm } = regionSummary.circle;
    const segs = 72;
    const positions = new Float32Array(segs * 6);
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      positions[i * 6] = xNorm + Math.cos(a0) * radiusNorm;
      positions[i * 6 + 1] = 0.004;
      positions[i * 6 + 2] = zNorm + Math.sin(a0) * radiusNorm;
      positions[i * 6 + 3] = xNorm + Math.cos(a1) * radiusNorm;
      positions[i * 6 + 4] = 0.004;
      positions[i * 6 + 5] = zNorm + Math.sin(a1) * radiusNorm;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return g;
  }, [regionSummary]);

  if (!geometry || !material) return null;

  return (
    <group>
      <points geometry={geometry} material={material} renderOrder={2} frustumCulled={false} />

      {regionCircleGeometry && (
        <lineSegments geometry={regionCircleGeometry} renderOrder={3}>
          <lineBasicMaterial color="#D9E2E1" transparent opacity={0.65} depthWrite={false} />
        </lineSegments>
      )}

      {selectedPos && stemGeometry && (
        <lineSegments geometry={stemGeometry} renderOrder={4}>
          <lineBasicMaterial color="#D9E2E1" transparent opacity={0.75} depthWrite={false} />
        </lineSegments>
      )}
    </group>
  );
}
