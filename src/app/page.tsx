'use client';

import React, { useEffect } from 'react';
import { useAtlasV2Store } from '../lib/atlasV2Store';
import V2Map from '../components/V2Map';
import SearchBox from '../components/SearchBox';
import ExplorePanel from '../components/ExplorePanel';
import AreaCard from '../components/AreaCard';
import AboutModal from '../components/AboutModal';

export default function HomePage() {
  const loadData = useAtlasV2Store((s) => s.loadData);
  const ready = useAtlasV2Store((s) => s.ready);
  const error = useAtlasV2Store((s) => s.error);
  const selectedAreaIdx = useAtlasV2Store((s) => s.selectedAreaIdx);
  const names = useAtlasV2Store((s) => s.names);
  const meta = useAtlasV2Store((s) => s.meta);
  const mobileSheetExpanded = useAtlasV2Store((s) => s.mobileSheetExpanded);
  const setMobileSheetExpanded = useAtlasV2Store((s) => s.setMobileSheetExpanded);
  const setAboutOpen = useAtlasV2Store((s) => s.setAboutOpen);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const selectedLabel =
    selectedAreaIdx !== null && names && meta
      ? names[selectedAreaIdx] ?? meta.codes[selectedAreaIdx]
      : null;

  return (
    <div className="flex h-dvh w-screen flex-col overflow-hidden bg-ground text-ink">
      {/* Top Editorial Header */}
      <header className="z-30 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line bg-panel px-4 py-2.5 md:flex-nowrap md:px-5">
        <div className="flex items-baseline gap-2.5">
          <h1 className="font-display text-xl font-normal tracking-tight text-ink md:text-[22px]">
            The Breathing Isles
          </h1>
          <span className="hidden text-xs text-muted lg:inline">
            UK &amp; England Climate Action Decision Atlas
          </span>
        </div>

        <div className="order-3 w-full md:order-2 md:max-w-md md:flex-1">
          <SearchBox />
        </div>

        <div className="order-2 flex items-center gap-2 md:order-3">
          <button
            type="button"
            onClick={() => setAboutOpen(true)}
            className="rounded border border-line bg-panel px-3 py-1.5 text-xs font-medium text-ink hover:bg-ground"
          >
            Sources &amp; methods
          </button>
        </div>
      </header>

      {error && (
        <div className="border-b border-pressure/30 bg-pressure-soft px-4 py-2 text-xs text-pressure">
          {error}
        </div>
      )}

      {/* Main Split Workspace: ~65% Map Left, Structured Side Panel Right (Desktop) / Map + Sheet (Mobile) */}
      <main className="relative flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Map Region */}
        <section
          className={`relative min-h-0 w-full transition-all duration-200 md:h-full md:flex-1 ${
            mobileSheetExpanded ? 'h-[30%]' : 'h-[48%]'
          }`}
          aria-label="Interactive choropleth map"
        >
          <V2Map />
          {!ready && !error && (
            <div className="absolute inset-0 flex items-center justify-center bg-water/80 text-sm text-ink">
              Loading boundaries and England condition data…
            </div>
          )}
        </section>

        {/* Right Side Panel (Desktop) / Bottom Sheet (Mobile) */}
        <aside
          className={`flex min-h-0 w-full flex-col border-t border-line bg-panel md:h-full md:w-[420px] md:shrink-0 md:border-l md:border-t-0 lg:w-[445px] ${
            mobileSheetExpanded ? 'h-[70%]' : 'h-[52%]'
          }`}
          aria-label={selectedAreaIdx !== null ? 'Selected neighbourhood details' : 'Explore map layers'}
        >
          {/* Mobile sheet expand/collapse bar */}
          <div className="flex shrink-0 items-center justify-between border-b border-line bg-panel px-4 py-2 md:hidden">
            <span className="truncate text-xs font-semibold text-ink">
              {selectedLabel ? `Area card · ${selectedLabel}` : 'Explore layers'}
            </span>
            <button
              type="button"
              onClick={() => setMobileSheetExpanded(!mobileSheetExpanded)}
              className="rounded border border-line px-2 py-0.5 text-[11px] font-medium text-action"
            >
              {mobileSheetExpanded ? 'Show more map' : 'Expand panel'}
            </button>
          </div>

          <div className="quiet-scroll min-h-0 flex-1 overflow-y-auto">
            {selectedAreaIdx !== null ? <AreaCard /> : <ExplorePanel />}
          </div>
        </aside>
      </main>

      <AboutModal />
    </div>
  );
}
