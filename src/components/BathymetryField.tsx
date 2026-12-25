'use client';

import { useMemo } from 'react';
import * as THREE from 'three';
import { useAtlasStore } from '@/lib/atlasStore';

const LEVEL_OPACITIES = [0.34, 0.22, 0.13];

export default function BathymetryField() {
  const coastalContours = useAtlasStore((s) => s.coastalContours);

  const geometries = useMemo(() => {
    if (!coastalContours) return [];
    return coastalContours.levels.map((lv, idx) => {
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.BufferAttribute(lv.positions, 3));
      return {
        offset: lv.offset,
        geom,
        opacity: LEVEL_OPACITIES[idx] ?? 0.08,
      };
    });
  }, [coastalContours]);

  if (geometries.length === 0) return null;

  return (
    <group renderOrder={0}>
      {geometries.map((item) => (
        <lineSegments key={item.offset} geometry={item.geom}>
          <lineBasicMaterial
            color="#2A4455"
            transparent
            opacity={item.opacity}
            depthWrite={false}
          />
        </lineSegments>
      ))}
    </group>
  );
}
