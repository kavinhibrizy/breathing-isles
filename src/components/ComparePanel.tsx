'use client';

import React, { useMemo, useState } from 'react';
import { useAtlasV2Store, type SearchHit } from '../lib/atlasV2Store';
import { formatCheckedIsoDate } from '../lib/formatters';
import {
  buildComparisonReport,
  type CompareTarget,
} from '../lib/v2Analysis';

function targetFromHit(hit: SearchHit): CompareTarget {
  return hit.kind === 'area' ? { kind: 'area', idx: hit.idx } : { kind: 'la', laIdx: hit.idx };
}

function CompareSlotPicker({
  slot,
  selectedLabel,
  selectedSubtitle,
  hasSelection,
  onPick,
  onClear,
  onFocusMap,
}: {
  slot: 'A' | 'B';
  selectedLabel: string | null;
  selectedSubtitle: string | null;
  hasSelection: boolean;
  onPick: (t: CompareTarget) => void;
  onClear: () => void;
  onFocusMap: () => void;
}) {
  const searchPlaces = useAtlasV2Store((s) => s.searchPlaces);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);

  const hits = useMemo(() => {
    if (query.trim().length < 2) return [];
    return searchPlaces(query, 8);
  }, [query, searchPlaces]);

  return (
    <div className="rounded border border-line bg-ground p-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-ink">Place {slot}</span>
        {hasSelection && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onFocusMap}
              className="text-[11px] font-medium text-action underline underline-offset-2"
            >
              Show on map
            </button>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                onClear();
              }}
              className="text-[11px] text-muted underline underline-offset-2 hover:text-ink"
            >
              Change
            </button>
          </div>
        )}
      </div>

      {hasSelection && selectedLabel ? (
        <div className="mt-1.5">
          <div className="text-sm font-semibold text-ink">{selectedLabel}</div>
          <div className="text-[11px] text-muted">{selectedSubtitle}</div>
        </div>
      ) : (
        <div className="relative mt-2">
          <input
            type="search"
            value={query}
            placeholder={`Search area or council for ${slot}`}
            aria-label={`Search place ${slot} (neighbourhood or local authority)`}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => window.setTimeout(() => setOpen(false), 150)}
            className="w-full rounded border border-line bg-panel px-2.5 py-1.5 text-xs text-ink placeholder:text-muted/80 focus:border-action focus:outline-none"
          />
          {open && hits.length > 0 && (
            <ul className="quiet-scroll absolute left-0 right-0 top-full z-40 mt-1 max-h-56 overflow-y-auto rounded border border-line bg-panel py-1 shadow-sm">
              {hits.map((hit) => (
                <li key={`${hit.kind}-${hit.code}-${hit.idx}`}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onPick(targetFromHit(hit));
                      setQuery('');
                      setOpen(false);
                    }}
                    className="block w-full px-2.5 py-1.5 text-left hover:bg-action-soft/60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-ink">{hit.label}</span>
                      <span className="text-[10px] text-muted">
                        {hit.kind === 'la' ? 'Council' : 'Neighbourhood'}
                      </span>
                    </div>
                    <div className="text-[11px] text-muted">{hit.sublabel}</div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export default function ComparePanel() {
  const ready = useAtlasV2Store((s) => s.ready);
  const meta = useAtlasV2Store((s) => s.meta);
  const condMeta = useAtlasV2Store((s) => s.condMeta);
  const actionsData = useAtlasV2Store((s) => s.actionsData);
  const names = useAtlasV2Store((s) => s.names);
  const decodedAreas = useAtlasV2Store((s) => s.decodedAreas);
  const decodedCond = useAtlasV2Store((s) => s.decodedCond);
  const columnCache = useAtlasV2Store((s) => s.columnCache);
  const codeToIndex = useAtlasV2Store((s) => s.codeToIndex);

  const compareTargetA = useAtlasV2Store((s) => s.compareTargetA);
  const compareTargetB = useAtlasV2Store((s) => s.compareTargetB);

  const setCompareTarget = useAtlasV2Store((s) => s.setCompareTarget);
  const swapCompareTargets = useAtlasV2Store((s) => s.swapCompareTargets);
  const focusCompareTarget = useAtlasV2Store((s) => s.focusCompareTarget);

  const report = useMemo(() => {
    if (!compareTargetA || !compareTargetB || !decodedAreas || !meta) return null;
    return buildComparisonReport(
      compareTargetA,
      compareTargetB,
      decodedAreas,
      meta,
      decodedCond,
      condMeta,
      actionsData,
      names,
      columnCache
    );
  }, [
    compareTargetA,
    compareTargetB,
    decodedAreas,
    meta,
    decodedCond,
    condMeta,
    actionsData,
    names,
    columnCache,
  ]);

  if (!ready || !meta || !condMeta || !decodedAreas || !names) {
    return <div className="p-5 text-sm text-muted">Loading comparison tools…</div>;
  }

  const labelForTarget = (target: CompareTarget | null) => {
    if (!target) return { label: null, subtitle: null };
    if (target.kind === 'area') {
      const name = names[target.idx] ?? meta.codes[target.idx];
      const laName = meta.localAuthorities[decodedAreas.laIdx[target.idx]]?.name ?? '';
      return {
        label: name,
        subtitle: `${laName} · ${meta.codes[target.idx]} · ${decodedAreas.population[target.idx].toLocaleString('en-GB')} residents`,
      };
    }
    const la = meta.localAuthorities[target.laIdx];
    return {
      label: la.name,
      subtitle: `Local authority · ${la.totalAreas.toLocaleString('en-GB')} neighbourhoods · ${la.population.toLocaleString('en-GB')} residents`,
    };
  };

  const infoA = labelForTarget(compareTargetA);
  const infoB = labelForTarget(compareTargetB);

  const loadSampleAreas = () => {
    const idxA = codeToIndex.get('E01000946'); // Camden 021B
    const idxB = codeToIndex.get('E01025105'); // Lancaster 019A
    if (idxA !== undefined && idxB !== undefined) {
      setCompareTarget('A', { kind: 'area', idx: idxA });
      setCompareTarget('B', { kind: 'area', idx: idxB });
    }
  };

  const loadSampleCouncils = () => {
    const laA = meta.localAuthorities.findIndex((la) => la.name === 'Camden');
    const laB = meta.localAuthorities.findIndex((la) => la.name === 'North Norfolk');
    if (laA >= 0 && laB >= 0) {
      setCompareTarget('A', { kind: 'la', laIdx: laA });
      setCompareTarget('B', { kind: 'la', laIdx: laB });
    }
  };

  return (
    <div className="space-y-4 p-4 md:p-5">
      <div className="flex items-start justify-between gap-2 text-xs text-muted">
        <p>
          Compare two neighbourhoods or two councils per person. Search below or click areas directly on
          the map.
        </p>
        {compareTargetA && compareTargetB && (
          <button
            type="button"
            onClick={swapCompareTargets}
            className="shrink-0 rounded border border-line bg-panel px-2 py-1 text-[11px] font-medium text-ink hover:bg-ground"
          >
            Swap A and B
          </button>
        )}
      </div>

      {/* Place A & Place B Pickers */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <CompareSlotPicker
          slot="A"
          selectedLabel={infoA.label}
          selectedSubtitle={infoA.subtitle}
          hasSelection={Boolean(compareTargetA)}
          onPick={(t) => setCompareTarget('A', t)}
          onClear={() => setCompareTarget('A', null)}
          onFocusMap={() => compareTargetA && focusCompareTarget(compareTargetA)}
        />
        <CompareSlotPicker
          slot="B"
          selectedLabel={infoB.label}
          selectedSubtitle={infoB.subtitle}
          hasSelection={Boolean(compareTargetB)}
          onPick={(t) => setCompareTarget('B', t)}
          onClear={() => setCompareTarget('B', null)}
          onFocusMap={() => compareTargetB && focusCompareTarget(compareTargetB)}
        />
      </div>

      {/* Quick example pairs when either slot is empty */}
      {(!compareTargetA || !compareTargetB) && (
        <div className="rounded border border-line bg-ground p-3 text-xs">
          <div className="font-semibold text-ink">Try an example pair</div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={loadSampleAreas}
              className="rounded border border-line bg-panel px-2.5 py-1.5 text-left text-xs text-ink hover:border-ink/50 hover:bg-action-soft/35"
            >
              Camden 021B vs Lancaster 019A (neighbourhoods)
            </button>
            <button
              type="button"
              onClick={loadSampleCouncils}
              className="rounded border border-line bg-panel px-2.5 py-1.5 text-left text-xs text-ink hover:border-ink/50 hover:bg-action-soft/35"
            >
              Camden vs North Norfolk (councils)
            </button>
          </div>
        </div>
      )}

      {/* Full Side-by-Side Comparison */}
      {report && (
        <div className="space-y-5">
          {report.mixedGranularity && (
            <div className="rounded border border-pressure/35 bg-pressure-soft/60 px-3 py-2 text-xs text-ink">
              You are comparing one neighbourhood against an entire local council. All money figures
              are per person, though council baselines average across many neighbourhoods.
            </div>
          )}

          {/* Small-difference summary banner */}
          <div className="rounded border border-line bg-ground px-3 py-2 text-xs text-muted">
            <span className="font-semibold text-ink">Small differences flagged:</span>{' '}
            {report.tooSmallConditionCount} of {report.conditionRows.length} current conditions and{' '}
            {report.tooSmallCobensCount} of {report.cobensRows.length} modelled 2025–2050 categories
            are too close to separate reliably between these two places.
          </div>

          {/* 1. Current conditions */}
          <section aria-labelledby="cmp-cond-heading" className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <h3 id="cmp-cond-heading" className="text-xs font-semibold text-ink">
                Current conditions
              </h3>
              <span className="text-[11px] text-muted">England baselines</span>
            </div>

            <div className="divide-y divide-line overflow-hidden rounded border border-line bg-panel text-xs">
              <div className="grid grid-cols-12 gap-2 bg-ground px-3 py-1.5 text-[11px] font-semibold text-muted">
                <span className="col-span-4">Measure</span>
                <span className="col-span-3 truncate text-right">{report.placeA.title}</span>
                <span className="col-span-3 truncate text-right">{report.placeB.title}</span>
                <span className="col-span-2 text-right">Note</span>
              </div>
              {report.conditionRows.map((row) => (
                <div key={row.key} className="px-3 py-2">
                  <div className="grid grid-cols-12 items-baseline gap-2 tabular-nums">
                    <span className="col-span-4 font-medium text-ink">{row.label}</span>
                    <span className="col-span-3 text-right font-semibold text-ink">
                      {row.formattedA}
                    </span>
                    <span className="col-span-3 text-right font-semibold text-ink">
                      {row.formattedB}
                    </span>
                    <span
                      className={`col-span-2 text-right text-[11px] ${
                        row.tooSmallToMatter ? 'text-muted' : 'font-medium text-action'
                      }`}
                    >
                      {row.diffFormatted}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted">{row.noteText}</p>
                </div>
              ))}
            </div>
          </section>

          {/* 2. Modelled 2025-2050 Benefits & Costs (£ per person) */}
          <section aria-labelledby="cmp-cob-heading" className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <h3 id="cmp-cob-heading" className="text-xs font-semibold text-ink">
                Modelled 2025–2050 benefits &amp; costs (£ per person)
              </h3>
              <span className="text-[11px] text-muted">Present value</span>
            </div>

            <div className="divide-y divide-line overflow-hidden rounded border border-line bg-panel text-xs">
              <div className="grid grid-cols-12 gap-2 bg-ground px-3 py-1.5 text-[11px] font-semibold text-muted">
                <span className="col-span-4">Category</span>
                <span className="col-span-3 truncate text-right">{report.placeA.title}</span>
                <span className="col-span-3 truncate text-right">{report.placeB.title}</span>
                <span className="col-span-2 text-right">Gap</span>
              </div>
              {report.cobensRows.map((row) => (
                <div
                  key={row.key}
                  className={`px-3 py-2 ${row.key === 'sum' ? 'bg-ground/60' : ''}`}
                >
                  <div className="grid grid-cols-12 items-baseline gap-2 tabular-nums">
                    <span
                      className={`col-span-4 text-ink ${
                        row.key === 'sum' ? 'font-semibold' : 'font-medium'
                      }`}
                    >
                      {row.label}
                    </span>
                    <span
                      className={`col-span-3 text-right font-semibold ${
                        !Number.isFinite(row.valA)
                          ? 'text-muted'
                          : row.valA < 0
                            ? 'text-pressure'
                            : row.valA > 0
                              ? 'text-action'
                              : 'text-ink'
                      }`}
                    >
                      {row.formattedA}
                    </span>
                    <span
                      className={`col-span-3 text-right font-semibold ${
                        !Number.isFinite(row.valB)
                          ? 'text-muted'
                          : row.valB < 0
                            ? 'text-pressure'
                            : row.valB > 0
                              ? 'text-action'
                              : 'text-ink'
                      }`}
                    >
                      {row.formattedB}
                    </span>
                    <span
                      className={`col-span-2 text-right text-[11px] ${
                        row.tooSmallToMatter ? 'text-muted' : 'font-medium text-ink'
                      }`}
                    >
                      {row.diffFormatted}
                    </span>
                  </div>
                  {row.tooSmallToMatter && (
                    <p className="mt-0.5 text-[11px] text-muted">{row.noteText}</p>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* 3. Options to consider */}
          <section aria-labelledby="cmp-opt-heading" className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <h3 id="cmp-opt-heading" className="text-xs font-semibold text-ink">
                Options to consider
              </h3>
              {actionsData && (
                <span className="text-[11px] text-muted">
                  Checked {formatCheckedIsoDate(actionsData.lastChecked)}
                </span>
              )}
            </div>

            {report.actionSummaries.length === 0 ? (
              <div className="rounded border border-line bg-ground p-3 text-xs text-muted">
                No verified action rules match thresholds in either selected place (rules currently
                apply to England only).
              </div>
            ) : (
              <div className="space-y-2">
                {report.actionSummaries.map((item) => (
                  <article
                    key={item.rule.id}
                    className="space-y-1.5 rounded border border-line bg-ground p-3 text-xs"
                  >
                    <div className="font-semibold text-action">{item.rule.issue}</div>
                    <div className="grid grid-cols-2 gap-2 text-[11px] tabular-nums">
                      <div className="rounded border border-line bg-panel px-2 py-1">
                        <span className="font-medium text-ink">{report.placeA.title}: </span>
                        <span className="text-muted">
                          {item.aTotalAreas === 1
                            ? item.aMatchedAreas > 0
                              ? 'Applies'
                              : 'Does not apply'
                            : `${item.aMatchedAreas.toLocaleString('en-GB')} of ${item.aTotalAreas.toLocaleString('en-GB')} areas`}
                        </span>
                      </div>
                      <div className="rounded border border-line bg-panel px-2 py-1">
                        <span className="font-medium text-ink">{report.placeB.title}: </span>
                        <span className="text-muted">
                          {item.bTotalAreas === 1
                            ? item.bMatchedAreas > 0
                              ? 'Applies'
                              : 'Does not apply'
                            : `${item.bMatchedAreas.toLocaleString('en-GB')} of ${item.bTotalAreas.toLocaleString('en-GB')} areas`}
                        </span>
                      </div>
                    </div>
                    <p className="text-ink">{item.rule.action}</p>
                    <div className="text-[11px] text-muted">
                      <span className="font-semibold text-ink">Who can act:</span> {item.rule.whoCanAct} ·{' '}
                      {item.rule.sourceUrl.startsWith('https://') ? (
                        <a
                          href={item.rule.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-action underline underline-offset-2"
                        >
                          {item.rule.sourceTitle}
                        </a>
                      ) : (
                        <span>{item.rule.sourceTitle}</span>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
