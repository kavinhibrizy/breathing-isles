'use client';

import { useMemo, useState } from 'react';
import { VALUE_COLUMNS } from '@/lib/areasCodec';
import { formatAreaValue, getActiveClip, useAtlasStore } from '@/lib/atlasStore';

type SortKey = 'name' | 'code' | 'la' | 'pop' | 'val' | 'rank';

const PAGE_SIZE = 50;

export default function TableModal() {
  const tableOpen = useAtlasStore((s) => s.tableOpen);
  const meta = useAtlasStore((s) => s.meta);
  const decoded = useAtlasStore((s) => s.decoded);
  const names = useAtlasStore((s) => s.names);
  const selectedCategory = useAtlasStore((s) => s.selectedCategory);
  const viewMode = useAtlasStore((s) => s.viewMode);
  const activeCountry = useAtlasStore((s) => s.activeCountry);
  const costOnly = useAtlasStore((s) => s.costOnly);
  const rangeNorm = useAtlasStore((s) => s.rangeNorm);
  const activeColumnValues = useAtlasStore((s) => s.activeColumnValues);
  const nationRanks = useAtlasStore((s) => s.nationRanks);
  const selectedIndex = useAtlasStore((s) => s.selectedIndex);

  const setTableOpen = useAtlasStore((s) => s.setTableOpen);
  const flyToArea = useAtlasStore((s) => s.flyToArea);

  const [sortKey, setSortKey] = useState<SortKey>('val');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(0);

  const filteredAndSorted = useMemo(() => {
    if (!tableOpen || !meta || !decoded || !activeColumnValues) return [];

    const clip = getActiveClip(meta, selectedCategory, viewMode);
    const invClip = clip > 0 ? 1 / clip : 0;
    const indices: number[] = [];

    for (let i = 0; i < decoded.count; i++) {
      if (activeCountry !== null && decoded.country[i] !== activeCountry) continue;
      const hasData = decoded.hasData[i] === 1;
      const v = activeColumnValues[i];
      if (costOnly && (!hasData || !(v < 0))) continue;
      if (rangeNorm) {
        if (!hasData) continue;
        const norm = Math.max(-1, Math.min(1, v * invClip));
        if (norm < rangeNorm[0] || norm > rangeNorm[1]) continue;
      }
      indices.push(i);
    }

    const dir = sortDir === 'asc' ? 1 : -1;
    indices.sort((a, b) => {
      if (sortKey === 'name') {
        const na = names?.[a] ?? meta.codes[a];
        const nb = names?.[b] ?? meta.codes[b];
        return na.localeCompare(nb) * dir;
      }
      if (sortKey === 'code') {
        return meta.codes[a].localeCompare(meta.codes[b]) * dir;
      }
      if (sortKey === 'la') {
        const laA =
          decoded.laIdx[a] < meta.localAuthorities.length
            ? meta.localAuthorities[decoded.laIdx[a]].name
            : '';
        const laB =
          decoded.laIdx[b] < meta.localAuthorities.length
            ? meta.localAuthorities[decoded.laIdx[b]].name
            : '';
        return laA.localeCompare(laB) * dir;
      }
      if (sortKey === 'pop') {
        return (decoded.population[a] - decoded.population[b]) * dir;
      }
      if (sortKey === 'rank') {
        const ra = nationRanks?.[a] ?? 999999;
        const rb = nationRanks?.[b] ?? 999999;
        return (ra - rb) * dir;
      }
      const va = decoded.hasData[a] === 1 ? activeColumnValues[a] : -Infinity;
      const vb = decoded.hasData[b] === 1 ? activeColumnValues[b] : -Infinity;
      return (va - vb) * dir;
    });

    return indices;
  }, [
    tableOpen,
    meta,
    decoded,
    names,
    activeColumnValues,
    nationRanks,
    activeCountry,
    costOnly,
    rangeNorm,
    selectedCategory,
    viewMode,
    sortKey,
    sortDir,
  ]);

  if (!tableOpen || !meta || !decoded) return null;

  const totalRows = filteredAndSorted.length;
  const totalPages = Math.max(1, Math.ceil(totalRows / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageRows = filteredAndSorted.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const colMeta = meta.columns[VALUE_COLUMNS.indexOf(selectedCategory)];

  const toggleSort = (nextKey: SortKey) => {
    setPage(0);
    if (sortKey === nextKey) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(nextKey);
      setSortDir(nextKey === 'name' || nextKey === 'code' || nextKey === 'la' || nextKey === 'rank' ? 'asc' : 'desc');
    }
  };

  const sortArrow = (k: SortKey) => (sortKey === k ? (sortDir === 'asc' ? ' (asc)' : ' (desc)') : '');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sortable data table of current selection"
      className="fixed inset-0 z-50 flex items-center justify-center bg-sea/90 p-3 sm:p-6"
    >
      <div className="w-full max-w-5xl max-h-[90dvh] bg-deep border border-haze/35 flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-haze/25">
          <div>
            <h2 className="font-display text-xl text-chalk">
              {colMeta.label} · {viewMode === 'perPerson' ? 'per person (£)' : 'per area (£m)'}, 2025–2050
            </h2>
            <p className="text-xs text-mist tabular-nums mt-0.5">
              {totalRows.toLocaleString('en-GB')} areas matching current filters · Click any row to focus it on the map
            </p>
          </div>
          <button
            type="button"
            onClick={() => setTableOpen(false)}
            className="text-xs text-chalk border border-haze/35 px-2.5 py-1 hover:border-chalk focus-visible:outline focus-visible:outline-1 focus-visible:outline-chalk"
          >
            Close (Esc)
          </button>
        </div>

        <div className="overflow-auto quiet-scroll flex-1">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="sticky top-0 bg-sea border-b border-haze/30 text-mist">
              <tr>
                <th className="px-3 py-2 font-medium">
                  <button type="button" onClick={() => toggleSort('name')} className="hover:text-chalk">
                    Area{sortArrow('name')}
                  </button>
                </th>
                <th className="px-3 py-2 font-medium">
                  <button type="button" onClick={() => toggleSort('code')} className="hover:text-chalk">
                    Code{sortArrow('code')}
                  </button>
                </th>
                <th className="px-3 py-2 font-medium hidden sm:table-cell">
                  <button type="button" onClick={() => toggleSort('la')} className="hover:text-chalk">
                    Local authority{sortArrow('la')}
                  </button>
                </th>
                <th className="px-3 py-2 font-medium text-right">
                  <button type="button" onClick={() => toggleSort('pop')} className="hover:text-chalk">
                    Pop. (2021){sortArrow('pop')}
                  </button>
                </th>
                <th className="px-3 py-2 font-medium text-right">
                  <button type="button" onClick={() => toggleSort('val')} className="hover:text-chalk">
                    Value{sortArrow('val')}
                  </button>
                </th>
                <th className="px-3 py-2 font-medium text-right hidden md:table-cell">
                  <button type="button" onClick={() => toggleSort('rank')} className="hover:text-chalk">
                    Nation rank{sortArrow('rank')}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-haze/15 tabular-nums">
              {pageRows.map((idx) => {
                const code = meta.codes[idx];
                const name = names?.[idx] ?? code;
                const laIdx = decoded.laIdx[idx];
                const laName =
                  laIdx < meta.localAuthorities.length ? meta.localAuthorities[laIdx].name : 'Not available';
                const pop = decoded.population[idx];
                const hasData = decoded.hasData[idx] === 1;
                const val = activeColumnValues ? activeColumnValues[idx] : null;
                const rank = nationRanks ? nationRanks[idx] : -1;
                const isSelected = selectedIndex === idx;

                return (
                  <tr
                    key={code}
                    className={isSelected ? 'bg-sea text-chalk' : 'hover:bg-sea/60 text-chalk'}
                  >
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => {
                          flyToArea(idx);
                          setTableOpen(false);
                        }}
                        className="text-left hover:underline underline-offset-2 focus-visible:outline focus-visible:outline-1 focus-visible:outline-chalk"
                      >
                        {name}
                      </button>
                    </td>
                    <td className="px-3 py-2 text-mist">{code}</td>
                    <td className="px-3 py-2 text-mist hidden sm:table-cell">{laName}</td>
                    <td className="px-3 py-2 text-right text-mist">{pop.toLocaleString('en-GB')}</td>
                    <td
                      className={`px-3 py-2 text-right font-medium ${
                        !hasData || val === null || Number.isNaN(val) || val === 0
                          ? 'text-mist'
                          : val > 0
                            ? 'text-benefit'
                            : 'text-cost'
                      }`}
                    >
                      {formatAreaValue(val, viewMode, hasData)}
                    </td>
                    <td className="px-3 py-2 text-right text-mist hidden md:table-cell">
                      {hasData && rank > 0 ? rank.toLocaleString('en-GB') : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between px-4 py-2.5 border-t border-haze/25 text-xs text-mist tabular-nums">
          <span>
            Page {safePage + 1} of {totalPages.toLocaleString('en-GB')}
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={safePage === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="disabled:opacity-40 text-chalk hover:underline underline-offset-2"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages - 1}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="disabled:opacity-40 text-chalk hover:underline underline-offset-2"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
