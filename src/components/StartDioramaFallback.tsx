'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { DecodedDem, DemMeta } from '../lib/demCodec';

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(
  c0: [number, number, number],
  c1: [number, number, number],
  t: number
): [number, number, number] {
  return [lerp(c0[0], c1[0], t), lerp(c0[1], c1[1], t), lerp(c0[2], c1[2], t)];
}

export default function StartDioramaFallback({
  dem,
  meta,
}: {
  dem: DecodedDem;
  meta: DemMeta;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height, heightsM, region, coastDist, coastWidth, coastHeight } = dem;
    canvas.width = width;
    canvas.height = height;

    const img = ctx.createImageData(width, height);
    const out = img.data;

    // Soft low sun coming from the southwest
    const lx = -0.60;
    const ly = 0.48;
    const lz = 0.64;

    const shallowSea: [number, number, number] = [127, 192, 196]; // #7FC0C4
    const deepSea: [number, number, number] = [47, 111, 134];     // #2F6F86
    const foam: [number, number, number] = [232, 241, 244];

    const lowland: [number, number, number] = [128, 166, 92];
    const upland: [number, number, number] = [153, 148, 102];
    const moor: [number, number, number] = [135, 122, 94];
    const rock: [number, number, number] = [120, 115, 107];
    const irelandLow: [number, number, number] = [186, 191, 194];
    const irelandHigh: [number, number, number] = [148, 153, 158];

    for (let z = 0; z < height; z++) {
      const cz = Math.min(coastHeight - 1, Math.floor((z * coastHeight) / height));
      for (let x = 0; x < width; x++) {
        const i = z * width + x;
        const p = i * 4;
        const reg = region[i];

        if (reg === 0) {
          const cx = Math.min(coastWidth - 1, Math.floor((x * coastWidth) / width));
          const rawCoast = coastDist[cz * coastWidth + cx] ?? 255;
          const d = rawCoast / 255;
          let rgb: [number, number, number];
          if (d < 0.025) {
            rgb = lerpRgb(foam, shallowSea, d / 0.025);
          } else if (d < 0.16) {
            rgb = lerpRgb(shallowSea, deepSea, (d - 0.025) / 0.135);
          } else {
            rgb = deepSea;
          }
          out[p] = rgb[0];
          out[p + 1] = rgb[1];
          out[p + 2] = rgb[2];
          out[p + 3] = 255;
          continue;
        }

        // Compute slope normal via central differences
        const hL = heightsM[z * width + Math.max(0, x - 1)];
        const hR = heightsM[z * width + Math.min(width - 1, x + 1)];
        const hU = heightsM[Math.max(0, z - 1) * width + x];
        const hD = heightsM[Math.min(height - 1, z + 1) * width + x];
        const dx = (hR - hL) * 0.015;
        const dz = (hD - hU) * 0.015;
        const invLen = 1 / Math.sqrt(dx * dx + dz * dz + 1);
        const nx = -dx * invLen;
        const ny = invLen;
        const nz = -dz * invLen;
        const shade = clamp01(0.46 + 0.72 * Math.max(0, nx * lx + ny * ly + nz * lz));

        const hNorm = clamp01(heightsM[i] / 920);
        const slope = 1 - ny;

        let base: [number, number, number];
        if (reg === 2) {
          base = lerpRgb(irelandLow, irelandHigh, clamp01(hNorm * 1.4));
        } else {
          if (hNorm < 0.24) base = lerpRgb(lowland, upland, hNorm / 0.24);
          else if (hNorm < 0.56) base = lerpRgb(upland, moor, (hNorm - 0.24) / 0.32);
          else base = lerpRgb(moor, rock, (hNorm - 0.56) / 0.44);
          if (slope > 0.10) {
            base = lerpRgb(base, rock, clamp01((slope - 0.10) * 3.0));
          }
        }

        out[p] = Math.round(clamp01((base[0] * shade) / 255) * 255);
        out[p + 1] = Math.round(clamp01((base[1] * shade) / 255) * 255);
        out[p + 2] = Math.round(clamp01((base[2] * shade) / 255) * 255);
        out[p + 3] = 255;
      }
    }

    ctx.putImageData(img, 0, 0);
  }, [dem]);

  return (
    <div
      className="relative flex h-full w-full cursor-grab items-center justify-center overflow-hidden bg-[#2F6F86] active:cursor-grabbing select-none"
      onPointerDown={(e) => {
        dragRef.current = { active: true, x: e.clientX, y: e.clientY };
      }}
      onPointerMove={(e) => {
        if (!dragRef.current.active) return;
        const dx = e.clientX - dragRef.current.x;
        const dy = e.clientY - dragRef.current.y;
        dragRef.current.x = e.clientX;
        dragRef.current.y = e.clientY;
        setPan((p) => ({
          x: Math.max(-320, Math.min(320, p.x + dx)),
          y: Math.max(-320, Math.min(320, p.y + dy)),
        }));
      }}
      onPointerUp={() => {
        dragRef.current.active = false;
      }}
      onPointerLeave={() => {
        dragRef.current.active = false;
      }}
      onWheel={(e) => {
        setZoom((z) => Math.max(0.85, Math.min(3.5, z * (e.deltaY < 0 ? 1.1 : 0.9))));
      }}
    >
      <div
        className="relative h-full max-h-full max-w-full transition-transform duration-75"
        style={{
          aspectRatio: `${dem.width} / ${dem.height}`,
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
        }}
      >
        <canvas
          ref={canvasRef}
          aria-label="Static shaded-relief elevation preview of Great Britain, Northern Ireland and Ireland"
          className="block h-full w-full"
        />
        <div className="pointer-events-none absolute inset-0">
          {meta.cities.map((city) => {
            const leftPct = (city.x / meta.worldWidth + 0.5) * 100;
            const topPct = (city.z / meta.worldDepth + 0.5) * 100;
            if (leftPct < 5 || leftPct > 95 || topPct < 5 || topPct > 95) return null;
            return (
              <div
                key={city.name}
                style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                className="absolute -translate-x-1/2 -translate-y-full pb-1 text-[10px] font-medium text-ink"
              >
                <span className="whitespace-nowrap rounded border border-[#14232B]/20 bg-white/95 px-1.5 py-0.5 shadow-sm">
                  {city.name}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Pan/zoom controls for static view */}
      <div className="absolute right-3 top-3 z-10 flex flex-col gap-1">
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(3.5, z * 1.25))}
          aria-label="Zoom in"
          className="h-7 w-7 rounded border border-[#14232B]/20 bg-white/90 text-sm font-semibold text-ink shadow-sm hover:bg-white"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.85, z / 1.25))}
          aria-label="Zoom out"
          className="h-7 w-7 rounded border border-[#14232B]/20 bg-white/90 text-sm font-semibold text-ink shadow-sm hover:bg-white"
        >
          −
        </button>
        {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            aria-label="Reset view"
            className="rounded border border-[#14232B]/20 bg-white/90 px-1.5 py-0.5 text-[10px] font-medium text-ink shadow-sm hover:bg-white"
          >
            Reset
          </button>
        )}
      </div>
    </div>
  );
}
