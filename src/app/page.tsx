'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import AtlasHud from '@/components/AtlasHud';
import { useAtlasStore } from '@/lib/atlasStore';

const IslesCanvas = dynamic(() => import('@/components/IslesCanvas'), {
  ssr: false,
});

export default function HomePage() {
  const ready = useAtlasStore((s) => s.ready);
  const error = useAtlasStore((s) => s.error);
  const loadData = useAtlasStore((s) => s.loadData);
  const [isMobile, setIsMobile] = useState(false);
  const [isGreyscale, setIsGreyscale] = useState(false);

  useEffect(() => {
    void loadData();
    setIsGreyscale(new URLSearchParams(window.location.search).get('greyscale') === '1');
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, [loadData]);

  return (
    <main className={`relative w-screen h-[100dvh] bg-sea overflow-hidden ${isGreyscale ? 'grayscale' : ''}`}>
      {error && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-sea p-6">
          <div className="max-w-md border border-haze/35 bg-deep p-5 text-sm">
            <p className="text-chalk font-medium mb-1">Unable to load atlas data</p>
            <p className="text-haze">{error}</p>
          </div>
        </div>
      )}

      {!ready && !error && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-sea">
          <p className="text-sm text-haze">Loading 46,428 UK small areas…</p>
        </div>
      )}

      <div
        className={
          isMobile
            ? 'relative w-full h-[48dvh]'
            : 'relative w-full h-full'
        }
      >
        {ready && <IslesCanvas isMobile={isMobile} />}
      </div>

      <AtlasHud />
    </main>
  );
}
