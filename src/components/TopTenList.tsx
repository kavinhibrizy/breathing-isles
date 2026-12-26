'use client';

import React from 'react';
import type { TopAreaEntry } from '../lib/v2Analysis';

export default function TopTenList({
  title,
  sortedByText,
  entries,
  onSelectArea,
}: {
  title: string;
  sortedByText: string;
  entries: TopAreaEntry[];
  onSelectArea: (idx: number) => void;
}) {
  if (entries.length === 0) {
    return (
      <div className="rounded border border-line bg-ground p-3 text-xs text-muted">
        <div className="font-semibold text-ink">{title}</div>
        <p className="mt-1">No English neighbourhoods match this selection right now.</p>
      </div>
    );
  }

  return (
    <div className="space-y-2 rounded border border-line bg-ground p-3 text-xs">
      <div>
        <div className="font-semibold text-ink">{title}</div>
        <p className="mt-0.5 text-[11px] text-muted">{sortedByText}</p>
      </div>

      <ol className="divide-y divide-line overflow-hidden rounded border border-line bg-panel">
        {entries.map((entry, rank) => (
          <li key={entry.code}>
            <button
              type="button"
              onClick={() => onSelectArea(entry.idx)}
              className="flex w-full items-start justify-between gap-2 px-2.5 py-2 text-left hover:bg-action-soft/45 focus:bg-action-soft/45 focus:outline-none"
            >
              <div className="min-w-0">
                <div className="flex items-baseline gap-1.5">
                  <span className="w-4 shrink-0 tabular-nums text-[11px] font-medium text-muted">
                    {rank + 1}.
                  </span>
                  <span className="truncate font-medium text-ink">{entry.name}</span>
                </div>
                <div className="pl-5.5 truncate text-[11px] text-muted">{entry.laName}</div>
              </div>
              <div className="shrink-0 text-right tabular-nums">
                <div className="font-semibold text-ink">{entry.primaryText}</div>
                <div className="text-[11px] text-muted">{entry.secondaryText}</div>
              </div>
            </button>
          </li>
        ))}
      </ol>

      <p className="text-[11px] text-muted">Small differences in rank are not meaningful.</p>
    </div>
  );
}
