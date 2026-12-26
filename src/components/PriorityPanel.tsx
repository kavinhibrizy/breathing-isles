'use client';

import React, { useMemo, useState } from 'react';
import { useAtlasV2Store } from '../lib/atlasV2Store';
import { formatConditionThreshold, formatResidentsCount } from '../lib/formatters';
import { getTop10PriorityAreas, type PriorityIssueId } from '../lib/v2Analysis';
import TopTenList from './TopTenList';

const ISSUE_TABS: Array<{ id: PriorityIssueId; label: string }> = [
  { id: 'air_pm25', label: 'PM2.5' },
  { id: 'air_no2', label: 'NO2' },
  { id: 'noise', label: 'Noise' },
  { id: 'cold_homes', label: 'Cold homes' },
];

export default function PriorityPanel() {
  const ready = useAtlasV2Store((s) => s.ready);
  const meta = useAtlasV2Store((s) => s.meta);
  const condMeta = useAtlasV2Store((s) => s.condMeta);
  const names = useAtlasV2Store((s) => s.names);
  const decodedAreas = useAtlasV2Store((s) => s.decodedAreas);
  const priorityIssue = useAtlasV2Store((s) => s.priorityIssue);
  const priorityPressureCutoff = useAtlasV2Store((s) => s.priorityPressureCutoff);
  const priorityGainCutoffGbp = useAtlasV2Store((s) => s.priorityGainCutoffGbp);
  const priorityGroupFilter = useAtlasV2Store((s) => s.priorityGroupFilter);
  const priorityResult = useAtlasV2Store((s) => s.priorityResult);

  const setPriorityIssue = useAtlasV2Store((s) => s.setPriorityIssue);
  const setPriorityCutoffs = useAtlasV2Store((s) => s.setPriorityCutoffs);
  const resetPriorityCutoffs = useAtlasV2Store((s) => s.resetPriorityCutoffs);
  const setPriorityGroupFilter = useAtlasV2Store((s) => s.setPriorityGroupFilter);
  const selectArea = useAtlasV2Store((s) => s.selectArea);

  const [showHighSettings, setShowHighSettings] = useState(false);

  const activeTopGroup = priorityGroupFilter === 'all' ? 'act_first' : priorityGroupFilter;
  const topTen = useMemo(() => {
    if (!priorityResult || !condMeta || !decodedAreas || !meta || !names) {
      return { sortedByText: '', entries: [] };
    }
    return getTop10PriorityAreas(priorityResult, condMeta, decodedAreas, meta, names, activeTopGroup, 10);
  }, [priorityResult, condMeta, decodedAreas, meta, names, activeTopGroup]);

  if (!ready || !condMeta || !priorityResult) {
    return <div className="p-5 text-sm text-muted">Loading priority finder…</div>;
  }

  const issueSpec = condMeta.priorityIssues.find((p) => p.id === priorityIssue)!;
  const pressCol = condMeta.columns.find((c) => c.key === issueSpec.pressureKey)!;
  const benefitLabel = issueSpec.gainLabel.replace(/gain/gi, 'benefit');

  const isDefault =
    Math.abs(priorityPressureCutoff - issueSpec.pressureTopThird) < 0.05 &&
    Math.abs(priorityGainCutoffGbp - issueSpec.gainTopThirdGbp) < 1;

  const pStep =
    issueSpec.pressureKey === 'noise_55db'
      ? 1
      : issueSpec.pressureKey === 'fuel_poverty'
        ? 0.2
        : 0.1;

  const maxGainSlider =
    priorityIssue === 'cold_homes'
      ? 350
      : priorityIssue === 'noise'
        ? 3000
        : 1500;

  const activeGroupLabel =
    priorityResult.groups.find((g) => g.id === activeTopGroup)?.label ?? 'Act first';

  return (
    <div className="space-y-4 p-4 md:p-5">
      <div className="text-xs text-muted">
        <span className="font-semibold text-ink">
          England only ({condMeta.englandCount.toLocaleString('en-GB')} areas).
        </span>{' '}
        Crosses today&apos;s measured pressure with 2025–2050 modelled benefit. Wales, Scotland &amp; Northern Ireland keep
        2025–2050 figures without condition baselines.
      </div>

      {/* Issue Selector: PM2.5 | NO2 | Noise | Cold homes */}
      <div>
        <div className="mb-1.5 text-xs font-semibold text-ink">Choose an issue</div>
        <div className="grid grid-cols-4 gap-1.5">
          {ISSUE_TABS.map((tab) => {
            const active = priorityIssue === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPriorityIssue(tab.id)}
                aria-pressed={active}
                className={`rounded border px-2 py-1.5 text-center text-xs ${
                  active
                    ? 'border-action bg-action text-white font-medium'
                    : 'border-line bg-panel text-ink hover:border-muted hover:bg-ground'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <p className="mt-1.5 text-[11px] text-muted">
          Pairing <span className="font-medium text-ink">{issueSpec.pressureLabel}</span> with{' '}
          <span className="font-medium text-ink">{benefitLabel}</span> (per person).
          {priorityIssue === 'noise' && ' 55 dB level · combined transport noise only.'}
        </p>
      </div>

      {/* Collapsible "Change what counts as high" controls (hidden by default) */}
      <div className="rounded border border-line bg-ground p-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-muted tabular-nums">
            <span className="font-semibold text-ink">What counts as high:</span>{' '}
            {formatConditionThreshold(priorityPressureCutoff, issueSpec.pressureKey)}+ and £
            {Math.round(priorityGainCutoffGbp).toLocaleString('en-GB')}+/person
          </div>
          <button
            type="button"
            aria-expanded={showHighSettings}
            onClick={() => setShowHighSettings((v) => !v)}
            className="shrink-0 font-medium text-action underline underline-offset-2"
          >
            {showHighSettings ? 'Hide controls' : 'Change what counts as high'}
          </button>
        </div>

        {showHighSettings && (
          <div className="mt-3 space-y-3 border-t border-line pt-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-ink">What counts as high</span>
              <button
                type="button"
                disabled={isDefault}
                onClick={resetPriorityCutoffs}
                className="text-[11px] font-medium text-action underline underline-offset-2 disabled:text-muted disabled:no-underline"
              >
                Reset to top third
              </button>
            </div>

            {/* Pressure threshold */}
            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="priority-pressure-cut" className="text-ink">
                  Current pressure ({issueSpec.pressureUnit})
                </label>
                <div className="flex items-center gap-1 tabular-nums">
                  <span className="text-muted">&ge;</span>
                  <input
                    id="priority-pressure-cut"
                    type="number"
                    step={pStep}
                    min={pressCol.min}
                    max={pressCol.max}
                    value={Number(priorityPressureCutoff.toFixed(1))}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) {
                        setPriorityCutoffs(val, priorityGainCutoffGbp);
                      }
                    }}
                    className="w-20 rounded border border-line bg-panel px-2 py-1 text-right text-xs font-semibold text-ink"
                  />
                </div>
              </div>
              <input
                type="range"
                aria-label="What counts as high for current pressure"
                min={pressCol.min}
                max={pressCol.p98}
                step={pStep}
                value={Math.min(pressCol.p98, Math.max(pressCol.min, priorityPressureCutoff))}
                onChange={(e) =>
                  setPriorityCutoffs(Number(e.target.value), priorityGainCutoffGbp)
                }
                className="mt-1.5 w-full accent-pressure"
              />
              <div className="flex justify-between text-[10px] tabular-nums text-muted">
                <span>
                  Default top third: {formatConditionThreshold(issueSpec.pressureTopThird, issueSpec.pressureKey)}
                </span>
                <span>
                  Typical area: {formatConditionThreshold(pressCol.median, issueSpec.pressureKey)}
                </span>
              </div>
            </div>

            {/* Benefit threshold */}
            <div className="border-t border-line pt-2.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="priority-gain-cut" className="text-ink">
                  Modelled benefit (£ per person)
                </label>
                <div className="flex items-center gap-1 tabular-nums">
                  <span className="text-muted">&ge; £</span>
                  <input
                    id="priority-gain-cut"
                    type="number"
                    step={10}
                    min={0}
                    max={5000}
                    value={Math.round(priorityGainCutoffGbp)}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) {
                        setPriorityCutoffs(priorityPressureCutoff, val);
                      }
                    }}
                    className="w-20 rounded border border-line bg-panel px-2 py-1 text-right text-xs font-semibold text-ink"
                  />
                </div>
              </div>
              <input
                type="range"
                aria-label="What counts as high for modelled benefit"
                min={0}
                max={maxGainSlider}
                step={10}
                value={Math.min(maxGainSlider, Math.max(0, priorityGainCutoffGbp))}
                onChange={(e) =>
                  setPriorityCutoffs(priorityPressureCutoff, Number(e.target.value))
                }
                className="mt-1.5 w-full accent-action"
              />
              <div className="flex justify-between text-[10px] tabular-nums text-muted">
                <span>
                  Default top third: £{Math.round(issueSpec.gainTopThirdGbp).toLocaleString('en-GB')} per person
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Four Named Groups with Area Counts & Residents */}
      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-xs font-semibold text-ink">Four priority groups</span>
          {priorityGroupFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setPriorityGroupFilter('all')}
              className="text-[11px] font-medium text-action underline underline-offset-2"
            >
              Show all four
            </button>
          )}
        </div>

        <div className="space-y-2">
          {priorityResult.groups.map((grp) => {
            const active = priorityGroupFilter === grp.id;
            return (
              <button
                key={grp.id}
                type="button"
                onClick={() => setPriorityGroupFilter(active ? 'all' : grp.id)}
                aria-pressed={active}
                className={`block w-full rounded border p-2.5 text-left text-xs ${
                  active
                    ? 'border-ink bg-ground ring-1 ring-ink'
                    : 'border-line bg-panel hover:border-muted hover:bg-ground'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-block h-3 w-3.5 shrink-0 rounded-xs border border-line"
                      style={{ backgroundColor: grp.color }}
                    />
                    <span className="font-semibold text-ink">{grp.label}</span>
                  </div>
                  <span className="tabular-nums font-semibold text-ink">
                    {grp.areas.toLocaleString('en-GB')} areas
                  </span>
                </div>
                <div className="mt-1 tabular-nums text-[11px] text-muted">
                  {formatResidentsCount(grp.residents)} residents (2021)
                </div>
                <p className="mt-1 text-[11px] leading-snug text-muted">{grp.description}</p>
              </button>
            );
          })}
        </div>

        <p className="text-[11px] text-muted">
          Group counts apply to this single issue. Places often rank high on more than one issue—do not add{' '}
          <span className="font-medium text-ink">Act first</span> counts across issues.
        </p>
      </div>

      {/* Top 10 List next to the map */}
      <TopTenList
        title={`Top 10 · ${activeGroupLabel}`}
        sortedByText={topTen.sortedByText}
        entries={topTen.entries}
        onSelectArea={(idx) => selectArea(idx, true)}
      />
    </div>
  );
}
