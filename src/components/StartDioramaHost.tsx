'use client';

import React, { Component, useEffect, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import {
  decodeDemFromImages,
  loadImageElement,
  type DecodedDem,
  type DemMeta,
} from '../lib/demCodec';
import StartDioramaFallback from './StartDioramaFallback';

const LazyDiorama3D = dynamic(() => import('./StartDiorama3D'), {
  ssr: false,
});

class DioramaErrorBoundary extends Component<
  { fallback: ReactNode; onCaughtError?: (msg: string) => void; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(error: Error) {
    this.props.onCaughtError?.(error?.message || 'WebGL context failed');
  }
  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

export default function StartDioramaHost({
  flightActive = false,
  onFlightComplete,
}: {
  flightActive?: boolean;
  onFlightComplete?: () => void;
} = {}) {
  const [demData, setDemData] = useState<{ dem: DecodedDem; meta: DemMeta } | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [allow3D, setAllow3D] = useState(false);
  const [useStaticFallback, setUseStaticFallback] = useState(false);
  const [fallbackReason, setFallbackReason] = useState<'reduced' | 'webgl' | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [isMobile, setIsMobile] = useState(false);

  // Lazy-load DEM assets + Three.js chunk strictly AFTER Start Screen text & buttons render
  useEffect(() => {
    let cancelled = false;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const mobile = window.innerWidth < 768 || window.matchMedia('(pointer: coarse)').matches;

    const timer = window.setTimeout(() => {
      if (cancelled) return;
      setIsMobile(mobile);
      if (reducedMotion) {
        setUseStaticFallback(true);
        setFallbackReason('reduced');
      }

      fetch('/data/dem-uk.json')
        .then(async (metaRes) => {
          if (!metaRes.ok) throw new Error('Could not load elevation metadata.');
          const meta = (await metaRes.json()) as DemMeta;
          const [heightImg, reliefImg, coastImg] = await Promise.all([
            loadImageElement(meta.files.height),
            loadImageElement(meta.files.relief),
            loadImageElement(meta.files.coast),
          ]);
          if (cancelled) return;
          setDemData({ dem: decodeDemFromImages(meta, heightImg, reliefImg, coastImg), meta });
          if (!reducedMotion) {
            setAllow3D(true);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setLoadErr(err instanceof Error ? err.message : 'Unable to load elevation preview.');
          }
        });
    }, 60);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (flightActive && useStaticFallback && onFlightComplete) {
      onFlightComplete();
    }
  }, [flightActive, useStaticFallback, onFlightComplete]);

  if (loadErr) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#E8F0F4] p-4 text-xs text-muted">
        {loadErr}
      </div>
    );
  }

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#E8F0F4]">
      <div className="relative min-h-0 flex-1">
        {!demData ? (
          <div className="flex h-full w-full items-center justify-center text-xs text-ink/70">
            Loading UK elevation preview…
          </div>
        ) : useStaticFallback || !allow3D ? (
          <StartDioramaFallback dem={demData.dem} meta={demData.meta} />
        ) : (
          <DioramaErrorBoundary
            key={retryNonce}
            onCaughtError={() => {
              setFallbackReason('webgl');
              setUseStaticFallback(true);
            }}
            fallback={<StartDioramaFallback dem={demData.dem} meta={demData.meta} />}
          >
            <LazyDiorama3D
              dem={demData.dem}
              meta={demData.meta}
              isMobile={isMobile}
              flightActive={flightActive}
              onFlightComplete={onFlightComplete}
            />
          </DioramaErrorBoundary>
        )}
      </div>

      {/* Honest exaggeration note & Copernicus DEM GLO-30 credit */}
      <div className="pointer-events-none z-10 flex flex-wrap items-center justify-between gap-1 border-t border-[#14232B]/10 bg-[#EDF3F6] px-2.5 py-1.5 text-[10px] leading-snug text-ink/85 sm:absolute sm:bottom-3 sm:left-3 sm:right-3 sm:border-t-0 sm:bg-transparent sm:p-0 sm:text-[11px]">
        <span className="pointer-events-auto inline-flex flex-wrap items-center gap-1.5 sm:rounded sm:bg-white/90 sm:px-2 sm:py-1 sm:shadow-sm">
          <span>
            Elevation exaggerated {demData?.meta.verticalExaggeration ?? 7}× for clarity · Ireland in muted grey ·{' '}
            {useStaticFallback
              ? fallbackReason === 'reduced'
                ? 'Static view (reduced motion)'
                : 'Static view (no WebGL)'
              : 'Drag to tilt gently'}
          </span>
          {useStaticFallback && (
            <button
              type="button"
              onClick={() => {
                setFallbackReason(null);
                setUseStaticFallback(false);
                setAllow3D(true);
                setRetryNonce((n) => n + 1);
              }}
              className="rounded border border-action/40 bg-white px-1.5 py-0.5 text-[10px] font-medium text-action hover:bg-ground"
            >
              {fallbackReason === 'reduced' ? 'Switch to 3D' : 'Retry 3D'}
            </button>
          )}
        </span>
        <span className="text-[9.5px] text-muted sm:rounded sm:bg-white/90 sm:px-2 sm:py-1 sm:text-[10px] sm:shadow-sm">
          Copernicus DEM GLO-30 · © DLR / Airbus / ESA
        </span>
      </div>
    </div>
  );
}
