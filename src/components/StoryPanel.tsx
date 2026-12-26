'use client';

import React, { useMemo } from 'react';
import { useAtlasV2Store } from '../lib/atlasV2Store';
import { buildStoryChapters } from '../lib/v2Analysis';

export default function StoryPanel() {
  const ready = useAtlasV2Store((s) => s.ready);
  const meta = useAtlasV2Store((s) => s.meta);
  const condMeta = useAtlasV2Store((s) => s.condMeta);
  const storyStep = useAtlasV2Store((s) => s.storyStep);

  const setStoryStep = useAtlasV2Store((s) => s.setStoryStep);
  const nextStoryStep = useAtlasV2Store((s) => s.nextStoryStep);
  const prevStoryStep = useAtlasV2Store((s) => s.prevStoryStep);
  const skipStoryTour = useAtlasV2Store((s) => s.skipStoryTour);

  const chapters = useMemo(() => {
    if (!meta || !condMeta) return [];
    return buildStoryChapters(meta, condMeta);
  }, [meta, condMeta]);

  if (!ready || !meta || !condMeta || chapters.length === 0) {
    return <div className="p-5 text-sm text-muted">Loading guided tour…</div>;
  }

  const chapter = chapters[Math.max(0, Math.min(chapters.length - 1, storyStep))];
  const isFirst = storyStep === 0;
  const isLast = storyStep === chapters.length - 1;

  return (
    <div className="flex h-full flex-col justify-between space-y-4 p-4 sm:p-6">
      <div className="space-y-4">
        {/* Progress bar & chapter indicator */}
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-semibold text-action">{chapter.stepLabel}</span>
          <div className="flex items-center gap-1.5" role="group" aria-label="Story chapters">
            {chapters.map((ch, idx) => {
              const active = idx === storyStep;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setStoryStep(idx)}
                  aria-label={`Go to ${ch.stepLabel}: ${ch.headline}`}
                  aria-current={active ? 'step' : undefined}
                  className={`h-2 rounded-full transition-all ${
                    active ? 'w-6 bg-action' : 'w-2 bg-line hover:bg-muted'
                  }`}
                />
              );
            })}
          </div>
        </div>

        {/* Approved computed headline + 2 plain sentences */}
        <div className="space-y-3">
          <h2 className="font-display text-2xl font-normal leading-snug text-ink sm:text-[26px]">
            {chapter.headline}
          </h2>

          <div className="inline-block rounded border border-line bg-ground px-2.5 py-1 text-[11px] font-medium text-muted">
            {chapter.scopeNote}
          </div>

          <div className="space-y-2.5 text-sm leading-relaxed text-ink">
            {chapter.sentences.map((sentence, idx) => (
              <p key={idx}>{sentence}</p>
            ))}
          </div>
        </div>

        {isLast && (
          <div className="rounded border border-action/30 bg-action-soft/50 p-3 text-xs text-ink">
            Click <span className="font-semibold">Next</span> below to open{' '}
            <span className="font-semibold">Find your place</span> and search your neighbourhood.
          </div>
        )}
      </div>

      {/* Back, Skip and Next always visible */}
      <div className="flex items-center justify-between gap-2 border-t border-line pt-4">
        <button
          type="button"
          onClick={prevStoryStep}
          disabled={isFirst}
          className="rounded border border-line bg-panel px-3.5 py-2 text-xs font-medium text-ink hover:bg-ground disabled:cursor-not-allowed disabled:opacity-40"
        >
          Back
        </button>

        <button
          type="button"
          onClick={skipStoryTour}
          className="rounded border border-line bg-panel px-3 py-2 text-xs font-medium text-muted hover:border-ink/40 hover:text-ink"
        >
          Skip
        </button>

        <button
          type="button"
          onClick={nextStoryStep}
          className="rounded border border-action bg-action px-4 py-2 text-xs font-semibold text-white hover:bg-action/90"
        >
          Next
        </button>
      </div>
    </div>
  );
}
