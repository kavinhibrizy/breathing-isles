'use client';

import React from 'react';
import { useAtlasV2Store } from '../lib/atlasV2Store';

export default function StartScreen() {
  const ready = useAtlasV2Store((s) => s.ready);
  const startQuestionPollutedNoisy = useAtlasV2Store((s) => s.startQuestionPollutedNoisy);
  const startQuestionColdHomes = useAtlasV2Store((s) => s.startQuestionColdHomes);
  const startQuestionMyPlace = useAtlasV2Store((s) => s.startQuestionMyPlace);
  const dismissStartToExplore = useAtlasV2Store((s) => s.dismissStartToExplore);

  return (
    <div className="flex h-full flex-col justify-between space-y-3 p-3.5 sm:space-y-4 sm:p-6">
      <div className="space-y-2.5 sm:space-y-4">
        <div className="space-y-1 sm:space-y-1.5">
          <h2 className="font-display text-xl font-normal leading-snug text-ink sm:text-[26px]">
            Where should climate action start?
          </h2>
          <p className="text-xs leading-relaxed text-muted sm:text-sm">
            Pick a question to see what official records show, or look up the area where you live.
          </p>
        </div>

        <div className="space-y-2 sm:space-y-2.5" role="group" aria-label="Starting questions">
          <button
            type="button"
            disabled={!ready}
            onClick={startQuestionPollutedNoisy}
            className="block w-full rounded border border-line bg-ground px-3.5 py-2.5 text-left hover:border-ink/60 hover:bg-action-soft/40 focus:outline-none focus:ring-2 focus:ring-action/30 disabled:opacity-60 sm:px-4 sm:py-3.5"
          >
            <span className="block text-sm font-semibold leading-snug text-ink sm:text-[15px]">
              Where is it both noisy and polluted?
            </span>
            <span className="mt-0.5 block text-[11px] leading-snug text-muted sm:mt-1 sm:text-xs sm:leading-normal">
              Places in England facing high transport noise and fine-particle pollution (PM2.5) together.
            </span>
          </button>

          <button
            type="button"
            disabled={!ready}
            onClick={startQuestionColdHomes}
            className="block w-full rounded border border-line bg-ground px-3.5 py-2.5 text-left hover:border-ink/60 hover:bg-action-soft/40 focus:outline-none focus:ring-2 focus:ring-action/30 disabled:opacity-60 sm:px-4 sm:py-3.5"
          >
            <span className="block text-sm font-semibold leading-snug text-ink sm:text-[15px]">
              Where should cold homes be fixed first?
            </span>
            <span className="mt-0.5 block text-[11px] leading-snug text-muted sm:mt-1 sm:text-xs sm:leading-normal">
              Neighbourhoods in England with high fuel poverty and the largest modelled warmth benefits.
            </span>
          </button>

          <button
            type="button"
            disabled={!ready}
            onClick={startQuestionMyPlace}
            className="block w-full rounded border border-line bg-ground px-3.5 py-2.5 text-left hover:border-ink/60 hover:bg-action-soft/40 focus:outline-none focus:ring-2 focus:ring-action/30 disabled:opacity-60 sm:px-4 sm:py-3.5"
          >
            <span className="block text-sm font-semibold leading-snug text-ink sm:text-[15px]">
              What can be done where I live?
            </span>
            <span className="mt-0.5 block text-[11px] leading-snug text-muted sm:mt-1 sm:text-xs sm:leading-normal">
              Search by street, town, council, or area code to see your biggest issue and options.
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-0.5 sm:pt-1">
          <button
            type="button"
            disabled={!ready}
            onClick={() => useAtlasV2Store.getState().startStoryTour()}
            className="inline-flex items-center rounded border border-action bg-action px-3.5 py-1.5 text-xs font-medium text-white hover:bg-action/90 focus:outline-none focus:ring-2 focus:ring-action/30 disabled:opacity-60"
          >
            Take the 2-minute tour
          </button>
          <button
            type="button"
            disabled={!ready}
            onClick={dismissStartToExplore}
            className="inline-flex items-center rounded border border-line bg-panel px-3 py-1.5 text-xs font-medium text-ink hover:border-ink/60 hover:bg-ground focus:outline-none focus:ring-2 focus:ring-action/30 disabled:opacity-60"
          >
            Explore the map
          </button>
        </div>
      </div>

      <p className="border-t border-line pt-2 text-[11px] leading-snug text-muted sm:pt-3 sm:leading-relaxed">
        Explore, Combine and Priority stay available as tabs once you begin. Future values are
        modelled 2025–2050 estimates alongside official England baselines.
      </p>
    </div>
  );
}
