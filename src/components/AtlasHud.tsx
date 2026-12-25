'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { VALUE_COLUMNS, type ValueColumnKey } from '@/lib/areasCodec';
import {
  countCostAreas,
  countModelledAreasInView,
  formatAreaValue,
  formatClipTick,
  getActiveClip,
  useAtlasStore,
} from '@/lib/atlasStore';
import SearchBar from './SearchBar';
import TableModal from './TableModal';

const CATEGORY_EXPLANATIONS: Record<ValueColumnKey, string> = {
  sum: 'Each point marks one UK small area. Blue discs estimate an overall net benefit; amber rings estimate an overall net cost.',
  physical_activity:
    'Each point marks one UK small area. Blue discs estimate modelled benefits linked to physical activity; no areas show a cost.',
  air_quality:
    'Each point marks one UK small area. Blue discs estimate modelled benefits from air quality across nearly all modelled areas.',
  noise:
    'Each point marks one UK small area. Blue discs estimate modelled benefits from noise; grey dots are modelled as zero.',
  excess_cold:
    'Each point marks one UK small area. Blue discs estimate modelled benefits from reducing excess cold; no areas show a cost.',
  diet_change:
    'Each point marks one UK small area. Blue discs estimate modelled benefits associated with diet change; no areas show a cost.',
  dampness:
    'Each point marks one UK small area. Blue discs estimate modelled benefits from reducing dampness; no areas show a cost.',
  excess_heat:
    'Each point marks one UK small area. Values are close to zero across the UK, with blue discs for small net benefits and amber rings for small costs.',
  road_repairs:
    'Each point marks one UK small area. Amber rings estimate modelled road repair costs across 70% of areas; grey dots are modelled as zero.',
  road_safety:
    'Each point marks one UK small area. Amber rings estimate modelled road safety costs across 71% of areas; grey dots are modelled as zero.',
  congestion:
    'Each point marks one UK small area. Amber rings estimate modelled congestion costs across 72% of areas, alongside four small benefits and 28% at zero.',
  hassle_costs:
    'Each point marks one UK small area. Amber rings estimate the cost of longer travel times across 46,423 of 46,426 modelled areas.',
};

function getAreaBreakdown(index: number) {
  const { meta, decoded, viewMode } = useAtlasStore.getState();
  if (!meta || !decoded) return [];
  const hasData = decoded.hasData[index] === 1;
  const pop = decoded.population[index];

  const rows = meta.columns
    .filter((c) => c.key !== 'sum')
    .map((col, idx) => {
      const colIndex = VALUE_COLUMNS.indexOf(col.key);
      if (!hasData) {
        return { key: col.key, label: col.label, value: null as number | null, norm: 0, idx };
      }
      const qVal = decoded.qValues[colIndex][index];
      let raw = qVal * col.scale;
      if (qVal === 0 && meta.subQuantumExact?.[col.key]) {
        const hit = meta.subQuantumExact[col.key]?.find(([exactIdx]) => exactIdx === index);
        if (hit) raw = hit[1];
      }
      const val = viewMode === 'perPerson' ? (pop > 0 ? (raw * 1_000_000) / pop : 0) : raw;
      return { key: col.key, label: col.label, value: val, norm: 0, idx };
    });

  const maxAbs = Math.max(...rows.map((r) => Math.abs(r.value ?? 0)), 1e-6);
  for (const row of rows) {
    if (row.value !== null) {
      row.norm = Math.max(-1, Math.min(1, row.value / maxAbs));
    }
  }
  return rows;
}

function getValueColorClass(val: number | null | undefined, hasData: boolean): string {
  if (!hasData || val === null || val === undefined || Number.isNaN(val) || val === 0) {
    return 'text-mist';
  }
  return val > 0 ? 'text-benefit' : 'text-cost';
}

function AreaReadoutContent({ compact = false }: { compact?: boolean }) {
  const meta = useAtlasStore((s) => s.meta);
  const decoded = useAtlasStore((s) => s.decoded);
  const names = useAtlasStore((s) => s.names);
  const selectedIndex = useAtlasStore((s) => s.selectedIndex);
  const compareIndex = useAtlasStore((s) => s.compareIndex);
  const compareArmed = useAtlasStore((s) => s.compareArmed);
  const regionSummary = useAtlasStore((s) => s.regionSummary);
  const selectedCategory = useAtlasStore((s) => s.selectedCategory);
  const viewMode = useAtlasStore((s) => s.viewMode);
  const activeColumnValues = useAtlasStore((s) => s.activeColumnValues);
  const nationRanks = useAtlasStore((s) => s.nationRanks);
  const hasInteracted = useAtlasStore((s) => s.hasInteracted);

  const setCategory = useAtlasStore((s) => s.setCategory);
  const selectArea = useAtlasStore((s) => s.selectArea);
  const armCompare = useAtlasStore((s) => s.armCompare);
  const clearCompare = useAtlasStore((s) => s.clearCompare);
  const swapCompare = useAtlasStore((s) => s.swapCompare);
  const clearRegionSummary = useAtlasStore((s) => s.clearRegionSummary);

  const breakdownA = useMemo(() => {
    if (selectedIndex === null) return [];
    return getAreaBreakdown(selectedIndex);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedIndex, viewMode, meta, decoded]);

  const breakdownB = useMemo(() => {
    if (compareIndex === null) return [];
    return getAreaBreakdown(compareIndex);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compareIndex, viewMode, meta, decoded]);

  if (!meta || !decoded) return null;

  // 1. Region selection summary (from Alt-drag or Select region tool)
  if (regionSummary) {
    return (
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-medium text-chalk">Selected region</h2>
            <p className="text-xs text-mist tabular-nums mt-0.5">
              {regionSummary.areaCount.toLocaleString('en-GB')} areas ({regionSummary.modelledCount.toLocaleString('en-GB')} modelled)
            </p>
            <p className="text-xs text-mist tabular-nums">
              Population (2021): {regionSummary.population.toLocaleString('en-GB')}
            </p>
          </div>
          <button
            type="button"
            onClick={clearRegionSummary}
            className="text-xs text-mist hover:text-chalk px-1.5 py-0.5 focus-visible:outline focus-visible:outline-1 focus-visible:outline-chalk"
          >
            Clear
          </button>
        </div>

        <div className="border-t border-haze/30 pt-2.5 grid grid-cols-2 gap-3 text-xs">
          <div>
            <div className="text-mist">
              {viewMode === 'perPerson' ? 'Mean per person' : 'Regional total'}
            </div>
            <div
              className={`text-lg font-medium tabular-nums mt-0.5 ${getValueColorClass(
                regionSummary.activeTotal,
                regionSummary.modelledCount > 0
              )}`}
            >
              {formatAreaValue(regionSummary.activeTotal, viewMode, regionSummary.modelledCount > 0)}
            </div>
          </div>
          <div>
            <div className="text-mist">Area median</div>
            <div
              className={`text-lg font-medium tabular-nums mt-0.5 ${getValueColorClass(
                regionSummary.activeMedian,
                regionSummary.modelledCount > 0
              )}`}
            >
              {formatAreaValue(regionSummary.activeMedian, viewMode, regionSummary.modelledCount > 0)}
            </div>
          </div>
        </div>

        <div className="border-t border-haze/30 pt-2.5 space-y-1.5">
          <div className="text-xs text-mist">Largest average categories inside region</div>
          {regionSummary.topCategories.map((cat) => (
            <button
              key={cat.key}
              type="button"
              onClick={() => setCategory(cat.key)}
              className="w-full flex items-center justify-between text-xs py-0.5 text-left text-mist hover:text-chalk"
            >
              <span>{cat.label}</span>
              <span className={`tabular-nums ${getValueColorClass(cat.meanVal, true)}`}>
                {formatAreaValue(cat.meanVal, viewMode, true)}
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // 2. Empty state hint
  if (selectedIndex === null) {
    if (hasInteracted) return null;
    return (
      <p className="text-sm text-mist leading-relaxed">
        Select any point to read that place
      </p>
    );
  }

  const activeColMeta = meta.columns[VALUE_COLUMNS.indexOf(selectedCategory)];
  const codeA = meta.codes[selectedIndex];
  const nameA = names?.[selectedIndex] ?? codeA;
  const countryA = meta.countries[decoded.country[selectedIndex]];
  const laIdxA = decoded.laIdx[selectedIndex];
  const laA = laIdxA < meta.localAuthorities.length ? meta.localAuthorities[laIdxA] : null;
  const popA = decoded.population[selectedIndex];
  const hasDataA = decoded.hasData[selectedIndex] === 1;
  const valA = activeColumnValues ? activeColumnValues[selectedIndex] : null;
  const rankA = nationRanks ? nationRanks[selectedIndex] : -1;

  // 3. Side-by-side comparison mode (A vs B)
  if (compareIndex !== null) {
    const codeB = meta.codes[compareIndex];
    const nameB = names?.[compareIndex] ?? codeB;
    const countryB = meta.countries[decoded.country[compareIndex]];
    const laIdxB = decoded.laIdx[compareIndex];
    const laB = laIdxB < meta.localAuthorities.length ? meta.localAuthorities[laIdxB] : null;
    const popB = decoded.population[compareIndex];
    const hasDataB = decoded.hasData[compareIndex] === 1;
    const valB = activeColumnValues ? activeColumnValues[compareIndex] : null;

    const sharedMaxAbs = Math.max(
      ...breakdownA.map((r) => Math.abs(r.value ?? 0)),
      ...breakdownB.map((r) => Math.abs(r.value ?? 0)),
      1e-6
    );

    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 text-xs border-b border-haze/30 pb-2">
          <span className="text-chalk font-medium">Comparing A &amp; B</span>
          <div className="flex items-center gap-2.5">
            <button type="button" onClick={swapCompare} className="text-mist hover:text-chalk">
              Swap
            </button>
            <button type="button" onClick={clearCompare} className="text-mist hover:text-chalk">
              Close B
            </button>
            <button type="button" onClick={() => selectArea(null)} className="text-mist hover:text-chalk">
              Clear
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="min-w-0">
            <div className="text-mist">A · {countryA.name}</div>
            <div className="text-sm font-medium text-chalk leading-snug">{nameA}</div>
            <div className="text-mist tabular-nums">{codeA} · {laA?.name ?? 'N/A'}</div>
            <div className="text-mist tabular-nums">Pop. {popA.toLocaleString('en-GB')}</div>
            <div className={`text-lg font-medium tabular-nums mt-1 ${getValueColorClass(valA, hasDataA)}`}>
              {formatAreaValue(valA, viewMode, hasDataA)}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-mist">B · {countryB.name}</div>
            <div className="text-sm font-medium text-chalk leading-snug">{nameB}</div>
            <div className="text-mist tabular-nums">{codeB} · {laB?.name ?? 'N/A'}</div>
            <div className="text-mist tabular-nums">Pop. {popB.toLocaleString('en-GB')}</div>
            <div className={`text-lg font-medium tabular-nums mt-1 ${getValueColorClass(valB, hasDataB)}`}>
              {formatAreaValue(valB, viewMode, hasDataB)}
            </div>
          </div>
        </div>

        <div className="border-t border-haze/30 pt-2 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-mist">
            <span>{activeColMeta.label}</span>
            <span>A / B</span>
          </div>
          {breakdownA.map((rowA, idx) => {
            const rowB = breakdownB[idx];
            const pctA = rowA.value !== null ? (Math.abs(rowA.value) / sharedMaxAbs) * 50 : 0;
            const pctB = rowB && rowB.value !== null ? (Math.abs(rowB.value) / sharedMaxAbs) * 50 : 0;
            const isSelectedCol = rowA.key === selectedCategory;

            return (
              <button
                key={rowA.key}
                type="button"
                onClick={() => setCategory(rowA.key as ValueColumnKey)}
                className={`w-full text-left py-0.5 ${isSelectedCol ? 'text-chalk' : 'text-mist hover:text-chalk'}`}
              >
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className={isSelectedCol ? 'font-medium truncate' : 'truncate'}>
                    {rowA.label}
                  </span>
                  <span className="tabular-nums shrink-0 text-chalk">
                    {formatAreaValue(rowA.value, viewMode, hasDataA)} /{' '}
                    {formatAreaValue(rowB?.value, viewMode, hasDataB)}
                  </span>
                </div>
                <div className="space-y-0.5 mt-1">
                  <div className="relative h-1 bg-deep">
                    <div className="absolute left-1/2 top-0 bottom-0 w-px bg-haze/50" />
                    {hasDataA && (rowA.value ?? 0) !== 0 && (
                      <div
                        className={`absolute top-0 bottom-0 ${(rowA.value ?? 0) > 0 ? 'bg-benefit' : 'bg-cost'}`}
                        style={{
                          left: (rowA.value ?? 0) > 0 ? '50%' : undefined,
                          right: (rowA.value ?? 0) < 0 ? '50%' : undefined,
                          width: `${Math.max(pctA, 1.5)}%`,
                        }}
                      />
                    )}
                  </div>
                  <div className="relative h-1 bg-deep">
                    <div className="absolute left-1/2 top-0 bottom-0 w-px bg-haze/50" />
                    {hasDataB && rowB && (rowB.value ?? 0) !== 0 && (
                      <div
                        className={`absolute top-0 bottom-0 opacity-65 ${(rowB.value ?? 0) > 0 ? 'bg-benefit' : 'bg-cost'}`}
                        style={{
                          left: (rowB.value ?? 0) > 0 ? '50%' : undefined,
                          right: (rowB.value ?? 0) < 0 ? '50%' : undefined,
                          width: `${Math.max(pctB, 1.5)}%`,
                        }}
                      />
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // 4. Single area breakdown
  return (
    <div className={compact ? 'space-y-3' : 'space-y-3'}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-medium text-chalk leading-snug">{nameA}</h2>
          <p className="text-xs text-mist tabular-nums mt-0.5">
            {codeA} · {laA ? laA.name : 'Not available'} · {countryA.name}
          </p>
          <p className="text-xs text-mist tabular-nums">
            Population (2021): {popA.toLocaleString('en-GB')}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={armCompare}
            className={`text-xs px-1.5 py-0.5 border focus-visible:outline focus-visible:outline-1 focus-visible:outline-chalk ${
              compareArmed
                ? 'border-chalk text-chalk bg-deep'
                : 'border-haze/35 text-mist hover:text-chalk'
            }`}
          >
            Compare
          </button>
          <button
            type="button"
            onClick={() => selectArea(null)}
            className="text-xs text-mist hover:text-chalk focus-visible:outline focus-visible:outline-1 focus-visible:outline-chalk px-1 py-0.5"
            aria-label="Clear selected area"
          >
            Clear
          </button>
        </div>
      </div>

      {compareArmed && (
        <p className="text-xs text-chalk border-l-2 border-chalk pl-2 py-0.5">
          Click another point on the map to pin it as B.
        </p>
      )}

      <div className="border-t border-haze/30 pt-2.5">
        <div className="text-xs text-mist">
          {activeColMeta.label} ({viewMode === 'perPerson' ? 'per person' : 'per area'})
        </div>
        <div className={`text-2xl font-medium tabular-nums mt-0.5 ${getValueColorClass(valA, hasDataA)}`}>
          {formatAreaValue(valA, viewMode, hasDataA)}
        </div>
        <div className="text-xs text-mist tabular-nums mt-0.5">
          {hasDataA && rankA > 0
            ? `Rank ${rankA.toLocaleString('en-GB')} of ${countryA.modelledAreas.toLocaleString('en-GB')} in ${countryA.name}`
            : 'No modelled estimate in CB7 dataset'}
        </div>
      </div>

      <div className="border-t border-haze/30 pt-2.5">
        <div className="flex items-center justify-between text-xs text-mist mb-2">
          <span>Category breakdown</span>
          <span>Click row to switch</span>
        </div>

        <div className="space-y-1.5">
          {breakdownA.map((row) => {
            const isSelectedCol = row.key === selectedCategory;
            const pct = Math.abs(row.norm) * 50;
            const isPos = (row.value ?? 0) > 0;
            const isNeg = (row.value ?? 0) < 0;

            return (
              <button
                key={row.key}
                type="button"
                onClick={() => setCategory(row.key as ValueColumnKey)}
                className={`w-full text-left group py-0.5 focus-visible:outline focus-visible:outline-1 focus-visible:outline-chalk ${
                  isSelectedCol ? 'text-chalk' : 'text-mist hover:text-chalk'
                }`}
              >
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className={isSelectedCol ? 'font-medium text-chalk truncate' : 'truncate'}>
                    {row.label}
                  </span>
                  <span className="tabular-nums shrink-0 text-chalk">
                    {formatAreaValue(row.value, viewMode, hasDataA)}
                  </span>
                </div>
                <div className="relative h-1.5 mt-1 bg-deep">
                  <div className="absolute left-1/2 top-0 bottom-0 w-px bg-haze/50" />
                  {hasDataA && isPos && pct > 0 && (
                    <div
                      className="absolute top-0 bottom-0 bg-benefit"
                      style={{ left: '50%', width: `${Math.max(pct, 1.5)}%` }}
                    />
                  )}
                  {hasDataA && isNeg && pct > 0 && (
                    <div
                      className="absolute top-0 bottom-0 bg-cost"
                      style={{ right: '50%', width: `${Math.max(pct, 1.5)}%` }}
                    />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function LegendBlock({ compact = false }: { compact?: boolean }) {
  const meta = useAtlasStore((s) => s.meta);
  const decoded = useAtlasStore((s) => s.decoded);
  const selectedCategory = useAtlasStore((s) => s.selectedCategory);
  const viewMode = useAtlasStore((s) => s.viewMode);
  const activeCountry = useAtlasStore((s) => s.activeCountry);
  const activeColumnValues = useAtlasStore((s) => s.activeColumnValues);
  const costOnly = useAtlasStore((s) => s.costOnly);
  const rampMode = useAtlasStore((s) => s.rampMode);
  const rangeNorm = useAtlasStore((s) => s.rangeNorm);
  const toggleCostOnly = useAtlasStore((s) => s.toggleCostOnly);
  const setRangeNorm = useAtlasStore((s) => s.setRangeNorm);

  const barRef = useRef<HTMLDivElement | null>(null);
  const [brushPcts, setBrushPcts] = useState<[number, number] | null>(null);

  const costCount = useMemo(
    () => countCostAreas(activeColumnValues, decoded, activeCountry),
    [activeColumnValues, decoded, activeCountry]
  );
  const modelledInView = useMemo(
    () => countModelledAreasInView(decoded, activeCountry),
    [decoded, activeCountry]
  );

  if (!meta) return null;

  const col = meta.columns[VALUE_COLUMNS.indexOf(selectedCategory)];
  const hasNegative = col.negatives > 0;
  const hasPositive = meta.modelledCount - col.negatives - col.zeros > 0;
  const isTwoSided = hasNegative && hasPositive;
  const isPositiveOnly = hasPositive && !hasNegative;
  const showCostToggle = costCount > 0 && costCount <= modelledInView * 0.5;

  const clip = getActiveClip(meta, selectedCategory, viewMode);
  const negClipStr = formatClipTick(-clip, viewMode);
  const negQuarterStr = formatClipTick(-clip * 0.25, viewMode);
  const posQuarterStr = formatClipTick(clip * 0.25, viewMode);
  const posClipStr = formatClipTick(clip, viewMode);
  const isSqrt = rampMode === 'sqrt';

  // Convert legend bar fraction [0, 1] into shader norm [-1, 1] matching non-linear/linear mapping
  const fracToNorm = (f: number): number => {
    const p = Math.max(0, Math.min(1, f));
    if (isTwoSided) {
      const u = (p - 0.5) * 2;
      return isSqrt ? Math.sign(u) * u * u : u;
    }
    if (isPositiveOnly) {
      return isSqrt ? p * p : p;
    }
    const u = 1 - p;
    return isSqrt ? -(u * u) : -u;
  };

  const applyBrush = (f0: number, f1: number) => {
    const a = Math.max(0, Math.min(1, Math.min(f0, f1)));
    const b = Math.max(0, Math.min(1, Math.max(f0, f1)));
    if (b - a < 0.03) {
      setBrushPcts(null);
      setRangeNorm(null);
      return;
    }
    setBrushPcts([a * 100, b * 100]);
    const n0 = fracToNorm(a);
    const n1 = fracToNorm(b);
    setRangeNorm([Math.min(n0, n1), Math.max(n0, n1)]);
  };

  const handleBarPointerDown = (ev: React.PointerEvent<HTMLDivElement>) => {
    const el = barRef.current;
    if (!el) return;
    el.setPointerCapture(ev.pointerId);
    const rect = el.getBoundingClientRect();
    const startFrac = (ev.clientX - rect.left) / rect.width;

    const onMove = (mEv: PointerEvent) => {
      const curFrac = (mEv.clientX - rect.left) / rect.width;
      const lo = Math.max(0, Math.min(startFrac, curFrac));
      const hi = Math.min(1, Math.max(startFrac, curFrac));
      setBrushPcts([lo * 100, hi * 100]);
    };

    const onUp = (uEv: PointerEvent) => {
      const endFrac = (uEv.clientX - rect.left) / rect.width;
      applyBrush(startFrac, endFrac);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    };

    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
  };

  const gradientStyle = isPositiveOnly
    ? 'linear-gradient(90deg, #2B3B45 0%, #2A5873 4%, #3D88AA 50%, #4FB8E0 100%)'
    : !hasPositive
      ? 'linear-gradient(90deg, #F29E4C 0%, #B3753B 50%, #744C29 96%, #2B3B45 100%)'
      : 'linear-gradient(90deg, #F29E4C 0%, #B3753B 25%, #744C29 49%, #2B3B45 50%, #2A5873 51%, #3D88AA 75%, #4FB8E0 100%)';

  const costLabel =
    selectedCategory === 'sum'
      ? `Show the ${costCount.toLocaleString('en-GB')} areas with a net cost`
      : `Show the ${costCount.toLocaleString('en-GB')} areas with a cost`;

  return (
    <div className={compact ? 'space-y-1.5 text-xs' : 'space-y-2 text-xs'}>
      <div className="flex items-center justify-between gap-2">
        <div className="text-chalk font-medium text-[13px] leading-snug">
          {col.label} · {viewMode === 'perPerson' ? 'per person (£)' : 'per area (£m)'}, 2025–2050
        </div>
        {rangeNorm && (
          <button
            type="button"
            onClick={() => {
              setBrushPcts(null);
              setRangeNorm(null);
            }}
            className="text-xs text-chalk underline underline-offset-2 shrink-0"
          >
            Clear range
          </button>
        )}
      </div>

      {/* Interactive colour & shape legend (drag on bar to highlight range) */}
      <div>
        <div className="flex items-center justify-between text-xs text-mist mb-1">
          {hasNegative ? (
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block w-2.5 h-2.5 rounded-full border-2 border-cost"
                aria-hidden="true"
              />
              Cost (ring)
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block w-2.5 h-2.5 rounded-full border border-dashed border-mist"
                aria-hidden="true"
              />
              No data
            </span>
          )}

          {hasNegative && hasPositive && (
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block w-2.5 h-2.5 rounded-full border border-dashed border-mist"
                aria-hidden="true"
              />
              No data
            </span>
          )}

          {hasPositive ? (
            <span className="inline-flex items-center gap-1.5">
              Benefit (disc)
              <span
                className="inline-block w-2.5 h-2.5 rounded-full bg-benefit"
                aria-hidden="true"
              />
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              No data
              <span
                className="inline-block w-2.5 h-2.5 rounded-full border border-dashed border-mist"
                aria-hidden="true"
              />
            </span>
          )}
        </div>

        <div
          ref={barRef}
          onPointerDown={handleBarPointerDown}
          title="Drag along the bar to isolate a value band"
          className="relative h-2.5 w-full cursor-ew-resize select-none touch-none"
          style={{ background: gradientStyle }}
        >
          {rangeNorm && brushPcts && (
            <div
              className="absolute top-0 bottom-0 border-x border-chalk bg-chalk/20"
              style={{
                left: `${brushPcts[0]}%`,
                width: `${brushPcts[1] - brushPcts[0]}%`,
              }}
            />
          )}
        </div>

        {isTwoSided ? (
          isSqrt ? (
            <>
              <div className="relative h-1.5 w-full text-mist">
                <span className="absolute left-0 top-0 bottom-0 w-px bg-haze" />
                <span className="absolute left-1/4 top-0 bottom-0 w-px bg-haze" />
                <span className="absolute left-1/2 top-0 bottom-0 w-px bg-haze" />
                <span className="absolute left-3/4 top-0 bottom-0 w-px bg-haze" />
                <span className="absolute right-0 top-0 bottom-0 w-px bg-haze" />
              </div>
              <div className="relative h-4 text-xs text-chalk tabular-nums">
                <span className="absolute left-0 top-0">{negClipStr}</span>
                <span className="absolute left-1/4 top-0 -translate-x-1/2 text-mist">
                  {negQuarterStr}
                </span>
                <span className="absolute left-1/2 top-0 -translate-x-1/2 text-mist">£0</span>
                <span className="absolute left-3/4 top-0 -translate-x-1/2 text-mist">
                  {posQuarterStr}
                </span>
                <span className="absolute right-0 top-0">{posClipStr}</span>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between text-xs text-chalk tabular-nums mt-1">
              <span>{negClipStr}</span>
              <span className="text-mist">£0</span>
              <span>{posClipStr}</span>
            </div>
          )
        ) : isPositiveOnly ? (
          isSqrt ? (
            <>
              <div className="relative h-1.5 w-full text-mist">
                <span className="absolute left-0 top-0 bottom-0 w-px bg-haze" />
                <span className="absolute left-1/2 top-0 bottom-0 w-px bg-haze" />
                <span className="absolute right-0 top-0 bottom-0 w-px bg-haze" />
              </div>
              <div className="relative h-4 text-xs text-chalk tabular-nums">
                <span className="absolute left-0 top-0 text-mist">£0</span>
                <span className="absolute left-1/2 top-0 -translate-x-1/2 text-mist">
                  {posQuarterStr}
                </span>
                <span className="absolute right-0 top-0">{posClipStr}</span>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between text-xs text-chalk tabular-nums mt-1">
              <span className="text-mist">£0</span>
              <span>{posClipStr}</span>
            </div>
          )
        ) : isSqrt ? (
          <>
            <div className="relative h-1.5 w-full text-mist">
              <span className="absolute left-0 top-0 bottom-0 w-px bg-haze" />
              <span className="absolute left-1/2 top-0 bottom-0 w-px bg-haze" />
              <span className="absolute right-0 top-0 bottom-0 w-px bg-haze" />
            </div>
            <div className="relative h-4 text-xs text-chalk tabular-nums">
              <span className="absolute left-0 top-0">{negClipStr}</span>
              <span className="absolute left-1/2 top-0 -translate-x-1/2 text-mist">
                {negQuarterStr}
              </span>
              <span className="absolute right-0 top-0 text-mist">£0</span>
            </div>
          </>
        ) : (
          <div className="flex items-center justify-between text-xs text-chalk tabular-nums mt-1">
            <span>{negClipStr}</span>
            <span className="text-mist">£0</span>
          </div>
        )}
      </div>

      {showCostToggle && (
        <button
          type="button"
          aria-pressed={costOnly}
          onClick={toggleCostOnly}
          className={`w-full flex items-center gap-2 text-left px-2 py-1 text-xs border transition-colors focus-visible:outline focus-visible:outline-1 focus-visible:outline-chalk ${
            costOnly
              ? 'border-cost text-chalk bg-deep'
              : 'border-haze/35 text-mist hover:text-chalk hover:border-haze/60'
          }`}
        >
          <span
            className="inline-block w-2.5 h-2.5 rounded-full border-2 shrink-0 border-cost"
            aria-hidden="true"
          />
          <span>{costLabel}</span>
        </button>
      )}

      <p className="text-xs text-mist leading-snug">
        {col.isNearZero ? (
          <>
            Values are close to zero across the UK (mostly under £0.01 per person). Scale fixed at{' '}
            <span className="whitespace-nowrap">±{posClipStr.slice(1)}</span>.
          </>
        ) : (
          'Colours are stretched to show smaller values. The top 2% share the strongest colour.'
        )}
      </p>

      {!compact && (
        <p className="text-xs text-mist leading-snug pt-1.5 border-t border-haze/30">
          Modelled estimates for 2025–2050, in today&rsquo;s (2025) value. Sudmant &amp; Higgins-Lavery (2025), CC BY 4.0.
        </p>
      )}
    </div>
  );
}

export default function AtlasHud() {
  const ready = useAtlasStore((s) => s.ready);
  const meta = useAtlasStore((s) => s.meta);
  const decoded = useAtlasStore((s) => s.decoded);
  const names = useAtlasStore((s) => s.names);
  const selectedCategory = useAtlasStore((s) => s.selectedCategory);
  const viewMode = useAtlasStore((s) => s.viewMode);
  const activeCountry = useAtlasStore((s) => s.activeCountry);
  const hoveredIndex = useAtlasStore((s) => s.hoveredIndex);
  const selectedIndex = useAtlasStore((s) => s.selectedIndex);
  const compareIndex = useAtlasStore((s) => s.compareIndex);
  const compareArmed = useAtlasStore((s) => s.compareArmed);
  const introDone = useAtlasStore((s) => s.introDone);
  const regionSelectMode = useAtlasStore((s) => s.regionSelectMode);
  const regionSummary = useAtlasStore((s) => s.regionSummary);
  const cityCallouts = useAtlasStore((s) => s.cityCallouts);
  const cityCalloutScreens = useAtlasStore((s) => s.cityCalloutScreens);
  const pointerScreen = useAtlasStore((s) => s.pointerScreen);
  const hoveredScreen = useAtlasStore((s) => s.hoveredScreen);
  const selectedScreen = useAtlasStore((s) => s.selectedScreen);
  const compareScreen = useAtlasStore((s) => s.compareScreen);
  const activeColumnValues = useAtlasStore((s) => s.activeColumnValues);
  const aboutOpen = useAtlasStore((s) => s.aboutOpen);
  const tableOpen = useAtlasStore((s) => s.tableOpen);

  const setCategory = useAtlasStore((s) => s.setCategory);
  const setViewMode = useAtlasStore((s) => s.setViewMode);
  const setActiveCountry = useAtlasStore((s) => s.setActiveCountry);
  const flyToCity = useAtlasStore((s) => s.flyToCity);
  const resetView = useAtlasStore((s) => s.resetView);
  const selectArea = useAtlasStore((s) => s.selectArea);
  const setAboutOpen = useAtlasStore((s) => s.setAboutOpen);
  const setTableOpen = useAtlasStore((s) => s.setTableOpen);
  const setRegionSelectMode = useAtlasStore((s) => s.setRegionSelectMode);
  const skipIntro = useAtlasStore((s) => s.skipIntro);

  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        if (mobileSearchOpen) setMobileSearchOpen(false);
        else if (tableOpen) setTableOpen(false);
        else if (aboutOpen) setAboutOpen(false);
        else if (regionSelectMode) setRegionSelectMode(false);
        else resetView();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileSearchOpen, aboutOpen, tableOpen, regionSelectMode, setAboutOpen, setTableOpen, setRegionSelectMode, resetView]);

  if (!ready || !meta || !decoded) return null;

  const hoverName = hoveredIndex !== null ? (names?.[hoveredIndex] ?? meta.codes[hoveredIndex]) : null;
  const hoverHasData = hoveredIndex !== null ? decoded.hasData[hoveredIndex] === 1 : true;
  const hoverVal =
    hoveredIndex !== null && activeColumnValues ? activeColumnValues[hoveredIndex] : null;

  const showExpandedReadout = compareIndex !== null;

  return (
    <>
      {/* Seamless left-margin sea fade */}
      <div
        className="hidden md:block fixed inset-y-0 left-0 w-[360px] pointer-events-none z-10"
        style={{
          background:
            'linear-gradient(90deg, rgba(11,20,27,0.92) 0%, rgba(11,20,27,0.72) 72%, rgba(11,20,27,0) 100%)',
        }}
        aria-hidden="true"
      />

      {/* Screen-space SVG overlays: hover, selection A, compare B, leader line */}
      {(selectedScreen || hoveredScreen || compareScreen) && (
        <svg className="fixed inset-0 w-full h-full pointer-events-none z-10" aria-hidden="true">
          {hoveredScreen && hoveredIndex !== selectedIndex && hoveredIndex !== compareIndex && (
            <circle
              cx={hoveredScreen.x}
              cy={hoveredScreen.y}
              r="5.5"
              fill="none"
              stroke="#AABAC1"
              strokeWidth="1.25"
              strokeOpacity="0.9"
            />
          )}
          {selectedIndex !== null && selectedScreen && (
            <>
              {typeof window !== 'undefined' && (
                <polyline
                  className="hidden md:block"
                  points={(() => {
                    const panelW = showExpandedReadout ? 372 : 324;
                    const readoutLeft = window.innerWidth - panelW;
                    const elbowX =
                      selectedScreen.x < readoutLeft - 24
                        ? selectedScreen.x + (readoutLeft - selectedScreen.x) * 0.45
                        : readoutLeft - 18;
                    return `${selectedScreen.x},${selectedScreen.y} ${elbowX},136 ${readoutLeft},136`;
                  })()}
                  fill="none"
                  stroke="#D9E2E1"
                  strokeOpacity="0.45"
                  strokeWidth="1"
                />
              )}
              <circle
                cx={selectedScreen.x}
                cy={selectedScreen.y}
                r="8.5"
                fill="none"
                stroke="#0B141B"
                strokeWidth="2.5"
                strokeOpacity="0.85"
              />
              <circle
                cx={selectedScreen.x}
                cy={selectedScreen.y}
                r="7.5"
                fill="none"
                stroke="#D9E2E1"
                strokeWidth="1.25"
                strokeOpacity="0.95"
              />
              <circle cx={selectedScreen.x} cy={selectedScreen.y} r="2.2" fill="#D9E2E1" />
              {compareIndex !== null && (
                <text
                  x={selectedScreen.x + 12}
                  y={selectedScreen.y + 4}
                  fill="#D9E2E1"
                  fontSize="11"
                  fontWeight="600"
                >
                  A
                </text>
              )}
            </>
          )}
          {compareIndex !== null && compareScreen && (
            <>
              <circle
                cx={compareScreen.x}
                cy={compareScreen.y}
                r="8"
                fill="none"
                stroke="#D9E2E1"
                strokeWidth="1.25"
                strokeDasharray="3 2"
              />
              <circle cx={compareScreen.x} cy={compareScreen.y} r="2" fill="#D9E2E1" />
              <text
                x={compareScreen.x + 12}
                y={compareScreen.y + 4}
                fill="#D9E2E1"
                fontSize="11"
                fontWeight="600"
              >
                B
              </text>
            </>
          )}
        </svg>
      )}

      {/* City highest/lowest callouts when a city focus is active */}
      {cityCallouts && (cityCalloutScreens.best || cityCalloutScreens.worst) && (
        <div className="fixed inset-0 pointer-events-none z-10">
          {cityCalloutScreens.best && (
            <button
              type="button"
              onClick={() => selectArea(cityCallouts.bestIdx)}
              style={{
                left: Math.max(12, Math.min(cityCalloutScreens.best.x + 10, typeof window !== 'undefined' ? window.innerWidth - 220 : 1200)),
                top: Math.max(58, cityCalloutScreens.best.y - 34),
              }}
              className="pointer-events-auto fixed bg-sea/90 border border-benefit/60 px-2 py-1 text-left text-xs text-chalk hover:border-benefit"
            >
              <div className="text-benefit font-medium">
                Highest in {cityCallouts.cityName}
              </div>
              <div className="tabular-nums">
                {(names?.[cityCallouts.bestIdx] ?? meta.codes[cityCallouts.bestIdx])} ·{' '}
                {formatAreaValue(
                  activeColumnValues ? activeColumnValues[cityCallouts.bestIdx] : null,
                  viewMode,
                  true
                )}
              </div>
            </button>
          )}
          {cityCalloutScreens.worst &&
            cityCallouts.worstIdx !== cityCallouts.bestIdx && (
              <button
                type="button"
                onClick={() => selectArea(cityCallouts.worstIdx)}
                style={{
                  left: Math.max(12, Math.min(cityCalloutScreens.worst.x + 10, typeof window !== 'undefined' ? window.innerWidth - 220 : 1200)),
                  top: Math.max(58, cityCalloutScreens.worst.y + 12),
                }}
                className="pointer-events-auto fixed bg-sea/90 border border-cost/60 px-2 py-1 text-left text-xs text-chalk hover:border-cost"
              >
                <div className="text-cost font-medium">
                  {(activeColumnValues?.[cityCallouts.worstIdx] ?? 0) < 0
                    ? `Highest cost in ${cityCallouts.cityName}`
                    : `Lowest in ${cityCallouts.cityName}`}
                </div>
                <div className="tabular-nums">
                  {(names?.[cityCallouts.worstIdx] ?? meta.codes[cityCallouts.worstIdx])} ·{' '}
                  {formatAreaValue(
                    activeColumnValues ? activeColumnValues[cityCallouts.worstIdx] : null,
                    viewMode,
                    true
                  )}
                </div>
              </button>
            )}
        </div>
      )}

      {/* Subtle Skip Intro link while 2.2s sea-to-isles convergence runs */}
      {!introDone && (
        <div className="fixed bottom-6 right-6 z-30 pointer-events-auto">
          <button
            type="button"
            onClick={skipIntro}
            className="text-xs text-chalk bg-sea/90 border border-haze/40 px-2.5 py-1 hover:border-chalk"
          >
            Skip intro
          </button>
        </div>
      )}

      {/* Desktop Top Header */}
      <header className="hidden md:flex fixed top-0 left-0 right-0 z-20 items-center justify-between px-6 py-3.5 pointer-events-none">
        <div className="pointer-events-auto flex items-baseline gap-4">
          <span className="font-display text-xl text-chalk tracking-tight">
            The Breathing Isles
          </span>
          <span className="text-xs text-mist">UK climate co-benefits, 2025–2050</span>
        </div>
        <div className="pointer-events-auto flex items-center gap-5 text-sm">
          <SearchBar />
          <button
            type="button"
            onClick={() => setRegionSelectMode(!regionSelectMode)}
            aria-pressed={regionSelectMode}
            title="Alt-drag on the map or toggle here to draw a circle"
            className={`focus-visible:outline focus-visible:outline-1 focus-visible:outline-chalk ${
              regionSelectMode ? 'text-chalk underline underline-offset-4' : 'text-mist hover:text-chalk'
            }`}
          >
            {regionSelectMode ? 'Drag circle...' : 'Select region'}
          </button>
          <button
            type="button"
            onClick={() => setTableOpen(true)}
            className="text-mist hover:text-chalk focus-visible:outline focus-visible:outline-1 focus-visible:outline-chalk"
          >
            Table
          </button>
          <button
            type="button"
            onClick={() => resetView(false)}
            className="text-mist hover:text-chalk focus-visible:outline focus-visible:outline-1 focus-visible:outline-chalk"
          >
            Reset view
          </button>
          <button
            type="button"
            onClick={() => setAboutOpen(true)}
            className="text-chalk hover:underline underline-offset-4 focus-visible:outline focus-visible:outline-1 focus-visible:outline-chalk"
          >
            About
          </button>
        </div>
      </header>

      {/* Desktop Left Column */}
      <aside className="hidden md:flex fixed top-[68px] bottom-4 left-6 z-20 w-[348px] flex-col justify-between gap-2 overflow-y-auto quiet-scroll pointer-events-auto pr-1">
        <div className="w-[300px] space-y-2.5 shrink-0">
          <div>
            <h1 className="font-display text-[23px] leading-[1.15] text-chalk">
              Most places gain overall. Almost all spend longer travelling.
            </h1>
            <p className="text-[13px] leading-snug text-mist mt-3 mb-1">
              {CATEGORY_EXPLANATIONS[selectedCategory]}
            </p>
          </div>

          <div className="flex items-center gap-4 border-b border-haze/30 pb-1.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('perPerson')}
              className={`pb-0.5 focus-visible:outline focus-visible:outline-1 focus-visible:outline-chalk ${
                viewMode === 'perPerson'
                  ? 'text-chalk font-medium border-b border-chalk'
                  : 'text-mist hover:text-chalk'
              }`}
            >
              Per person (£)
            </button>
            <button
              type="button"
              onClick={() => setViewMode('perArea')}
              className={`pb-0.5 focus-visible:outline focus-visible:outline-1 focus-visible:outline-chalk ${
                viewMode === 'perArea'
                  ? 'text-chalk font-medium border-b border-chalk'
                  : 'text-mist hover:text-chalk'
              }`}
            >
              Per area (£m)
            </button>
          </div>

          <nav aria-label="Co-benefit categories" className="space-y-0.5">
            {meta.columns.map((col) => {
              const active = selectedCategory === col.key;
              return (
                <button
                  key={col.key}
                  type="button"
                  onClick={() => setCategory(col.key)}
                  className={`w-full flex items-center justify-between text-left pl-2.5 py-0.5 text-[13px] border-l transition-colors focus-visible:outline focus-visible:outline-1 focus-visible:outline-chalk ${
                    active
                      ? 'border-chalk text-chalk font-medium'
                      : 'border-transparent text-mist hover:text-chalk hover:border-haze/40'
                  }`}
                >
                  <span>{col.label}</span>
                  {col.isNearZero && (
                    <span className="text-xs text-mist">near zero</span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="pt-1 border-t border-haze/25">
            <div className="text-xs text-mist mb-0.5">Nations</div>
            <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[13px]">
              {meta.countries.map((c) => {
                const active = activeCountry === c.index;
                const dimmed = activeCountry !== null && !active;
                return (
                  <button
                    key={c.prefix}
                    type="button"
                    onClick={() => setActiveCountry(c.index)}
                    className={`focus-visible:outline focus-visible:outline-1 focus-visible:outline-chalk ${
                      active
                        ? 'text-chalk font-medium underline underline-offset-4'
                        : dimmed
                          ? 'text-haze hover:text-chalk'
                          : 'text-mist hover:text-chalk'
                    }`}
                  >
                    {c.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-1 border-t border-haze/25">
            <div className="text-xs text-mist mb-0.5">Focus city</div>
            <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[13px]">
              {meta.cityAnchors.map((city) => (
                <button
                  key={city.name}
                  type="button"
                  onClick={() => flyToCity(city.name)}
                  className="text-mist hover:text-chalk focus-visible:outline focus-visible:outline-1 focus-visible:outline-chalk"
                >
                  {city.name}
                </button>
              ))}
              {activeCountry !== null && (
                <button
                  type="button"
                  onClick={() => resetView(false)}
                  className="text-chalk underline underline-offset-2"
                >
                  All UK
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="w-full shrink-0 pt-2 border-t border-haze/20">
          <LegendBlock />
        </div>
      </aside>

      {/* Desktop Right-Hand Margin Readout */}
      <aside
        className={`hidden md:block fixed top-16 right-6 z-20 ${
          showExpandedReadout ? 'w-[356px]' : 'w-[304px]'
        } max-h-[calc(100vh-5rem)] overflow-y-auto quiet-scroll pointer-events-auto`}
      >
        <div
          className={
            selectedIndex !== null || regionSummary !== null
              ? 'border-l border-haze/30 pl-4 py-1 bg-sea/90'
              : 'text-right'
          }
        >
          <AreaReadoutContent />
        </div>
      </aside>

      {/* Desktop Hover Readout */}
      {hoveredIndex !== null && pointerScreen && (
        <div
          className="hidden md:block fixed z-30 pointer-events-none bg-deep border border-haze/40 px-2.5 py-1.5 text-xs"
          style={{
            left: Math.min(pointerScreen.x + 14, typeof window !== 'undefined' ? window.innerWidth - 220 : 1200),
            top: Math.max(pointerScreen.y - 40, 12),
          }}
        >
          <div className="text-chalk font-medium">{hoverName}</div>
          <div className="text-mist tabular-nums">
            {formatAreaValue(hoverVal, viewMode, hoverHasData)}
            {compareArmed ? ' · Click to set as B' : ''}
          </div>
        </div>
      )}

      {/* Mobile Bottom Sheet (< md, e.g. 390x844) */}
      <section
        aria-label="Controls and area details"
        className="md:hidden fixed bottom-0 left-0 right-0 h-[52dvh] z-20 bg-sea border-t border-haze/30 overflow-y-auto quiet-scroll px-4 py-2 space-y-1.5"
      >
        <h1 className="font-display text-[17px] leading-[1.18] text-chalk">
          Most places gain overall. Almost all spend longer travelling.
        </h1>
        <p className="text-xs text-mist leading-snug">
          {CATEGORY_EXPLANATIONS[selectedCategory]}
        </p>

        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setViewMode('perPerson')}
              className={`pb-0.5 ${
                viewMode === 'perPerson'
                  ? 'text-chalk font-medium border-b border-chalk'
                  : 'text-mist'
              }`}
            >
              Per person (£)
            </button>
            <button
              type="button"
              onClick={() => setViewMode('perArea')}
              className={`pb-0.5 ${
                viewMode === 'perArea'
                  ? 'text-chalk font-medium border-b border-chalk'
                  : 'text-mist'
              }`}
            >
              Per area (£m)
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setRegionSelectMode(!regionSelectMode)}
              className={regionSelectMode ? 'text-chalk underline' : 'text-mist hover:text-chalk'}
            >
              {regionSelectMode ? 'Drag area' : 'Region'}
            </button>
            <button
              type="button"
              onClick={() => flyToCity('London')}
              className="text-mist hover:text-chalk"
            >
              London
            </button>
            <button
              type="button"
              onClick={() => resetView(true)}
              className="text-chalk"
            >
              Reset
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs">
            <span className="text-mist">Nations:</span>
            {meta.countries.map((c) => {
              const active = activeCountry === c.index;
              return (
                <button
                  key={c.prefix}
                  type="button"
                  onClick={() => setActiveCountry(c.index, true)}
                  className={
                    active
                      ? 'text-chalk font-medium underline underline-offset-2'
                      : 'text-mist hover:text-chalk'
                  }
                >
                  {c.name}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs border-b border-haze/25 pb-1.5">
          {meta.columns.map((col) => {
            const active = selectedCategory === col.key;
            return (
              <button
                key={col.key}
                type="button"
                onClick={() => setCategory(col.key)}
                className={`pb-0.5 whitespace-nowrap ${
                  active
                    ? 'text-chalk font-medium border-b border-chalk'
                    : 'text-mist hover:text-chalk'
                }`}
              >
                {col.label}
              </button>
            );
          })}
        </div>

        <LegendBlock compact />

        <div className="border-t border-haze/30 pt-1">
          <AreaReadoutContent compact />
        </div>

        <p className="text-xs text-mist leading-snug pt-1 border-t border-haze/25">
          Modelled estimates for 2025–2050, in today&rsquo;s (2025) value. Sudmant &amp; Higgins-Lavery (2025), CC BY 4.0.
        </p>
      </section>

      {/* Mobile Top Header Bar (clean uncrushed title + expandable Find search) */}
      <header className="md:hidden fixed top-0 left-0 right-0 z-20 px-4 py-2 bg-sea/90">
        <div className="flex items-center justify-between gap-2">
          <span className="font-display text-lg text-chalk whitespace-nowrap">The Breathing Isles</span>
          <div className="flex items-center gap-3 shrink-0 text-xs">
            <button
              type="button"
              onClick={() => setMobileSearchOpen((o) => !o)}
              className={mobileSearchOpen ? 'text-chalk underline underline-offset-4' : 'text-mist hover:text-chalk'}
            >
              Find
            </button>
            <button
              type="button"
              onClick={() => setTableOpen(true)}
              className="text-mist hover:text-chalk"
            >
              Table
            </button>
            <button
              type="button"
              onClick={() => setAboutOpen(true)}
              className="text-chalk underline underline-offset-4"
            >
              About
            </button>
          </div>
        </div>
        {mobileSearchOpen && (
          <div className="pt-2 pb-1">
            <SearchBar
              autoFocus
              className="relative w-full"
              onSelectDone={() => setMobileSearchOpen(false)}
            />
          </div>
        )}
      </header>

      <TableModal />

      {/* About / Attribution Modal */}
      {aboutOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="About and data sources"
          className="fixed inset-0 z-50 flex items-center justify-center bg-sea/85 p-4"
        >
          <div className="max-w-lg w-full max-h-[88dvh] overflow-y-auto quiet-scroll bg-deep border border-haze/35 p-6 space-y-4 text-sm leading-relaxed">
            <div className="flex items-start justify-between gap-4">
              <h2 className="font-display text-2xl text-chalk">About this atlas</h2>
              <button
                type="button"
                onClick={() => setAboutOpen(false)}
                className="text-mist hover:text-chalk text-xs"
              >
                Close (Esc)
              </button>
            </div>
            <p className="text-chalk">
              The Breathing Isles renders modelled socio-economic co-benefits and co-costs of UK climate action across 46,428 small areas (2025–2050), presented as discounted present values in 2025 prices.
            </p>
            <p className="text-mist">
              <strong className="text-chalk font-medium">Colour scale &amp; clipping:</strong>{' '}
              Values use a square-root scale (quarter-value midpoints lie halfway across each branch so smaller differences remain visible) clipped symmetrically at the 98th percentile of absolute values, computed separately for each category and for per-person vs. per-area views. Excess heat is near zero (98th percentile under £0.01 per person / £10 per area) and held at ±£30 / ±£0.05m rather than stretched.
            </p>
            <p className="text-mist">
              <strong className="text-chalk font-medium">Overview overlap adjustment &amp; category naming:</strong>{' '}
              At whole-UK scale, overlapping urban points are softened inversely by local neighbourhood density so densely packed cities do not read as higher value solely from symbol overlap. &ldquo;Longer travel times&rdquo; is named &ldquo;Hassle costs&rdquo; in the CB7 source CSV and is negative in 46,423 of 46,426 modelled areas.
            </p>
            <p className="text-mist">
              <strong className="text-chalk font-medium">Units &amp; inference:</strong>{' '}
              {meta.unitNote}
            </p>
            <p className="text-mist">
              <strong className="text-chalk font-medium">Missing &amp; special areas:</strong>{' '}
              Two Northern Ireland Data Zones (N20001080 and N20001366) appear in the boundary polygons without rows in the official CSV and are shown as &ldquo;No data&rdquo;, never zero. Three Glasgow Data Zones (S01010206, S01010226, S01010227) have 0 usual residents in NRS Mid-2021 estimates and 0 across all modelled columns.
            </p>
            <p className="text-mist">
              <strong className="text-chalk font-medium">Credit &amp; licence:</strong>{' '}
              Modelled estimates by Sudmant &amp; Higgins-Lavery (2025),{' '}
              <span className="text-chalk">CC BY 4.0</span>,{' '}
              <a
                href="https://doi.org/10.7488/ds/7978"
                target="_blank"
                rel="noopener noreferrer"
                className="text-chalk underline underline-offset-2"
              >
                https://doi.org/10.7488/ds/7978
              </a>
              . Data processing, binary compilation, and ONS / NRS / NISRA 2021 population joins by Kavin Hibrizy.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
