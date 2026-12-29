'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAtlasV2Store } from '../lib/atlasV2Store';
import { VALUE_COLUMNS } from '../lib/areasCodec';
import { ENGLAND_AREA_COUNT } from '../lib/conditionsCodec';
import { formatCobensValue, formatConditionValue } from '../lib/formatters';

function StaticUkPointsMap() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const meta = useAtlasV2Store((s) => s.meta);
  const decodedAreas = useAtlasV2Store((s) => s.decodedAreas);
  const getActiveAreaColorAndOpacity = useAtlasV2Store((s) => s.getActiveAreaColorAndOpacity);
  const workspaceTab = useAtlasV2Store((s) => s.workspaceTab);
  const layerDomain = useAtlasV2Store((s) => s.layerDomain);
  const activeCobensKey = useAtlasV2Store((s) => s.activeCobensKey);
  const cobensUnit = useAtlasV2Store((s) => s.cobensUnit);
  const activeConditionKey = useAtlasV2Store((s) => s.activeConditionKey);
  const combineResult = useAtlasV2Store((s) => s.combineResult);
  const priorityResult = useAtlasV2Store((s) => s.priorityResult);
  const priorityGroupFilter = useAtlasV2Store((s) => s.priorityGroupFilter);
  const storyActive = useAtlasV2Store((s) => s.storyActive);
  const storyStep = useAtlasV2Store((s) => s.storyStep);
  const incomeFilter = useAtlasV2Store((s) => s.incomeFilter);
  const bivariateCellFilter = useAtlasV2Store((s) => s.bivariateCellFilter);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !meta || !decodedAreas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#E4EFF3';
    ctx.fillRect(0, 0, w, h);

    const padX = 20;
    const padY = 14;
    const scale = Math.min(w - padX * 2, h - padY * 2) * 0.5;
    const cx = w * 0.5;
    const cy = h * 0.5;

    for (let i = 0; i < meta.count; i++) {
      const { color, opacity } = getActiveAreaColorAndOpacity(i);
      const px = cx + decodedAreas.xNorm[i] * scale;
      const py = cy + decodedAreas.zNorm[i] * scale;
      ctx.globalAlpha = opacity;
      ctx.fillStyle = color;
      ctx.fillRect(px, py, 2, 2);
    }
    ctx.globalAlpha = 1;
  }, [
    meta,
    decodedAreas,
    getActiveAreaColorAndOpacity,
    workspaceTab,
    layerDomain,
    activeCobensKey,
    cobensUnit,
    activeConditionKey,
    combineResult,
    priorityResult,
    priorityGroupFilter,
    storyActive,
    storyStep,
    incomeFilter,
    bivariateCellFilter,
  ]);

  return (
    <div className="relative flex h-56 shrink-0 items-center justify-center border-b border-line bg-water sm:h-64">
      <canvas
        ref={canvasRef}
        width={680}
        height={480}
        aria-label="2D static map of UK neighbourhoods coloured by the selected layer"
        className="h-full w-auto max-w-full object-contain"
      />
    </div>
  );
}

type TableScope = 'areas' | 'las';
type SortCol = 'name' | 'sum' | 'pm25' | 'no2' | 'noise' | 'fuel' | 'pop';
type SortDir = 'asc' | 'desc';

const PAGE_SIZE = 50;

const NATION_LABELS = ['All nations', 'England', 'Scotland', 'Wales', 'Northern Ireland'] as const;

export default function DataTablePanel({
  isWebglFallback = false,
  webglErrorDetail = null,
  onRetryMap,
  onClose,
}: {
  isWebglFallback?: boolean;
  webglErrorDetail?: string | null;
  onRetryMap?: () => void;
  onClose?: () => void;
}) {
  const ready = useAtlasV2Store((s) => s.ready);
  const meta = useAtlasV2Store((s) => s.meta);
  const names = useAtlasV2Store((s) => s.names);
  const decodedAreas = useAtlasV2Store((s) => s.decodedAreas);
  const decodedCond = useAtlasV2Store((s) => s.decodedCond);
  const getCobensValues = useAtlasV2Store((s) => s.getCobensValues);
  const selectArea = useAtlasV2Store((s) => s.selectArea);
  const selectLocalAuthority = useAtlasV2Store((s) => s.selectLocalAuthority);

  const [scope, setScope] = useState<TableScope>('areas');
  const [nationFilter, setNationFilter] = useState<number>(-1); // -1 = all
  const [query, setQuery] = useState('');
  const [sortCol, setSortCol] = useState<SortCol>('sum');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [page, setPage] = useState(0);

  const sumArr = useMemo(() => (ready ? getCobensValues('sum') : null), [ready, getCobensValues]);

  const laRows = useMemo(() => {
    if (!meta || !decodedAreas || !decodedCond || !sumArr) return [];
    const nLas = meta.localAuthorities.length;
    const counts = new Int32Array(nLas);
    const pops = new Float64Array(nLas);
    const sumMillions = new Float64Array(nLas);
    const pm25Weighted = new Float64Array(nLas);
    const fuelWeighted = new Float64Array(nLas);
    const engPop = new Float64Array(nLas);
    const nationIdxArr = new Uint8Array(nLas);

    for (let i = 0; i < meta.count; i++) {
      const la = decodedAreas.laIdx[i];
      if (la >= nLas) continue;
      nationIdxArr[la] = decodedAreas.country[i];
      counts[la]++;
      if (decodedAreas.hasData[i] !== 1) continue;
      const pop = decodedAreas.population[i];
      pops[la] += pop;
      sumMillions[la] += sumArr[i];
      if (i < ENGLAND_AREA_COUNT && pop > 0) {
        engPop[la] += pop;
        pm25Weighted[la] += decodedCond.pm25[i] * pop;
        fuelWeighted[la] += decodedCond.fuelPoverty[i] * pop;
      }
    }

    return meta.localAuthorities.map((la, laIdx) => {
      const pop = pops[laIdx];
      const perPerson = pop > 0 ? (sumMillions[laIdx] * 1_000_000) / pop : Number.NaN;
      const ep = engPop[laIdx];
      return {
        laIdx,
        code: la.code,
        name: la.name,
        nationIdx: nationIdxArr[laIdx],
        nation: meta.countries[nationIdxArr[laIdx]]?.name ?? '—',
        areaCount: counts[laIdx],
        population: pop,
        perPerson,
        pm25: ep > 0 ? pm25Weighted[laIdx] / ep : Number.NaN,
        fuel: ep > 0 ? fuelWeighted[laIdx] / ep : Number.NaN,
      };
    });
  }, [meta, decodedAreas, decodedCond, sumArr]);

  const filteredAreaIndices = useMemo(() => {
    if (!meta || !decodedAreas || !sumArr || scope !== 'areas') return [];
    const q = query.trim().toLowerCase();
    const out: number[] = [];
    for (let i = 0; i < meta.count; i++) {
      if (nationFilter >= 0 && decodedAreas.country[i] !== nationFilter) continue;
      if (q) {
        const name = (names?.[i] ?? '').toLowerCase();
        const code = meta.codes[i].toLowerCase();
        const laName = (meta.localAuthorities[decodedAreas.laIdx[i]]?.name ?? '').toLowerCase();
        if (!name.includes(q) && !code.includes(q) && !laName.includes(q)) continue;
      }
      out.push(i);
    }

    const dir = sortDir === 'asc' ? 1 : -1;
    out.sort((a, b) => {
      if (sortCol === 'name') {
        const na = names?.[a] ?? meta.codes[a];
        const nb = names?.[b] ?? meta.codes[b];
        return na.localeCompare(nb) * dir;
      }
      if (sortCol === 'pop') {
        return (decodedAreas.population[a] - decodedAreas.population[b]) * dir;
      }
      if (sortCol === 'sum') {
        const va =
          decodedAreas.hasData[a] === 1 && decodedAreas.population[a] > 0
            ? (sumArr[a] * 1_000_000) / decodedAreas.population[a]
            : Number.NEGATIVE_INFINITY;
        const vb =
          decodedAreas.hasData[b] === 1 && decodedAreas.population[b] > 0
            ? (sumArr[b] * 1_000_000) / decodedAreas.population[b]
            : Number.NEGATIVE_INFINITY;
        return (va - vb) * dir;
      }
      const getCond = (idx: number) => {
        if (!decodedCond || idx >= ENGLAND_AREA_COUNT) return Number.NEGATIVE_INFINITY;
        if (sortCol === 'pm25') return decodedCond.pm25[idx];
        if (sortCol === 'no2') return decodedCond.no2[idx];
        if (sortCol === 'noise') return decodedCond.noise55Pct[idx];
        return decodedCond.fuelPoverty[idx];
      };
      return (getCond(a) - getCond(b)) * dir;
    });

    return out;
  }, [meta, names, decodedAreas, decodedCond, sumArr, scope, nationFilter, query, sortCol, sortDir]);

  const filteredLaRows = useMemo(() => {
    if (scope !== 'las') return [];
    const q = query.trim().toLowerCase();
    const rows = laRows.filter((row) => {
      if (nationFilter >= 0 && row.nationIdx !== nationFilter) return false;
      if (q && !row.name.toLowerCase().includes(q) && !row.code.toLowerCase().includes(q)) return false;
      return true;
    });
    const dir = sortDir === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      if (sortCol === 'name') return a.name.localeCompare(b.name) * dir;
      if (sortCol === 'pop') return (a.population - b.population) * dir;
      if (sortCol === 'pm25') {
        const va = Number.isFinite(a.pm25) ? a.pm25 : Number.NEGATIVE_INFINITY;
        const vb = Number.isFinite(b.pm25) ? b.pm25 : Number.NEGATIVE_INFINITY;
        return (va - vb) * dir;
      }
      if (sortCol === 'fuel') {
        const va = Number.isFinite(a.fuel) ? a.fuel : Number.NEGATIVE_INFINITY;
        const vb = Number.isFinite(b.fuel) ? b.fuel : Number.NEGATIVE_INFINITY;
        return (va - vb) * dir;
      }
      const va = Number.isFinite(a.perPerson) ? a.perPerson : Number.NEGATIVE_INFINITY;
      const vb = Number.isFinite(b.perPerson) ? b.perPerson : Number.NEGATIVE_INFINITY;
      return (va - vb) * dir;
    });
    return rows;
  }, [laRows, scope, nationFilter, query, sortCol, sortDir]);

  if (!ready || !meta || !decodedAreas || !decodedCond || !sumArr) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-sm text-muted">
        Loading UK neighbourhood and council table…
      </div>
    );
  }

  const totalCount = scope === 'areas' ? filteredAreaIndices.length : filteredLaRows.length;
  const maxPage = Math.max(0, Math.ceil(totalCount / PAGE_SIZE) - 1);
  const safePage = Math.min(page, maxPage);
  const start = safePage * PAGE_SIZE;
  const end = Math.min(totalCount, start + PAGE_SIZE);

  const toggleSort = (col: SortCol) => {
    setPage(0);
    if (sortCol === col) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortCol(col);
      setSortDir(col === 'name' ? 'asc' : 'desc');
    }
  };

  const sortAttr = (col: SortCol): 'ascending' | 'descending' | 'none' =>
    sortCol === col ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none';

  const sortArrow = (col: SortCol) =>
    sortCol === col ? (sortDir === 'asc' ? ' ▲' : ' ▼') : '';

  const colSumSpec = VALUE_COLUMNS[0];
  void colSumSpec;

  return (
    <div className="flex h-full flex-col bg-panel text-ink">
      {isWebglFallback && <StaticUkPointsMap />}
      {/* Header & Controls */}
      <div className="space-y-2.5 border-b border-line bg-ground px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-normal text-ink">
              {isWebglFallback
                ? 'Interactive map unavailable without WebGL — full data table'
                : 'Neighbourhood and council data table'}
            </h2>
            <p className="text-xs text-muted">
              {isWebglFallback
                ? `This browser session could not open a WebGL2 map (${webglErrorDetail ?? 'graphics acceleration disabled or GPU busy'}). Browse, sort and select any UK neighbourhood or local authority below.`
                : 'Use Tab and Enter to inspect any neighbourhood or focus a local authority.'}
            </p>
          </div>
          {isWebglFallback && onRetryMap && (
            <button
              type="button"
              onClick={onRetryMap}
              className="rounded border border-action bg-panel px-3 py-1.5 text-xs font-medium text-action hover:bg-ground focus:outline-none focus:ring-2 focus:ring-action/40"
            >
              Retry map
            </button>
          )}
          {onClose && !isWebglFallback && (
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-line bg-panel px-3 py-1.5 text-xs font-medium text-ink hover:bg-ground focus:outline-none focus:ring-2 focus:ring-action/40"
            >
              Back to map
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded border border-line bg-panel p-0.5" role="group" aria-label="Table level">
            <button
              type="button"
              onClick={() => {
                setScope('areas');
                setPage(0);
              }}
              className={`rounded px-2.5 py-1 text-xs font-medium ${
                scope === 'areas' ? 'bg-action text-white' : 'text-ink hover:bg-ground'
              }`}
            >
              Neighbourhoods ({meta.count.toLocaleString('en-GB')})
            </button>
            <button
              type="button"
              onClick={() => {
                setScope('las');
                setPage(0);
              }}
              className={`rounded px-2.5 py-1 text-xs font-medium ${
                scope === 'las' ? 'bg-action text-white' : 'text-ink hover:bg-ground'
              }`}
            >
              Local authorities ({meta.localAuthorities.length.toLocaleString('en-GB')})
            </button>
          </div>

          <label className="sr-only" htmlFor="table-nation-filter">
            Filter by nation
          </label>
          <select
            id="table-nation-filter"
            value={nationFilter}
            onChange={(e) => {
              setNationFilter(Number(e.target.value));
              setPage(0);
            }}
            className="rounded border border-line bg-panel px-2.5 py-1.5 text-xs text-ink focus:border-action focus:outline-none"
          >
            <option value={-1}>{NATION_LABELS[0]}</option>
            {meta.countries.map((n, idx) => (
              <option key={n.name} value={idx}>
                {n.name}
              </option>
            ))}
          </select>

          <label className="sr-only" htmlFor="table-search-filter">
            Filter table by name or code
          </label>
          <input
            id="table-search-filter"
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
            placeholder="Filter by name or code…"
            className="min-w-[180px] flex-1 rounded border border-line bg-panel px-2.5 py-1.5 text-xs text-ink placeholder:text-muted focus:border-action focus:outline-none"
          />
        </div>
      </div>

      {/* Scrollable Accessible Table */}
      <div className="quiet-scroll min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 border-b border-line bg-ground text-[11px] font-semibold text-ink">
            {scope === 'areas' ? (
              <tr>
                <th scope="col" aria-sort={sortAttr('name')} className="px-3 py-2.5">
                  <button type="button" onClick={() => toggleSort('name')} className="hover:underline focus:outline-none focus:underline">
                    Neighbourhood{sortArrow('name')}
                  </button>
                </th>
                <th scope="col" className="px-3 py-2.5">Council</th>
                <th scope="col" aria-sort={sortAttr('pop')} className="px-3 py-2.5 text-right">
                  <button type="button" onClick={() => toggleSort('pop')} className="hover:underline focus:outline-none focus:underline">
                    Residents{sortArrow('pop')}
                  </button>
                </th>
                <th scope="col" aria-sort={sortAttr('sum')} className="px-3 py-2.5 text-right">
                  <button type="button" onClick={() => toggleSort('sum')} className="hover:underline focus:outline-none focus:underline">
                    Net benefit/person{sortArrow('sum')}
                  </button>
                </th>
                <th scope="col" aria-sort={sortAttr('pm25')} className="px-3 py-2.5 text-right">
                  <button type="button" onClick={() => toggleSort('pm25')} className="hover:underline focus:outline-none focus:underline">
                    PM2.5{sortArrow('pm25')}
                  </button>
                </th>
                <th scope="col" aria-sort={sortAttr('noise')} className="px-3 py-2.5 text-right">
                  <button type="button" onClick={() => toggleSort('noise')} className="hover:underline focus:outline-none focus:underline">
                    Noise 55dB+{sortArrow('noise')}
                  </button>
                </th>
                <th scope="col" aria-sort={sortAttr('fuel')} className="px-3 py-2.5 text-right">
                  <button type="button" onClick={() => toggleSort('fuel')} className="hover:underline focus:outline-none focus:underline">
                    Fuel poverty{sortArrow('fuel')}
                  </button>
                </th>
              </tr>
            ) : (
              <tr>
                <th scope="col" aria-sort={sortAttr('name')} className="px-3 py-2.5">
                  <button type="button" onClick={() => toggleSort('name')} className="hover:underline focus:outline-none focus:underline">
                    Local authority{sortArrow('name')}
                  </button>
                </th>
                <th scope="col" className="px-3 py-2.5">Nation</th>
                <th scope="col" className="px-3 py-2.5 text-right">Areas</th>
                <th scope="col" aria-sort={sortAttr('pop')} className="px-3 py-2.5 text-right">
                  <button type="button" onClick={() => toggleSort('pop')} className="hover:underline focus:outline-none focus:underline">
                    Residents{sortArrow('pop')}
                  </button>
                </th>
                <th scope="col" aria-sort={sortAttr('sum')} className="px-3 py-2.5 text-right">
                  <button type="button" onClick={() => toggleSort('sum')} className="hover:underline focus:outline-none focus:underline">
                    Net benefit/person{sortArrow('sum')}
                  </button>
                </th>
                <th scope="col" aria-sort={sortAttr('pm25')} className="px-3 py-2.5 text-right">
                  <button type="button" onClick={() => toggleSort('pm25')} className="hover:underline focus:outline-none focus:underline">
                    PM2.5 avg{sortArrow('pm25')}
                  </button>
                </th>
                <th scope="col" aria-sort={sortAttr('fuel')} className="px-3 py-2.5 text-right">
                  <button type="button" onClick={() => toggleSort('fuel')} className="hover:underline focus:outline-none focus:underline">
                    Fuel poverty avg{sortArrow('fuel')}
                  </button>
                </th>
              </tr>
            )}
          </thead>

          <tbody className="divide-y divide-line tabular-nums">
            {scope === 'areas'
              ? filteredAreaIndices.slice(start, end).map((idx) => {
                  const hasData = decodedAreas.hasData[idx] === 1;
                  const pop = decodedAreas.population[idx];
                  const perPerson = hasData && pop > 0 ? (sumArr[idx] * 1_000_000) / pop : Number.NaN;
                  const isEngland = idx < ENGLAND_AREA_COUNT;
                  const laName = meta.localAuthorities[decodedAreas.laIdx[idx]]?.name ?? '—';
                  const areaName = names?.[idx] ?? meta.codes[idx];
                  return (
                    <tr key={meta.codes[idx]} className="hover:bg-ground/80">
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          onClick={() => {
                            selectArea(idx, !isWebglFallback);
                            if (!isWebglFallback && onClose) onClose();
                          }}
                          className="text-left font-medium text-action hover:underline focus:outline-none focus:underline"
                        >
                          {areaName}
                        </button>
                        <div className="text-[11px] text-muted">{meta.codes[idx]}</div>
                      </td>
                      <td className="px-3 py-2 text-muted">{laName}</td>
                      <td className="px-3 py-2 text-right">{pop.toLocaleString('en-GB')}</td>
                      <td className="px-3 py-2 text-right font-medium">
                        {hasData && Number.isFinite(perPerson)
                          ? formatCobensValue(perPerson, 'per_person')
                          : 'No data'}
                      </td>
                      <td className="px-3 py-2 text-right text-muted">
                        {isEngland ? formatConditionValue(decodedCond.pm25[idx], 'pm25') : '—'}
                      </td>
                      <td className="px-3 py-2 text-right text-muted">
                        {isEngland ? formatConditionValue(decodedCond.noise55Pct[idx], 'noise_55db') : '—'}
                      </td>
                      <td className="px-3 py-2 text-right text-muted">
                        {isEngland ? formatConditionValue(decodedCond.fuelPoverty[idx], 'fuel_poverty') : '—'}
                      </td>
                    </tr>
                  );
                })
              : filteredLaRows.slice(start, end).map((row) => (
                  <tr key={row.code} className="hover:bg-ground/80">
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => {
                          selectLocalAuthority(row.laIdx);
                          if (!isWebglFallback && onClose) onClose();
                        }}
                        className="text-left font-medium text-action hover:underline focus:outline-none focus:underline"
                      >
                        {row.name}
                      </button>
                      <div className="text-[11px] text-muted">{row.code}</div>
                    </td>
                    <td className="px-3 py-2 text-muted">{row.nation}</td>
                    <td className="px-3 py-2 text-right">{row.areaCount.toLocaleString('en-GB')}</td>
                    <td className="px-3 py-2 text-right">{Math.round(row.population).toLocaleString('en-GB')}</td>
                    <td className="px-3 py-2 text-right font-medium">
                      {Number.isFinite(row.perPerson)
                        ? formatCobensValue(row.perPerson, 'per_person')
                        : 'No data'}
                    </td>
                    <td className="px-3 py-2 text-right text-muted">
                      {Number.isFinite(row.pm25) ? formatConditionValue(row.pm25, 'pm25') : '—'}
                    </td>
                    <td className="px-3 py-2 text-right text-muted">
                      {Number.isFinite(row.fuel) ? formatConditionValue(row.fuel, 'fuel_poverty') : '—'}
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-ground px-4 py-2 text-xs text-muted">
        <span className="tabular-nums">
          {totalCount === 0
            ? 'No matching rows'
            : `Showing ${(start + 1).toLocaleString('en-GB')}–${end.toLocaleString('en-GB')} of ${totalCount.toLocaleString('en-GB')}`}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={safePage === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            className="rounded border border-line bg-panel px-2.5 py-1 text-xs font-medium text-ink hover:bg-ground disabled:opacity-40"
          >
            Previous
          </button>
          <span className="tabular-nums">
            Page {safePage + 1} / {maxPage + 1}
          </span>
          <button
            type="button"
            disabled={safePage >= maxPage}
            onClick={() => setPage((p) => Math.min(maxPage, p + 1))}
            className="rounded border border-line bg-panel px-2.5 py-1 text-xs font-medium text-ink hover:bg-ground disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
