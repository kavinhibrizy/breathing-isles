'use client';

import React, { useMemo } from 'react';
import { CONDITION_GROUPS, useAtlasV2Store } from '../lib/atlasV2Store';
import {
  formatConditionThreshold,
  formatGbpPerPerson,
  formatLayerRefInfo,
  formatResidentsCount,
  formatTotalBillionsOrMillions,
} from '../lib/formatters';
import {
  ADDABLE_MONEY_KEYS,
  BIVARIATE_COLORS,
  BIVARIATE_MONEY_KEYS,
  COMBINE_PRESETS,
  describeBivariateCell,
  getTop10CombineCellAreas,
  type LayerRef,
} from '../lib/v2Analysis';
import TopTenList from './TopTenList';

function serializeLayerRef(ref: LayerRef): string {
  return `${ref.kind}:${ref.key}`;
}

function parseLayerRef(value: string): LayerRef {
  const [kind, key] = value.split(':');
  if (kind === 'condition') {
    return { kind: 'condition', key: key as Extract<LayerRef, { kind: 'condition' }>['key'] };
  }
  return { kind: 'cobens', key: key as Extract<LayerRef, { kind: 'cobens' }>['key'] };
}

export default function CombinePanel() {
  const ready = useAtlasV2Store((s) => s.ready);
  const meta = useAtlasV2Store((s) => s.meta);
  const condMeta = useAtlasV2Store((s) => s.condMeta);
  const names = useAtlasV2Store((s) => s.names);
  const decodedAreas = useAtlasV2Store((s) => s.decodedAreas);
  const cobensUnit = useAtlasV2Store((s) => s.cobensUnit);

  const combineMode = useAtlasV2Store((s) => s.combineMode);
  const combineLayerA = useAtlasV2Store((s) => s.combineLayerA);
  const combineLayerB = useAtlasV2Store((s) => s.combineLayerB);
  const bivariateCellFilter = useAtlasV2Store((s) => s.bivariateCellFilter);
  const bivariateCellHover = useAtlasV2Store((s) => s.bivariateCellHover);
  const combineResult = useAtlasV2Store((s) => s.combineResult);

  const setCombineMode = useAtlasV2Store((s) => s.setCombineMode);
  const setCombineLayerA = useAtlasV2Store((s) => s.setCombineLayerA);
  const setCombineLayerB = useAtlasV2Store((s) => s.setCombineLayerB);
  const applyCombinePreset = useAtlasV2Store((s) => s.applyCombinePreset);
  const setBivariateCellFilter = useAtlasV2Store((s) => s.setBivariateCellFilter);
  const setBivariateCellHover = useAtlasV2Store((s) => s.setBivariateCellHover);
  const setCobensUnit = useAtlasV2Store((s) => s.setCobensUnit);
  const selectArea = useAtlasV2Store((s) => s.selectArea);

  const topTenBothHigh = useMemo(() => {
    if (!combineResult || combineResult.mode !== 'bivariate' || !decodedAreas || !meta || !names) {
      return { sortedByText: '', entries: [] };
    }
    return getTop10CombineCellAreas(combineResult, decodedAreas, meta, condMeta, names, 8, 10);
  }, [combineResult, decodedAreas, meta, condMeta, names]);

  if (!ready || !meta || !condMeta || !combineResult) {
    return <div className="p-5 text-sm text-muted">Loading combine tools…</div>;
  }

  const infoA = formatLayerRefInfo(combineLayerA, meta, condMeta);
  const infoB = formatLayerRefInfo(combineLayerB, meta, condMeta);

  const renderSelectOptions = (allowConditions: boolean, allowSum: boolean) => {
    const moneyKeys = allowSum ? BIVARIATE_MONEY_KEYS : ADDABLE_MONEY_KEYS;
    return (
      <>
        {allowConditions && (
          <optgroup label="Current conditions (England only)">
            {CONDITION_GROUPS.flatMap((g) => g.keys).map((k) => {
              const c = condMeta.columns.find((col) => col.key === k)!;
              return (
                <option key={`condition:${k}`} value={`condition:${k}`}>
                  {c.label} ({c.sourceYear})
                </option>
              );
            })}
          </optgroup>
        )}
        <optgroup label="Modelled 2025–2050 (£)">
          {moneyKeys.map((k) => {
            const c = meta.columns.find((col) => col.key === k)!;
            return (
              <option key={`cobens:${k}`} value={`cobens:${k}`}>
                {c.label}
              </option>
            );
          })}
        </optgroup>
      </>
    );
  };

  const formatBreak = (ref: LayerRef, val: number): string => {
    if (ref.kind === 'condition') {
      return formatConditionThreshold(val, ref.key);
    }
    return cobensUnit === 'per_area'
      ? formatTotalBillionsOrMillions(val, false)
      : `${formatGbpPerPerson(val, false)} per person`;
  };

  const activeCell = bivariateCellHover ?? bivariateCellFilter;
  const displayCellIdx = activeCell !== null ? activeCell : 8;
  const cellSummary =
    combineResult.mode === 'bivariate'
      ? describeBivariateCell(displayCellIdx, combineResult, meta, condMeta)
      : null;

  return (
    <div className="space-y-4 p-4 md:p-5">
      {/* Combine mode switch */}
      <div>
        <div className="mb-1.5 text-xs font-medium text-muted">How to combine two layers</div>
        <div className="grid grid-cols-2 rounded border border-line bg-ground p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setCombineMode('bivariate')}
            aria-pressed={combineMode === 'bivariate'}
            className={`rounded px-2.5 py-2 text-center font-medium ${
              combineMode === 'bivariate'
                ? 'bg-panel text-ink shadow-sm ring-1 ring-line'
                : 'text-muted hover:text-ink'
            }`}
          >
            Where both are high
          </button>
          <button
            type="button"
            onClick={() => setCombineMode('total')}
            aria-pressed={combineMode === 'total'}
            className={`rounded px-2.5 py-2 text-center font-medium ${
              combineMode === 'total'
                ? 'bg-panel text-ink shadow-sm ring-1 ring-line'
                : 'text-muted hover:text-ink'
            }`}
          >
            Total value
          </button>
        </div>
        <p className="mt-1.5 text-[11px] text-muted">
          {combineMode === 'total'
            ? 'Adds two 2025–2050 money layers together across the UK. Switch to "Where both are high" to cross conditions with benefits.'
            : 'Crosses any two layers by lowest, middle, and highest thirds—two conditions, two money layers, or one of each.'}
        </p>
      </div>

      {/* Ready-made questions */}
      <div>
        <div className="mb-1.5 text-xs font-semibold text-ink">Ready-made questions</div>
        <div className="flex flex-wrap gap-1.5">
          {COMBINE_PRESETS.map((preset) => {
            const active =
              combineMode === 'bivariate' &&
              combineLayerA.kind === preset.layerA.kind &&
              combineLayerA.key === preset.layerA.key &&
              combineLayerB.kind === preset.layerB.kind &&
              combineLayerB.key === preset.layerB.key;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyCombinePreset(preset.id)}
                aria-pressed={active}
                className={`rounded border px-2.5 py-1 text-xs ${
                  active
                    ? 'border-ink bg-ink text-white font-medium'
                    : 'border-line bg-panel text-ink hover:border-muted hover:bg-ground'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Exact two-layer pickers */}
      <div className="space-y-3 rounded border border-line bg-ground p-3">
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <label htmlFor="combine-layer-a" className="text-xs font-semibold text-ink">
              First layer {combineMode === 'bivariate' ? '(across)' : '(money)'}
            </label>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                infoA.isCondition
                  ? 'bg-pressure-soft text-pressure'
                  : 'bg-action-soft text-action'
              }`}
            >
              {infoA.kindTag}
            </span>
          </div>
          <select
            id="combine-layer-a"
            value={serializeLayerRef(combineLayerA)}
            onChange={(e) => setCombineLayerA(parseLayerRef(e.target.value))}
            className="mt-1 w-full rounded border border-line bg-panel px-2.5 py-1.5 text-xs text-ink focus:border-action focus:outline-none"
          >
            {renderSelectOptions(combineMode === 'bivariate', combineMode === 'bivariate')}
          </select>
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-2">
            <label htmlFor="combine-layer-b" className="text-xs font-semibold text-ink">
              Second layer {combineMode === 'bivariate' ? '(up)' : '(money)'}
            </label>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                infoB.isCondition
                  ? 'bg-pressure-soft text-pressure'
                  : 'bg-action-soft text-action'
              }`}
            >
              {infoB.kindTag}
            </span>
          </div>
          <select
            id="combine-layer-b"
            value={serializeLayerRef(combineLayerB)}
            onChange={(e) => setCombineLayerB(parseLayerRef(e.target.value))}
            className="mt-1 w-full rounded border border-line bg-panel px-2.5 py-1.5 text-xs text-ink focus:border-action focus:outline-none"
          >
            {renderSelectOptions(combineMode === 'bivariate', combineMode === 'bivariate')}
          </select>
        </div>

        {(combineMode === 'total' || (!infoA.isCondition && !infoB.isCondition)) && (
          <div className="flex items-center justify-between border-t border-line pt-2 text-[11px]">
            <span className="text-muted">Money unit</span>
            <div className="inline-flex rounded border border-line bg-panel p-0.5">
              <button
                type="button"
                onClick={() => setCobensUnit('per_person')}
                aria-pressed={cobensUnit === 'per_person'}
                className={`rounded px-2 py-0.5 ${
                  cobensUnit === 'per_person' ? 'bg-ground font-medium text-ink' : 'text-muted'
                }`}
              >
                £ / person
              </button>
              <button
                type="button"
                onClick={() => setCobensUnit('per_area')}
                aria-pressed={cobensUnit === 'per_area'}
                className={`rounded px-2 py-0.5 ${
                  cobensUnit === 'per_area' ? 'bg-ground font-medium text-ink' : 'text-muted'
                }`}
              >
                £m / area
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Mode Result Panel */}
      {combineResult.mode === 'total' ? (
        <div className="rounded border border-line bg-ground p-3.5 text-xs">
          <div className="font-semibold text-ink">
            {infoA.label} + {infoB.label}
          </div>
          <div className="text-muted">Modelled 2025–2050 combined sum across UK areas</div>
          <dl className="mt-2.5 grid grid-cols-2 gap-2 border-t border-line pt-2.5 tabular-nums">
            <div>
              <dt className="text-[11px] text-muted">UK combined total</dt>
              <dd className="font-semibold text-ink">
                {formatTotalBillionsOrMillions(combineResult.spec.ukTotalMillions, false)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted">Typical area</dt>
              <dd className="font-semibold text-ink">
                {cobensUnit === 'per_person'
                  ? `${formatGbpPerPerson(combineResult.spec.medianValue, false)} per person`
                  : formatTotalBillionsOrMillions(combineResult.spec.medianValue, false)}
              </dd>
            </div>
          </dl>
        </div>
      ) : (
        <div className="space-y-3 rounded border border-line bg-ground p-3.5 text-xs">
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-semibold text-ink">3×3 thirds grid</span>
            <span className="text-[11px] text-muted">
              {combineResult.scope === 'england'
                ? `England · ${combineResult.totalAreasInScope.toLocaleString('en-GB')} areas`
                : `UK modelled · ${combineResult.totalAreasInScope.toLocaleString('en-GB')} areas`}
            </span>
          </div>

          <div className="text-[11px] text-muted">
            Hover a square to preview those places on the map, or click to lock your filter.
          </div>

          {/* 3x3 Interactive Bivariate Grid (Top row = Highest third of Layer B) */}
          <div className="flex items-stretch gap-2">
            <div className="flex flex-col justify-between py-1 text-right text-[10px] text-muted">
              <span>High {infoB.shortLabel}</span>
              <span>Mid</span>
              <span>Low</span>
            </div>

            <div className="flex-1">
              <div
                className="grid grid-cols-3 gap-1"
                onMouseLeave={() => setBivariateCellHover(null)}
              >
                {[2, 1, 0].map((row) =>
                  [0, 1, 2].map((col) => {
                    const cellIdx = row * 3 + col;
                    const count = combineResult.cellAreas[cellIdx];
                    const pct =
                      combineResult.totalAreasInScope > 0
                        ? ((count / combineResult.totalAreasInScope) * 100).toFixed(1)
                        : '0.0';
                    const selected = bivariateCellFilter === cellIdx;
                    const hovered = bivariateCellHover === cellIdx;
                    const darkBg = row === 2 || col === 2;
                    return (
                      <button
                        key={cellIdx}
                        type="button"
                        onMouseEnter={() => setBivariateCellHover(cellIdx)}
                        onFocus={() => setBivariateCellHover(cellIdx)}
                        onBlur={() => setBivariateCellHover(null)}
                        onClick={() =>
                          setBivariateCellFilter(selected ? null : cellIdx)
                        }
                        aria-pressed={selected}
                        style={{ backgroundColor: BIVARIATE_COLORS[cellIdx] }}
                        className={`flex flex-col items-center justify-center rounded border px-1 py-2 tabular-nums ${
                          selected
                            ? 'ring-2 ring-ink ring-offset-1 border-ink'
                            : hovered
                              ? 'border-ink ring-1 ring-ink'
                              : 'border-line/80 hover:border-ink'
                        } ${darkBg ? 'text-white' : 'text-ink'}`}
                      >
                        <span className="text-xs font-semibold leading-none">
                          {count.toLocaleString('en-GB')}
                        </span>
                        <span className="mt-0.5 text-[10px] opacity-85">{pct}%</span>
                      </button>
                    );
                  })
                )}
              </div>
              <div className="mt-1 flex justify-between text-[10px] text-muted">
                <span>Low {infoA.shortLabel}</span>
                <span>Mid</span>
                <span>High</span>
              </div>
            </div>
          </div>

          {/* Active or Hovered Cell Callout */}
          {cellSummary && (
            <div className="rounded border border-line bg-panel p-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold text-ink">
                  <span
                    className="inline-block h-3 w-3 shrink-0 rounded-xs border border-line"
                    style={{ backgroundColor: BIVARIATE_COLORS[displayCellIdx] }}
                  />
                  <span>{cellSummary.title}</span>
                </div>
                {bivariateCellFilter !== null && (
                  <button
                    type="button"
                    onClick={() => setBivariateCellFilter(null)}
                    className="text-[11px] font-medium text-action underline underline-offset-2"
                  >
                    Show all 9
                  </button>
                )}
              </div>
              <p className="mt-1 text-[11px] text-ink">{cellSummary.sentence}</p>
              <div className="mt-1 tabular-nums text-[11px] text-muted">
                {formatResidentsCount(combineResult.cellResidents[displayCellIdx])} residents · what counts as high:{' '}
                {infoA.shortLabel} {formatBreak(combineLayerA, combineResult.breaksA[2])} and{' '}
                {infoB.shortLabel} {formatBreak(combineLayerB, combineResult.breaksB[2])}
              </div>
            </div>
          )}

          {combineResult.scope === 'england' && (
            <p className="text-[11px] text-muted">
              Wales, Scotland &amp; Northern Ireland keep 2025–2050 estimates and show Condition data not yet added.
            </p>
          )}

          {/* Top 10 for Both high */}
          {(bivariateCellFilter === null || bivariateCellFilter === 8) && (
            <TopTenList
              title="Top 10 · Both high"
              sortedByText={topTenBothHigh.sortedByText}
              entries={topTenBothHigh.entries}
              onSelectArea={(idx) => selectArea(idx, true)}
            />
          )}
        </div>
      )}
    </div>
  );
}
