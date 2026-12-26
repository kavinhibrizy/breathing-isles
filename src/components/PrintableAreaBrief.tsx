'use client';

import React, { useMemo } from 'react';
import { useAtlasV2Store } from '../lib/atlasV2Store';
import { buildAreaPrintBriefData } from '../lib/v2Analysis';

export default function PrintableAreaBrief() {
  const selectedAreaIdx = useAtlasV2Store((s) => s.selectedAreaIdx);
  const meta = useAtlasV2Store((s) => s.meta);
  const condMeta = useAtlasV2Store((s) => s.condMeta);
  const actionsData = useAtlasV2Store((s) => s.actionsData);
  const names = useAtlasV2Store((s) => s.names);
  const decodedAreas = useAtlasV2Store((s) => s.decodedAreas);
  const decodedCond = useAtlasV2Store((s) => s.decodedCond);
  const columnCache = useAtlasV2Store((s) => s.columnCache);

  const brief = useMemo(() => {
    if (selectedAreaIdx === null || !meta || !decodedAreas) return null;
    return buildAreaPrintBriefData(
      selectedAreaIdx,
      decodedAreas,
      meta,
      decodedCond,
      condMeta,
      actionsData,
      names,
      columnCache
    );
  }, [
    selectedAreaIdx,
    decodedAreas,
    meta,
    decodedCond,
    condMeta,
    actionsData,
    names,
    columnCache,
  ]);

  if (!brief) return null;

  return (
    <article
      aria-label="Printable one-page neighbourhood brief"
      className="hidden print:block bg-white text-ink font-sans text-[9.25px] leading-[1.25]"
    >
      {/* Document Header */}
      <header className="flex items-start justify-between gap-4 border-b border-ink pb-1.5">
        <div>
          <div className="text-[9px] font-medium text-muted">
            The Breathing Isles · One-page neighbourhood brief
          </div>
          <h1 className="font-display text-lg font-normal leading-tight text-ink">
            {brief.areaName}
          </h1>
          <div className="text-[9.5px] text-muted">
            {brief.laName} · {brief.countryName} ·{' '}
            <span className="tabular-nums font-medium text-ink">
              {brief.population.toLocaleString('en-GB')}
            </span>{' '}
            residents (2021)
          </div>
        </div>
        <div className="text-right text-[9px] tabular-nums text-muted">
          <div className="font-semibold text-ink">{brief.code}</div>
          <div>Options checked {brief.actionsLastCheckedFormatted}</div>
        </div>
      </header>

      {/* 1. Summary */}
      <section className="mt-1.5 rounded border border-line bg-ground px-2.5 py-1.5">
        <h2 className="text-[10px] font-semibold text-ink">Summary</h2>
        <p className="mt-0.5 text-ink">
          <span className="font-semibold">Biggest issue here: </span>
          {brief.issueLine}
        </p>
        <p className="mt-0.5 text-ink">
          <span className="font-semibold">First option to consider: </span>
          {brief.optionLine}
        </p>
        <p className="mt-0.5 text-[9px] text-muted">
          <span className="font-semibold text-ink">Income context: </span>
          {brief.incomeLine}
        </p>
      </section>

      {/* 2. Figures (Current Conditions + Modelled 2025-2050 Side by Side) */}
      <section className="mt-1.5 grid grid-cols-12 gap-2.5">
        {/* Left: Current Conditions */}
        <div className="col-span-5 rounded border border-line p-2">
          <div className="flex items-baseline justify-between gap-2 border-b border-line pb-1">
            <h2 className="text-[10px] font-semibold text-ink">Current conditions</h2>
            <span className="text-[8.5px] text-muted">England baselines</span>
          </div>
          {!brief.isEngland ? (
            <p className="mt-1 text-[9px] text-muted">
              <span className="font-semibold text-ink">Condition data not yet added.</span> Current
              pressure datasets presently cover England only.
            </p>
          ) : (
            <div className="mt-1 space-y-1">
              {brief.conditions.map((row) => (
                <div key={row.key} className="border-b border-line/60 pb-0.5 last:border-b-0 last:pb-0">
                  <div className="flex items-baseline justify-between gap-1">
                    <span className="font-medium text-ink">{row.label}</span>
                    <span className="tabular-nums font-semibold text-ink">
                      {row.formattedValue}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-1 text-[8.5px] text-muted">
                    <span>{row.verdict}</span>
                    <span className="tabular-nums">{row.typicalText}</span>
                  </div>
                  {row.noteTag && <div className="text-[8.5px] text-muted">{row.noteTag}</div>}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Modelled 2025-2050 Benefits & Costs */}
        <div className="col-span-7 rounded border border-line p-2">
          <div className="flex items-baseline justify-between gap-2 border-b border-line pb-1">
            <h2 className="text-[10px] font-semibold text-ink">
              Modelled 2025–2050 impacts (£ per person)
            </h2>
            <span className="tabular-nums text-[9.5px] font-semibold text-ink">
              Net total: {brief.netPerPersonFormatted}
            </span>
          </div>
          <div className="mt-1 flex justify-between text-[8.5px] tabular-nums text-muted">
            <span>Area net total: {brief.areaTotalFormatted}</span>
            <span>UK typical net benefit: {brief.englandMedianNetFormatted}</span>
          </div>
          <div className="mt-1 grid grid-cols-2 gap-x-2.5 gap-y-0.5 tabular-nums">
            {brief.cobensRows.map((row) => (
              <div
                key={row.key}
                className="flex items-baseline justify-between gap-1 border-b border-line/50 py-0.5"
              >
                <span className="truncate text-ink">{row.label}</span>
                <span
                  className={`shrink-0 font-semibold ${
                    !Number.isFinite(row.valPerPerson) || row.isNearZero
                      ? 'text-muted'
                      : row.valPerPerson < 0
                        ? 'text-pressure'
                        : 'text-action'
                  }`}
                >
                  {row.formattedPerPerson}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Options to consider */}
      <section className="mt-1.5 rounded border border-line p-2">
        <div className="flex items-baseline justify-between gap-2 border-b border-line pb-1">
          <h2 className="text-[10px] font-semibold text-ink">Options to consider</h2>
          <span className="text-[8.5px] text-muted">
            Verified rules matched · last checked {brief.actionsLastCheckedFormatted}
          </span>
        </div>

        {brief.options.length === 0 ? (
          <p className="mt-1 text-[9px] text-muted">
            {brief.isEngland
              ? 'No action rules in actions.json match the thresholds for this neighbourhood.'
              : 'No rule applies here yet: verified action rules currently cover England only.'}
          </p>
        ) : (
          <div className="mt-1 space-y-1">
            {brief.options.map((opt) => (
              <div key={opt.id} className="border-b border-line/60 pb-1 last:border-b-0 last:pb-0">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold text-ink">{opt.issue}</span>
                  <span className="text-[8.5px] text-muted">
                    Checked {opt.lastCheckedFormatted} · {opt.sourceTitle}
                  </span>
                </div>
                <p className="text-[9px] text-ink">
                  <span className="font-semibold">Who can act:</span> {opt.whoCanAct}.{' '}
                  <span className="font-semibold">Action:</span> {opt.action}
                </p>
                <p className="text-[8.5px] text-muted">
                  <span className="font-semibold text-ink">Trade-off:</span> {opt.tradeOff} ·{' '}
                  <span className="font-semibold text-ink">Source:</span>{' '}
                  <span className="[overflow-wrap:anywhere]">{opt.sourceUrl}</span>
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4. Limitations & Attribution */}
      <footer className="mt-1.5 rounded border border-line bg-ground px-2.5 py-1.5 text-[8.5px] leading-[1.25] text-muted">
        <div className="font-semibold text-ink">Limitations &amp; sources</div>
        <ul className="mt-0.5 list-disc space-y-0.5 pl-4">
          {brief.limitations.map((lim, i) => (
            <li key={i}>{lim}</li>
          ))}
        </ul>
        <p className="mt-0.5 text-ink">{brief.creditLine}</p>
      </footer>
    </article>
  );
}
