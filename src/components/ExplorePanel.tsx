'use client';

import React, { useState } from 'react';
import {
  COBENS_GROUPS,
  CONDITION_GROUPS,
  useAtlasV2Store,
  type IncomeFilter,
} from '../lib/atlasV2Store';
import {
  formatConditionThreshold,
  formatGbpPerPerson,
  formatTotalBillionsOrMillions,
} from '../lib/formatters';

const INCOME_FILTER_OPTIONS: Array<{ id: IncomeFilter; label: string }> = [
  { id: 'all', label: 'All areas' },
  { id: 'lowest_20', label: 'Lowest-income 20%' },
  { id: 'lowest_40', label: 'Lowest-income 40%' },
  { id: 'other_60', label: 'Higher-income 60%' },
];

export default function ExplorePanel() {
  const ready = useAtlasV2Store((s) => s.ready);
  const meta = useAtlasV2Store((s) => s.meta);
  const condMeta = useAtlasV2Store((s) => s.condMeta);
  const decodedCond = useAtlasV2Store((s) => s.decodedCond);

  const layerDomain = useAtlasV2Store((s) => s.layerDomain);
  const activeCobensKey = useAtlasV2Store((s) => s.activeCobensKey);
  const cobensUnit = useAtlasV2Store((s) => s.cobensUnit);
  const activeConditionKey = useAtlasV2Store((s) => s.activeConditionKey);
  const incomeFilter = useAtlasV2Store((s) => s.incomeFilter);
  const focusedLaIdx = useAtlasV2Store((s) => s.focusedLaIdx);
  const searchPromptMode = useAtlasV2Store((s) => s.searchPromptMode);

  const setLayerDomain = useAtlasV2Store((s) => s.setLayerDomain);
  const setActiveCobensKey = useAtlasV2Store((s) => s.setActiveCobensKey);
  const setCobensUnit = useAtlasV2Store((s) => s.setCobensUnit);
  const setActiveConditionKey = useAtlasV2Store((s) => s.setActiveConditionKey);
  const setIncomeFilter = useAtlasV2Store((s) => s.setIncomeFilter);
  const resetView = useAtlasV2Store((s) => s.resetView);

  const [showCaveat, setShowCaveat] = useState(false);

  if (!ready || !meta || !condMeta) {
    return (
      <div className="p-5 text-sm text-muted">
        Loading official UK and England data layers…
      </div>
    );
  }

  const activeCobensMeta = meta.columns.find((c) => c.key === activeCobensKey)!;
  const activeCondMeta = condMeta.columns.find((c) => c.key === activeConditionKey)!;

  let incomeMatchCount = meta.count;
  if (incomeFilter !== 'all' && decodedCond) {
    let n = 0;
    for (let i = 0; i < decodedCond.englandCount; i++) {
      const dec = decodedCond.incomeDecile[i];
      if (
        (incomeFilter === 'lowest_20' && dec <= 2) ||
        (incomeFilter === 'lowest_40' && dec <= 4) ||
        (incomeFilter === 'other_60' && dec >= 5)
      ) {
        n++;
      }
    }
    incomeMatchCount = n;
  }

  const focusedLa = focusedLaIdx !== null ? meta.localAuthorities[focusedLaIdx] : null;

  return (
    <div className="space-y-5 p-4 md:p-5">
      {searchPromptMode && (
        <div className="rounded border border-action/40 bg-action-soft/60 px-3 py-2.5 text-xs text-ink">
          <div className="font-semibold text-ink">Find what can be done where you live</div>
          <p className="mt-0.5 text-muted">
            Use the search bar above to type a place name, council, or area code — or click any
            neighbourhood on the map.
          </p>
        </div>
      )}
      {/* Focused council banner when searching a local authority */}
      {focusedLa && (
        <div className="flex items-center justify-between gap-2 rounded border border-action/30 bg-action-soft px-3 py-2 text-xs text-ink">
          <div>
            Focused on <span className="font-semibold">{focusedLa.name}</span> ({focusedLa.totalAreas}{' '}
            areas). Click any area on the map to read it.
          </div>
          <button
            type="button"
            onClick={resetView}
            className="shrink-0 font-medium text-action underline underline-offset-2 hover:text-ink"
          >
            Reset
          </button>
        </div>
      )}

      {/* Honest Layer Mode Toggle: Current Conditions vs 2025-2050 Model */}
      <div>
        <div className="mb-1.5 text-xs font-medium text-muted">Choose what the map shows</div>
        <div className="grid grid-cols-2 rounded border border-line bg-ground p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setLayerDomain('cobens')}
            aria-pressed={layerDomain === 'cobens'}
            className={`rounded px-2.5 py-2 text-center font-medium ${
              layerDomain === 'cobens'
                ? 'bg-panel text-ink shadow-sm ring-1 ring-line'
                : 'text-muted hover:text-ink'
            }`}
          >
            Modelled 2025–2050 (£)
          </button>
          <button
            type="button"
            onClick={() => setLayerDomain('condition')}
            aria-pressed={layerDomain === 'condition'}
            className={`rounded px-2.5 py-2 text-center font-medium ${
              layerDomain === 'condition'
                ? 'bg-panel text-ink shadow-sm ring-1 ring-line'
                : 'text-muted hover:text-ink'
            }`}
          >
            Current conditions (England)
          </button>
        </div>
      </div>

      {/* Category Buttons Grouped Cleanly */}
      {layerDomain === 'cobens' ? (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted">
              Modelled benefits &amp; costs (UK, 2025–2050)
            </span>
            <div className="inline-flex rounded border border-line bg-ground p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setCobensUnit('per_person')}
                aria-pressed={cobensUnit === 'per_person'}
                className={`rounded px-2 py-0.5 ${
                  cobensUnit === 'per_person' ? 'bg-panel font-medium text-ink shadow-sm' : 'text-muted'
                }`}
              >
                £ / person
              </button>
              <button
                type="button"
                onClick={() => setCobensUnit('per_area')}
                aria-pressed={cobensUnit === 'per_area'}
                className={`rounded px-2 py-0.5 ${
                  cobensUnit === 'per_area' ? 'bg-panel font-medium text-ink shadow-sm' : 'text-muted'
                }`}
              >
                £m / area
              </button>
            </div>
          </div>

          {COBENS_GROUPS.map((grp) => (
            <div key={grp.group} className="space-y-1.5">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-semibold text-ink">{grp.group}</span>
                {grp.noConditionNote && (
                  <span className="text-[11px] text-muted">{grp.noConditionNote}</span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {grp.keys.map((key) => {
                  const col = meta.columns.find((c) => c.key === key)!;
                  const active = activeCobensKey === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setActiveCobensKey(key)}
                      aria-pressed={active}
                      className={`rounded border px-2.5 py-1 text-xs ${
                        active
                          ? 'border-action bg-action text-white font-medium'
                          : 'border-line bg-panel text-ink hover:border-muted hover:bg-ground'
                      }`}
                    >
                      {col.label}
                    </button>
                  );
                })}
              </div>
              {grp.group === 'Home' && (
                <p className="text-[11px] text-muted">
                  Excess heat is left off the map buttons: modelled heat benefits stay near £0 per
                  person everywhere, and no open England-wide small-area heat dataset exists.
                </p>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-3.5">
          <div className="text-xs text-muted">
            Current measured &amp; modelled baselines across England. Wales, Scotland and Northern
            Ireland keep 2025–2050 estimates and show{' '}
            <span className="font-medium text-ink">Condition data not yet added</span>.
          </div>

          {CONDITION_GROUPS.map((grp) => (
            <div key={grp.group} className="space-y-1.5">
              <div className="text-xs font-semibold text-ink">{grp.group}</div>
              <div className="flex flex-wrap gap-1.5">
                {grp.keys.map((key) => {
                  const col = condMeta.columns.find((c) => c.key === key)!;
                  const active = activeConditionKey === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setActiveConditionKey(key)}
                      aria-pressed={active}
                      className={`rounded border px-2.5 py-1 text-xs ${
                        active
                          ? 'border-pressure bg-pressure text-white font-medium'
                          : 'border-line bg-panel text-ink hover:border-muted hover:bg-ground'
                      }`}
                    >
                      {col.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="rounded border border-line bg-ground px-3 py-2 text-xs text-muted">
            Heat hazard is omitted: no sound open small-area dataset covers all of England.
          </div>
        </div>
      )}

      {/* Deprivation Income Filter (Filter + Context Only per Decision #3) */}
      <div className="border-t border-line pt-4">
        <div className="mb-1.5 flex items-baseline justify-between">
          <span className="text-xs font-semibold text-ink">Filter by income deprivation</span>
          <span className="tabular-nums text-[11px] text-muted">
            {incomeFilter === 'all'
              ? `${meta.count.toLocaleString()} UK areas`
              : `${incomeMatchCount.toLocaleString()} England areas`}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {INCOME_FILTER_OPTIONS.map((opt) => {
            const active = incomeFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setIncomeFilter(opt.id)}
                aria-pressed={active}
                className={`rounded border px-2 py-1 text-xs ${
                  active
                    ? 'border-ink bg-ink text-white font-medium'
                    : 'border-line bg-panel text-muted hover:border-ink/40 hover:text-ink'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
        {incomeFilter !== 'all' && (
          <p className="mt-1.5 text-[11px] text-muted">
            Based on low-income households in England (IoD25 Income domain). Areas outside England dim.
          </p>
        )}
      </div>

      {/* Active Layer Summary + Tap Definition */}
      <div className="rounded border border-line bg-ground p-3.5 text-xs">
        {layerDomain === 'cobens' ? (
          <>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-semibold text-ink">{activeCobensMeta.label}</div>
                <div className="text-muted">Modelled 2025–2050 present value (today&apos;s money)</div>
              </div>
              <button
                type="button"
                onClick={() => setShowCaveat((v) => !v)}
                className="shrink-0 font-medium text-action underline underline-offset-2"
              >
                {showCaveat ? 'Hide detail' : 'What this means'}
              </button>
            </div>
            <dl className="mt-2.5 grid grid-cols-2 gap-2 border-t border-line pt-2.5 tabular-nums">
              <div>
                <dt className="text-[11px] text-muted">UK total (2025–2050)</dt>
                <dd className="font-semibold text-ink">
                  {formatTotalBillionsOrMillions(activeCobensMeta.total, false)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted">Typical area</dt>
                <dd className="font-semibold text-ink">
                  {cobensUnit === 'per_person'
                    ? `${formatGbpPerPerson(activeCobensMeta.perPersonMedian * 1_000_000, false)} per person`
                    : formatTotalBillionsOrMillions(activeCobensMeta.median, false)}
                </dd>
              </div>
            </dl>
            {activeCobensMeta.key === 'excess_heat' ? (
              <p className="mt-2 text-[11px] text-muted">
                Near £0 everywhere in the UK (under £0.01 per person); colour scale kept unstretched.
              </p>
            ) : (
              activeCobensMeta.sourceNote && (
                <p className="mt-2 text-[11px] text-muted">{activeCobensMeta.sourceNote}.</p>
              )
            )}
            {showCaveat && (
              <div className="mt-2.5 space-y-1 border-t border-line pt-2 text-[11px] text-muted">
                <p>
                  Estimated scenario benefits and costs under the Climate Change Committee Seventh
                  Carbon Budget pathway, not measured outcomes.
                </p>
                <p>
                  Physical activity and travel layers carry benefits or costs only because no single
                  national condition dataset is paired to them.
                </p>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-semibold text-ink">{activeCondMeta.label}</div>
                <div className="text-muted">
                  {activeCondMeta.sourceYear} · England ({condMeta.englandCount.toLocaleString()} areas)
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCaveat((v) => !v)}
                className="shrink-0 font-medium text-action underline underline-offset-2"
              >
                {showCaveat ? 'Hide detail' : 'Define term'}
              </button>
            </div>
            <dl className="mt-2.5 grid grid-cols-3 gap-2 border-t border-line pt-2.5 tabular-nums">
              <div>
                <dt className="text-[11px] text-muted">Lowest third</dt>
                <dd className="font-semibold text-ink">
                  Under {formatConditionThreshold(activeCondMeta.p33, activeCondMeta.key)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted">Middle third</dt>
                <dd className="font-semibold text-ink">
                  {formatConditionThreshold(activeCondMeta.p33, activeCondMeta.key)}–
                  {formatConditionThreshold(activeCondMeta.topThirdCutoff, activeCondMeta.key)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted">Highest third</dt>
                <dd className="font-semibold text-pressure">
                  {formatConditionThreshold(activeCondMeta.topThirdCutoff, activeCondMeta.key)}+
                </dd>
              </div>
            </dl>
            <p className="mt-2 text-[11px] text-muted">
              {activeCondMeta.caveat.replace(/cut-off/gi, 'level')}
            </p>
            {showCaveat && (
              <div className="mt-2 space-y-1 border-t border-line pt-2 text-[11px] text-ink">
                <p>{activeCondMeta.plainDefinition}</p>
                <p className="text-muted">
                  Source: {activeCondMeta.sourceName} ({activeCondMeta.licence})
                </p>
              </div>
            )}
          </>
        )}
      </div>

      <p className="text-xs text-muted">
        Select any neighbourhood on the map or search above to open its Area Card.
      </p>
    </div>
  );
}
