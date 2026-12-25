'use client';

import { useMemo } from 'react';
import * as THREE from 'three';
import { useAtlasStore } from '@/lib/atlasStore';

export default function CoastlineLayer() {
  const coastline = useAtlasStore((s) => s.coastline);

  const geometry = useMemo(() => {
    if (!coastline) return null;
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(coastline.positions, 3));
    return geom;
  }, [coastline]);

  if (!geometry) return null;

  return (
    <lineSegments geometry={geometry} renderOrder={1}>
      <lineBasicMaterial
        color="#233948"
        transparent
        opacity={0.44}
        depthWrite={false}
      />
    </lineSegments>
  );
}
