'use client';

import React, { useState } from 'react';
import { VALUE_COLUMNS, type ValueColumnKey } from '../lib/areasCodec';
import {
  ENGLAND_AREA_COUNT,
  describeConditionThird,
  type ConditionColumnKey,
  type ConditionThirdLabel,
} from '../lib/conditionsCodec';
import { useAtlasV2Store } from '../lib/atlasV2Store';
import {
  countryNameForCode,
  formatCheckedIsoDate,
  formatConditionThreshold,
  formatConditionValue,
  formatGbpPerPerson,
  formatMillionsPerArea,
  incomeDecilePlainLabel,
} from '../lib/formatters';
import { computeAreaQuickSummary, matchActionsForArea } from '../lib/v2Analysis';

export default function AreaCard() {
  const meta = useAtlasV2Store((s) => s.meta);
  const condMeta = useAtlasV2Store((s) => s.condMeta);
  const actionsData = useAtlasV2Store((s) => s.actionsData);
  const names = useAtlasV2Store((s) => s.names);
  const decodedAreas = useAtlasV2Store((s) => s.decodedAreas);
  const decodedCond = useAtlasV2Store((s) => s.decodedCond);
  const columnCache = useAtlasV2Store((s) => s.columnCache);
  const workspaceTab = useAtlasV2Store((s) => s.workspaceTab);
  const selectedAreaIdx = useAtlasV2Store((s) => s.selectedAreaIdx);
  const activeCobensKey = useAtlasV2Store((s) => s.activeCobensKey);
  const activeConditionKey = useAtlasV2Store((s) => s.activeConditionKey);
  const layerDomain = useAtlasV2Store((s) => s.layerDomain);

  const selectArea = useAtlasV2Store((s) => s.selectArea);
  const startCompareFromArea = useAtlasV2Store((s) => s.startCompareFromArea);
  const setActiveCobensKey = useAtlasV2Store((s) => s.setActiveCobensKey);
  const setActiveConditionKey = useAtlasV2Store((s) => s.setActiveConditionKey);
  const getAreaCobensDisplayValue = useAtlasV2Store((s) => s.getAreaCobensDisplayValue);

  const [openDefinition, setOpenDefinition] = useState<string | null>(null);

  if (selectedAreaIdx === null || !meta || !names || !decodedAreas) return null;

  const idx = selectedAreaIdx;
  const code = meta.codes[idx];
  const areaName = names[idx] ?? code;
  const la = meta.localAuthorities[decodedAreas.laIdx[idx]];
  const pop = decodedAreas.population[idx];
  const hasCobensData = decodedAreas.hasData[idx] === 1;
  const isEngland = idx < ENGLAND_AREA_COUNT && Boolean(decodedCond && condMeta);

  const toggleDef = (id: string) =>
    setOpenDefinition((cur) => (cur === id ? null : id));

  // England current conditions + priority highlights
  const condRows: Array<{
    key: Exclude<ConditionColumnKey, 'income_score'>;
    label: string;
    value: number;
    p33: number;
    median: number;
    topThird: number;
    min: number;
    max: number;
    verdict: ConditionThirdLabel;
    definition: string;
    caveat: string;
    noteTag?: string;
  }> = [];

  let incomeDecile = 0;
  let incomePct = 0;
  const actFirstIssues: string[] = [];

  if (isEngland && decodedCond && condMeta) {
    incomeDecile = decodedCond.incomeDecile[idx];
    incomePct = decodedCond.incomeScore[idx];

    const specList: Array<{
      key: Exclude<ConditionColumnKey, 'income_score'>;
      val: number;
      noteTag?: string;
    }> = [
      { key: 'fuel_poverty', val: decodedCond.fuelPoverty[idx] },
      {
        key: 'noise_55db',
        val: decodedCond.noise55Pct[idx],
        noteTag: '55 dB level · transport noise only',
      },
      { key: 'pm25', val: decodedCond.pm25[idx] },
      { key: 'no2', val: decodedCond.no2[idx] },
    ];

    for (const item of specList) {
      const col = condMeta.columns.find((c) => c.key === item.key)!;
      condRows.push({
        key: item.key,
        label: col.label,
        value: item.val,
        p33: col.p33,
        median: col.median,
        topThird: col.topThirdCutoff,
        min: col.min,
        max: col.max,
        verdict: describeConditionThird(item.val, col.p33, col.topThirdCutoff),
        definition: col.plainDefinition,
        caveat: col.caveat.replace(/cut-off/gi, 'threshold'),
        noteTag: item.noteTag,
      });
    }

    if (hasCobensData) {
      const aqGainPp = ((getAreaCobensRawPerPerson(decodedAreas, meta, idx, 'air_quality')));
      const nzGainPp = ((getAreaCobensRawPerPerson(decodedAreas, meta, idx, 'noise')));
      const coldPlusDampPp =
        getAreaCobensRawPerPerson(decodedAreas, meta, idx, 'excess_cold') +
        getAreaCobensRawPerPerson(decodedAreas, meta, idx, 'dampness');

      const pAirPm = condMeta.priorityIssues.find((p) => p.id === 'air_pm25')!;
      const pAirNo2 = condMeta.priorityIssues.find((p) => p.id === 'air_no2')!;
      const pNoise = condMeta.priorityIssues.find((p) => p.id === 'noise')!;
      const pCold = condMeta.priorityIssues.find((p) => p.id === 'cold_homes')!;

      if (
        (decodedCond.pm25[idx] >= pAirPm.pressureTopThird ||
          decodedCond.no2[idx] >= pAirNo2.pressureTopThird) &&
        aqGainPp >= pAirPm.gainTopThirdGbp
      ) {
        actFirstIssues.push('Air quality');
      }
      if (decodedCond.noise55Pct[idx] >= pNoise.pressureTopThird && nzGainPp >= pNoise.gainTopThirdGbp) {
        actFirstIssues.push('Transport noise');
      }
      if (
        decodedCond.fuelPoverty[idx] >= pCold.pressureTopThird &&
        coldPlusDampPp >= pCold.gainTopThirdGbp
      ) {
        actFirstIssues.push('Cold homes');
      }
    }
  }

  // Decode all 11 CO-BENS categories per person for this area around a shared zero line
  const cobCategories = VALUE_COLUMNS.filter((k) => k !== 'sum');
  const cobRows = cobCategories.map((key) => {
    const colMeta = meta.columns.find((c) => c.key === key)!;
    const perPerson = hasCobensData ? getAreaCobensRawPerPerson(decodedAreas, meta, idx, key) : Number.NaN;
    return {
      key,
      label: colMeta.label,
      perPerson,
      isNearZero: colMeta.isNearZero,
      sourceNote:
        key === 'excess_heat'
          ? 'Near £0 everywhere in the UK (under £0.01 per person)'
          : colMeta.sourceNote,
      noConditionNote:
        key === 'physical_activity' ||
        key === 'hassle_costs' ||
        key === 'congestion' ||
        key === 'road_safety' ||
        key === 'road_repairs'
          ? 'Modelled benefit or cost only (no baseline condition data)'
          : undefined,
    };
  });

  const netPerPerson = hasCobensData ? getAreaCobensDisplayValue(idx, 'sum') : Number.NaN;
  const engSumMeta = meta.columns[0];
  const engMedianSumPp = Math.round(engSumMeta.perPersonMedian * 1_000_000);
  const netPerPersonTrue = hasCobensData ? getAreaCobensRawPerPerson(decodedAreas, meta, idx, 'sum') : Number.NaN;
  const areaTotalMillions = hasCobensData ? getAreaCobensMillions(decodedAreas, meta, idx, 'sum') : Number.NaN;

  const maxAbsRow = Math.max(
    150,
    ...cobRows.map((r) => (Number.isFinite(r.perPerson) ? Math.abs(r.perPerson) : 0))
  );

  const matchedActions = matchActionsForArea(
    idx,
    actionsData,
    decodedAreas,
    meta,
    decodedCond,
    condMeta,
    columnCache
  );
  const quickSummary = computeAreaQuickSummary({
    isEngland,
    hasCobensData,
    netPerPersonTrue,
    condRows: condRows.map((r) => ({
      key: r.key,
      label: r.label,
      value: r.value,
      median: r.median,
      verdict: r.verdict,
    })),
    actFirstIssues,
    matchedActions,
  });
  const backTabLabel =
    workspaceTab === 'combine'
      ? 'Combine'
      : workspaceTab === 'priority'
        ? 'Priority'
        : workspaceTab === 'compare'
          ? 'Compare'
          : 'Explore';

  return (
    <div className="space-y-5 p-4 md:p-5">
      {/* Top breadcrumb */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => selectArea(null)}
          className="text-xs font-medium text-action hover:underline"
        >
          Back to {backTabLabel}
        </button>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded border border-line bg-panel px-2 py-0.5 text-[11px] font-medium text-ink hover:border-ink/50 hover:bg-ground"
          >
            Print A4 brief
          </button>
          <button
            type="button"
            onClick={() => startCompareFromArea(idx)}
            className="rounded border border-line bg-panel px-2 py-0.5 text-[11px] font-medium text-ink hover:border-ink/50 hover:bg-ground"
          >
            Compare with another place
          </button>
          <span className="tabular-nums text-xs text-muted">{code}</span>
        </div>
      </div>

      {/* Area Title & Two-Line Summary Lead */}
      <div className="border-b border-line pb-4">
        <h2 className="font-display text-2xl font-normal leading-tight text-ink">{areaName}</h2>
        <div className="mt-1 text-xs text-muted">
          {la?.name ?? 'Unknown council'} · {countryNameForCode(code)} ·{' '}
          <span className="tabular-nums">{pop.toLocaleString('en-GB')}</span> residents (2021)
        </div>

        {/* Two-line plain summary: biggest issue + first option to consider */}
        <div className="mt-3 space-y-2 rounded border border-ink/20 bg-ground p-3 text-xs leading-relaxed">
          <p className="text-ink">
            <span className="font-semibold">Biggest issue here: </span>
            {quickSummary.issueLine}
          </p>
          <p className="text-ink">
            <span className="font-semibold">First option to consider: </span>
            {quickSummary.optionLine}
          </p>
        </div>

        {/* Deprivation context line per Decision #3 */}
        <div className="mt-2.5 rounded border border-line bg-panel px-3 py-2 text-xs">
          {isEngland ? (
            <>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium text-ink">
                  Income context: {incomeDecilePlainLabel(incomeDecile)}
                </span>
                <button
                  type="button"
                  onClick={() => toggleDef('income')}
                  className="shrink-0 text-[11px] font-medium text-action underline underline-offset-2"
                >
                  {openDefinition === 'income' ? 'Hide' : 'Define'}
                </button>
              </div>
              <div className="mt-0.5 tabular-nums text-[11px] text-muted">
                Estimated {incomePct.toFixed(1)}% low-income households (Band {incomeDecile} of 10 in England)
              </div>
              {openDefinition === 'income' && (
                <p className="mt-1.5 border-t border-line pt-1.5 text-[11px] text-muted">
                  From the Income domain of the English Indices of Deprivation 2025. Used as local
                  context rather than a priority threshold.
                </p>
              )}
            </>
          ) : (
            <div className="text-muted">
              Income context: <span className="font-medium text-ink">Condition data not yet added</span>
            </div>
          )}
        </div>

        {actFirstIssues.length > 0 && (
          <div className="mt-2.5 rounded border border-action/30 bg-action-soft px-3 py-2 text-xs text-ink">
            <span className="font-semibold text-action">Act first match: </span>
            {actFirstIssues.join(', ')} (both current pressure and modelled benefit sit in England&apos;s
            highest third).
          </div>
        )}
      </div>

      {/* SECTION 1: CURRENT CONDITIONS */}
      <section aria-labelledby="area-conditions-heading" className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h3 id="area-conditions-heading" className="text-xs font-semibold text-ink">
            Current conditions
          </h3>
          {isEngland && <span className="text-[11px] text-muted">Compared with England</span>}
        </div>

        {!isEngland ? (
          <div className="rounded border border-line bg-ground p-3.5 text-xs text-muted">
            <div className="font-semibold text-ink">Condition data not yet added</div>
            <p className="mt-1">
              Current condition baselines currently cover England only. All modelled 2025–2050 climate
              benefits and costs for this area appear below.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {condRows.map((row) => {
              const span = Math.max(row.max - row.min, 1e-6);
              const valPct = Math.max(3, Math.min(97, ((row.value - row.min) / span) * 100));
              const medPct = Math.max(3, Math.min(97, ((row.median - row.min) / span) * 100));
              const topThirdPct = Math.max(3, Math.min(97, ((row.topThird - row.min) / span) * 100));
              const isHighThird = row.verdict === 'Highest third';
              const isMidThird = row.verdict === 'Middle third';
              const isMapped = layerDomain === 'condition' && activeConditionKey === row.key;

              return (
                <div
                  key={row.key}
                  className={`rounded border p-2.5 text-xs transition-colors ${
                    isMapped ? 'border-pressure bg-pressure-soft/60' : 'border-line bg-panel'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveConditionKey(row.key)}
                      className="text-left font-semibold text-ink hover:text-action"
                    >
                      {row.label}
                    </button>
                    <div className="flex items-center gap-2">
                      <span className="tabular-nums font-semibold text-ink">
                        {formatConditionValue(row.value, row.key)}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleDef(row.key)}
                        className="text-[11px] font-medium text-action underline underline-offset-2"
                      >
                        {openDefinition === row.key ? 'Hide' : '?'}
                      </button>
                    </div>
                  </div>

                  {/* Position bar with England median & Top-Third markers */}
                  <div className="relative mt-2 h-2 w-full rounded-full bg-ground">
                    <div
                      className="absolute inset-y-0 right-0 rounded-r-full bg-pressure/15"
                      style={{ left: `${topThirdPct}%` }}
                    />
                    <div
                      className="absolute -top-0.5 h-3 w-0.5 bg-muted"
                      style={{ left: `${medPct}%` }}
                      title={`Typical place: ${formatConditionThreshold(row.median, row.key)}`}
                    />
                    <div
                      className={`absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-panel ${
                        isHighThird ? 'bg-pressure' : 'bg-ink'
                      }`}
                      style={{ left: `${valPct}%` }}
                    />
                  </div>

                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                        isHighThird
                          ? 'bg-pressure-soft text-pressure'
                          : isMidThird
                            ? 'bg-[#FBF3E4] text-[#8A5410]'
                            : 'bg-ground text-muted'
                      }`}
                    >
                      {row.verdict}
                    </span>
                    <span className="tabular-nums text-[11px] text-muted">
                      Most places ~{formatConditionThreshold(row.median, row.key)}
                    </span>
                  </div>

                  {row.noteTag && (
                    <div className="mt-1 text-[11px] text-muted">{row.noteTag}</div>
                  )}

                  {openDefinition === row.key && (
                    <div className="mt-2 space-y-1 border-t border-line pt-1.5 text-[11px] text-muted">
                      <p className="text-ink">{row.definition}</p>
                      <p>{row.caveat}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* SECTION 2: MODELLED 2025-2050 GAINS & COSTS */}
      <section aria-labelledby="area-cobens-heading" className="space-y-3 border-t border-line pt-4">
        <div className="flex items-baseline justify-between gap-2">
          <h3 id="area-cobens-heading" className="text-xs font-semibold text-ink">
            Modelled 2025–2050 impacts (£ per person)
          </h3>
          <span className="text-[11px] text-muted">Not current conditions</span>
        </div>

        <div className="rounded border border-line bg-ground p-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-medium text-muted">Net total</span>
            <span className="tabular-nums text-base font-semibold text-ink">
              {hasCobensData ? `${formatGbpPerPerson(netPerPersonTrue)} per person` : 'No data'}
            </span>
          </div>
          {hasCobensData ? (
            <div className="mt-1 flex items-baseline justify-between text-[11px] text-muted tabular-nums">
              <span>Area total (2025–2050): {formatMillionsPerArea(areaTotalMillions)}</span>
              <span>UK typical ~£{engMedianSumPp.toLocaleString('en-GB')} per person</span>
            </div>
          ) : (
            <p className="mt-1 text-[11px] text-muted">
              No CO-BENS modelled row is published for this Data Zone.
            </p>
          )}
          {Number.isFinite(netPerPerson) && layerDomain === 'cobens' && activeCobensKey === 'sum' && (
            <div className="mt-1 text-[11px] text-action">Currently shown on the map</div>
          )}
        </div>

        {/* 11-row shared zero-line breakdown */}
        <div className="space-y-1.5">
          {cobRows.map((row) => {
            const isMapped = layerDomain === 'cobens' && activeCobensKey === row.key;
            const val = row.perPerson;
            const pct = Number.isFinite(val) ? Math.min(100, (Math.abs(val) / maxAbsRow) * 100) : 0;
            const isNeg = Number.isFinite(val) && val < 0;

            return (
              <button
                key={row.key}
                type="button"
                onClick={() => setActiveCobensKey(row.key)}
                className={`block w-full rounded border px-2.5 py-1.5 text-left text-xs transition-colors ${
                  isMapped ? 'border-action bg-action-soft/60' : 'border-transparent hover:border-line hover:bg-ground'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-ink">{row.label}</span>
                  <span
                    className={`tabular-nums font-semibold ${
                      !Number.isFinite(val)
                        ? 'text-muted'
                        : isNeg
                          ? 'text-pressure'
                          : val > 0
                            ? 'text-action'
                            : 'text-muted'
                    }`}
                  >
                    {Number.isFinite(val) ? formatGbpPerPerson(val) : 'No data'}
                  </span>
                </div>

                {/* Diverging bar around midpoint zero */}
                <div className="mt-1 grid grid-cols-2 items-center gap-0">
                  <div className="flex h-1.5 justify-end bg-ground">
                    {isNeg && (
                      <div
                        className="h-full rounded-l-xs bg-[#DE8F4E]"
                        style={{ width: `${pct}%` }}
                      />
                    )}
                  </div>
                  <div className="flex h-1.5 justify-start border-l border-ink/25 bg-ground">
                    {Number.isFinite(val) && val > 0 && (
                      <div
                        className="h-full rounded-r-xs bg-action"
                        style={{ width: `${pct}%` }}
                      />
                    )}
                  </div>
                </div>

                {(row.noConditionNote || row.sourceNote) && (
                  <div className="mt-0.5 text-[10px] text-muted">
                    {row.noConditionNote ?? row.sourceNote}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* SECTION 3: OPTIONS TO CONSIDER (only when verified actions.json trigger is met) */}
      <section aria-labelledby="area-actions-heading" className="space-y-2.5 border-t border-line pt-4">
        <div className="flex items-baseline justify-between gap-2">
          <h3 id="area-actions-heading" className="text-xs font-semibold text-ink">
            Options to consider
          </h3>
          {actionsData && (
            <span className="text-[11px] text-muted">
              Checked {formatCheckedIsoDate(actionsData.lastChecked)}
            </span>
          )}
        </div>

        {matchedActions.length === 0 ? (
          <div className="rounded border border-line bg-ground p-3 text-xs text-muted">
            {isEngland
              ? 'No action rules in actions.json match the thresholds for this neighbourhood.'
              : 'No rule applies here yet: verified action rules currently cover England only.'}
          </div>
        ) : (
          <div className="space-y-2.5">
            {matchedActions.map((rule) => (
              <article
                key={rule.id}
                className="space-y-1.5 rounded border border-line bg-ground p-3 text-xs"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold text-action">{rule.issue}</span>
                  <span className="text-[10px] text-muted">
                    Last checked {formatCheckedIsoDate(rule.lastChecked)}
                  </span>
                </div>
                <p className="text-[11px] text-muted">{rule.trigger.summary}</p>
                <p className="text-ink">
                  <span className="font-semibold">Who can act:</span> {rule.whoCanAct}
                </p>
                <p className="text-ink">
                  <span className="font-semibold">Action:</span> {rule.action}
                </p>
                <p className="text-muted">
                  <span className="font-semibold text-ink">Trade-off:</span> {rule.tradeOff}
                </p>
                <div className="pt-0.5 text-[11px]">
                  {rule.sourceUrl.startsWith('https://') ? (
                    <a
                      href={rule.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-action underline underline-offset-2 hover:text-ink"
                    >
                      {rule.sourceTitle}
                    </a>
                  ) : (
                    <span className="font-medium text-muted">{rule.sourceTitle}</span>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function getAreaCobensRawPerPerson(
  decodedAreas: NonNullable<ReturnType<typeof useAtlasV2Store.getState>['decodedAreas']>,
  meta: NonNullable<ReturnType<typeof useAtlasV2Store.getState>['meta']>,
  areaIdx: number,
  key: ValueColumnKey
): number {
  const colIdx = VALUE_COLUMNS.indexOf(key);
  const colMeta = meta.columns[colIdx];
  let millions = decodedAreas.qValues[colIdx][areaIdx] * colMeta.scale;
  const overrides = meta.subQuantumExact?.[key];
  if (overrides) {
    for (const [oIdx, exact] of overrides) {
      if (oIdx === areaIdx) {
        millions = exact;
        break;
      }
    }
  }
  const pop = decodedAreas.population[areaIdx];
  return pop > 0 ? (millions * 1_000_000) / pop : 0;
}

function getAreaCobensMillions(
  decodedAreas: NonNullable<ReturnType<typeof useAtlasV2Store.getState>['decodedAreas']>,
  meta: NonNullable<ReturnType<typeof useAtlasV2Store.getState>['meta']>,
  areaIdx: number,
  key: ValueColumnKey
): number {
  const colIdx = VALUE_COLUMNS.indexOf(key);
  const colMeta = meta.columns[colIdx];
  let millions = decodedAreas.qValues[colIdx][areaIdx] * colMeta.scale;
  const overrides = meta.subQuantumExact?.[key];
  if (overrides) {
    for (const [oIdx, exact] of overrides) {
      if (oIdx === areaIdx) {
        millions = exact;
        break;
      }
    }
  }
  return millions;
}
