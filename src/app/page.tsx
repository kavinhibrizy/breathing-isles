'use client';

import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useAtlasV2Store } from '../lib/atlasV2Store';
import type { WorkspaceTab } from '../lib/v2Analysis';
import { buildSearchParamsFromState, parseSearchParamsToState } from '../lib/v2UrlState';
import SearchBox from '../components/SearchBox';
import ExplorePanel from '../components/ExplorePanel';
import CombinePanel from '../components/CombinePanel';
import PriorityPanel from '../components/PriorityPanel';
import AreaCard from '../components/AreaCard';
import AboutModal from '../components/AboutModal';
import StartScreen from '../components/StartScreen';
import StoryPanel from '../components/StoryPanel';
import ComparePanel from '../components/ComparePanel';
import PrintableAreaBrief from '../components/PrintableAreaBrief';
import StartDioramaHost from '../components/StartDioramaHost';

// Lazy-load MapLibre GL and DataTablePanel so the start screen does not download maplibre-gl upfront
const V2Map = dynamic(() => import('../components/V2Map'), { ssr: false });
const DataTablePanel = dynamic(() => import('../components/DataTablePanel'), { ssr: false });

const WORKSPACE_TABS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'explore', label: 'Explore' },
  { id: 'combine', label: 'Combine' },
  { id: 'priority', label: 'Priority' },
  { id: 'compare', label: 'Compare' },
];

export default function HomePage() {
  const loadData = useAtlasV2Store((s) => s.loadData);
  const ready = useAtlasV2Store((s) => s.ready);
  const error = useAtlasV2Store((s) => s.error);
  const workspaceTab = useAtlasV2Store((s) => s.workspaceTab);
  const showStartScreen = useAtlasV2Store((s) => s.showStartScreen);
  const dioramaFlightActive = useAtlasV2Store((s) => s.dioramaFlightActive);
  const storyActive = useAtlasV2Store((s) => s.storyActive);
  const storyStep = useAtlasV2Store((s) => s.storyStep);
  const setWorkspaceTab = useAtlasV2Store((s) => s.setWorkspaceTab);
  const openStartScreen = useAtlasV2Store((s) => s.openStartScreen);
  const completeDioramaFlight = useAtlasV2Store((s) => s.completeDioramaFlight);
  const skipStoryTour = useAtlasV2Store((s) => s.skipStoryTour);
  const selectedAreaIdx = useAtlasV2Store((s) => s.selectedAreaIdx);
  const searchResetNonce = useAtlasV2Store((s) => s.searchResetNonce);
  const names = useAtlasV2Store((s) => s.names);
  const meta = useAtlasV2Store((s) => s.meta);
  const codeToIndex = useAtlasV2Store((s) => s.codeToIndex);
  const layerDomain = useAtlasV2Store((s) => s.layerDomain);
  const activeCobensKey = useAtlasV2Store((s) => s.activeCobensKey);
  const cobensUnit = useAtlasV2Store((s) => s.cobensUnit);
  const activeConditionKey = useAtlasV2Store((s) => s.activeConditionKey);
  const combineMode = useAtlasV2Store((s) => s.combineMode);
  const combineLayerA = useAtlasV2Store((s) => s.combineLayerA);
  const combineLayerB = useAtlasV2Store((s) => s.combineLayerB);
  const priorityIssue = useAtlasV2Store((s) => s.priorityIssue);
  const compareTargetA = useAtlasV2Store((s) => s.compareTargetA);
  const compareTargetB = useAtlasV2Store((s) => s.compareTargetB);
  const mobileSheetExpanded = useAtlasV2Store((s) => s.mobileSheetExpanded);
  const setMobileSheetExpanded = useAtlasV2Store((s) => s.setMobileSheetExpanded);
  const setAboutOpen = useAtlasV2Store((s) => s.setAboutOpen);

  const [tableViewOpen, setTableViewOpen] = useState(() =>
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('tab') === 'table'
      : false
  );
  const [copiedLink, setCopiedLink] = useState(false);
  const didHydrateUrlRef = useRef(false);
  const skipNextSyncRef = useRef(false);

  useEffect(() => {
    const hasUrlParams = typeof window !== 'undefined' && window.location.search.length > 1;
    if (hasUrlParams || !showStartScreen || tableViewOpen) {
      void loadData();
    }
  }, [loadData, showStartScreen, tableViewOpen]);

  // Hydrate initial state from shareable URL once data is ready
  useEffect(() => {
    if (!ready || !meta || didHydrateUrlRef.current) return;
    didHydrateUrlRef.current = true;

    const parsed = parseSearchParamsToState(window.location.search, meta, codeToIndex);
    if (!parsed.hasParams) return;

    skipNextSyncRef.current = true;
    const st = useAtlasV2Store.getState();
    st.dismissStartToExplore();
    if (parsed.unit) st.setCobensUnit(parsed.unit);
    if (parsed.cobensKey) st.setActiveCobensKey(parsed.cobensKey);
    if (parsed.conditionKey) st.setActiveConditionKey(parsed.conditionKey);
    if (parsed.domain) st.setLayerDomain(parsed.domain);
    if (parsed.combineMode) st.setCombineMode(parsed.combineMode);
    if (parsed.combineA) st.setCombineLayerA(parsed.combineA);
    if (parsed.combineB) st.setCombineLayerB(parsed.combineB);
    if (parsed.priorityIssue) st.setPriorityIssue(parsed.priorityIssue);
    if (parsed.compareA) st.setCompareTarget('A', parsed.compareA);
    if (parsed.compareB) st.setCompareTarget('B', parsed.compareB);

    if (parsed.tab && parsed.tab !== 'table') {
      st.setWorkspaceTab(parsed.tab);
    }
    if (parsed.areaIdx !== undefined) {
      st.selectArea(parsed.areaIdx, true);
    }
  }, [ready, meta, codeToIndex]);

  // Keep browser URL synced with active view, layer, area, and compare pair
  useEffect(() => {
    if (!ready || !meta || !didHydrateUrlRef.current) return;
    if (skipNextSyncRef.current) {
      skipNextSyncRef.current = false;
      return;
    }
    const params = buildSearchParamsFromState(
      {
        showStartScreen,
        storyActive,
        tableViewOpen,
        workspaceTab,
        layerDomain,
        activeCobensKey,
        cobensUnit,
        activeConditionKey,
        combineMode,
        combineLayerA,
        combineLayerB,
        priorityIssue,
        selectedAreaIdx,
        compareTargetA,
        compareTargetB,
      },
      meta
    );
    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
      window.history.replaceState(null, '', nextUrl);
    }
  }, [
    ready,
    meta,
    showStartScreen,
    storyActive,
    tableViewOpen,
    workspaceTab,
    layerDomain,
    activeCobensKey,
    cobensUnit,
    activeConditionKey,
    combineMode,
    combineLayerA,
    combineLayerB,
    priorityIssue,
    selectedAreaIdx,
    compareTargetA,
    compareTargetB,
  ]);

  useEffect(() => {
    if (!dioramaFlightActive) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        completeDioramaFlight();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dioramaFlightActive, completeDioramaFlight]);

  const selectedLabel =
    selectedAreaIdx !== null && names && meta
      ? names[selectedAreaIdx] ?? meta.codes[selectedAreaIdx]
      : null;

  return (
    <>
      <div className="flex h-dvh w-screen flex-col overflow-hidden bg-ground text-ink print:hidden">
      {/* Top Editorial Header */}
      <header className="z-30 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line bg-panel px-4 py-2.5 md:flex-nowrap md:px-5">
        <div className="flex items-baseline gap-2.5">
          <button
            type="button"
            onClick={openStartScreen}
            className="text-left focus:outline-none focus:underline"
          >
            <h1 className="font-display text-xl font-normal tracking-tight text-ink md:text-[22px]">
              The Breathing Isles
            </h1>
          </button>
          <span className="hidden text-xs text-muted lg:inline">
            UK &amp; England Climate Action Decision Atlas
          </span>
        </div>

        <div className="order-3 w-full md:order-2 md:max-w-md md:flex-1">
          <SearchBox key={searchResetNonce} />
        </div>

        <div className="order-2 flex items-center gap-1.5 md:order-3 md:gap-2">
          {!showStartScreen && (
            <button
              type="button"
              onClick={() => {
                setTableViewOpen(false);
                openStartScreen();
              }}
              className="rounded border border-line bg-panel px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-ground"
            >
              Questions
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (showStartScreen) {
                useAtlasV2Store.getState().dismissStartToExplore();
              }
              setTableViewOpen((v) => !v);
            }}
            aria-pressed={tableViewOpen}
            className={`rounded border px-2.5 py-1.5 text-xs font-medium ${
              tableViewOpen
                ? 'border-action bg-action text-white'
                : 'border-line bg-panel text-ink hover:bg-ground'
            }`}
          >
            Table
          </button>
          {!showStartScreen && (
            <button
              type="button"
              onClick={() => {
                const url = window.location.href;
                if (navigator.clipboard?.writeText) {
                  void navigator.clipboard.writeText(url).then(() => {
                    setCopiedLink(true);
                    window.setTimeout(() => setCopiedLink(false), 2000);
                  });
                }
              }}
              className="hidden rounded border border-line bg-panel px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-ground sm:inline-flex"
            >
              {copiedLink ? 'Link copied' : 'Share link'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (!ready) void loadData();
              setAboutOpen(true);
            }}
            className="rounded border border-line bg-panel px-3 py-1.5 text-xs font-medium text-ink hover:bg-ground"
          >
            Sources &amp; methods
          </button>
        </div>
      </header>

      {error && (
        <div className="border-b border-pressure/30 bg-pressure-soft px-4 py-2 text-xs text-pressure">
          {error}
        </div>
      )}

      {/* Main Split Workspace */}
      <main className="relative flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Map Region */}
        <section
          className={`relative min-h-0 w-full transition-all duration-200 md:h-full md:flex-1 ${
            showStartScreen && selectedAreaIdx === null
              ? 'h-[40%]'
              : mobileSheetExpanded
                ? 'h-[30%]'
                : 'h-[48%]'
          }`}
          aria-label={
            showStartScreen && selectedAreaIdx === null
              ? '3D terrain diorama of Great Britain, Northern Ireland and Ireland'
              : 'Interactive choropleth map'
          }
        >
          {showStartScreen && selectedAreaIdx === null ? (
            <StartDioramaHost
              flightActive={dioramaFlightActive}
              onFlightComplete={completeDioramaFlight}
            />
          ) : tableViewOpen ? (
            <DataTablePanel onClose={() => setTableViewOpen(false)} />
          ) : (
            <>
              <V2Map />
              {!ready && !error && (
                <div className="absolute inset-0 flex items-center justify-center bg-water/80 text-sm text-ink">
                  Loading boundaries and England condition data…
                </div>
              )}
            </>
          )}
        </section>

        {/* Right Side Panel (Desktop) / Bottom Sheet (Mobile) */}
        <aside
          className={`flex min-h-0 w-full flex-col border-t border-line bg-panel md:h-full md:shrink-0 md:border-l md:border-t-0 ${
            workspaceTab === 'compare' && selectedAreaIdx === null && !showStartScreen && !storyActive
              ? 'md:w-[500px] lg:w-[545px]'
              : 'md:w-[420px] lg:w-[445px]'
          } ${
            showStartScreen && selectedAreaIdx === null
              ? 'h-[60%]'
              : mobileSheetExpanded
                ? 'h-[70%]'
                : 'h-[52%]'
          }`}
          aria-label={
            selectedAreaIdx !== null
              ? 'Selected neighbourhood details'
              : showStartScreen
                ? 'Starting questions'
                : storyActive
                  ? `Guided tour chapter ${storyStep + 1}`
                  : `${workspaceTab} workspace`
          }
        >
          {/* Mobile sheet expand/collapse bar */}
          {!(showStartScreen && selectedAreaIdx === null) && (
            <div className="flex shrink-0 items-center justify-between border-b border-line bg-panel px-4 py-1.5 md:hidden">
              <span className="truncate text-xs font-semibold text-ink">
                {selectedLabel
                  ? `Area card · ${selectedLabel}`
                  : storyActive
                    ? `2-minute tour · Chapter ${storyStep + 1} of 5`
                    : workspaceTab === 'explore'
                      ? 'Explore layers'
                      : workspaceTab === 'combine'
                        ? 'Combine two layers'
                        : workspaceTab === 'priority'
                          ? 'Priority finder'
                          : 'Compare places'}
              </span>
              <button
                type="button"
                onClick={() => setMobileSheetExpanded(!mobileSheetExpanded)}
                className="rounded border border-line px-2 py-0.5 text-[11px] font-medium text-action"
              >
                {mobileSheetExpanded ? 'Show more map' : 'Expand panel'}
              </button>
            </div>
          )}

          {/* Four Workspace Tabs (Explore | Combine | Priority | Compare), visible outside Start Screen & Tour */}
          {selectedAreaIdx === null && !showStartScreen && !storyActive && (
            <nav
              role="tablist"
              aria-label="Atlas workspace mode"
              className="grid shrink-0 grid-cols-4 border-b border-line bg-panel px-2"
            >
              {WORKSPACE_TABS.map((tab) => {
                const active = workspaceTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setWorkspaceTab(tab.id)}
                    className={`border-b-2 px-2 py-2.5 text-center text-xs font-medium ${
                      active
                        ? 'border-action text-action font-semibold'
                        : 'border-transparent text-muted hover:text-ink'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </nav>
          )}

          <div className="quiet-scroll min-h-0 flex-1 overflow-y-auto">
            {selectedAreaIdx !== null ? (
              <AreaCard />
            ) : dioramaFlightActive ? (
              <div className="flex h-full flex-col justify-between space-y-4 p-5 sm:p-6">
                <div className="space-y-3">
                  <span className="text-xs font-semibold text-action">Tour opening</span>
                  <h2 className="font-display text-2xl font-normal leading-snug text-ink sm:text-[26px]">
                    From physical terrain to local decisions
                  </h2>
                  <p className="text-sm leading-relaxed text-ink">
                    Flying north from southern England over the Pennines, Northern Ireland and the
                    Scottish Highlands before opening the 46,426 small-area map.
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-line pt-4">
                  <button
                    type="button"
                    onClick={skipStoryTour}
                    className="rounded border border-line bg-panel px-3 py-2 text-xs font-medium text-muted hover:border-ink/40 hover:text-ink"
                  >
                    Skip tour
                  </button>
                  <button
                    type="button"
                    onClick={completeDioramaFlight}
                    className="rounded border border-action bg-action px-4 py-2 text-xs font-semibold text-white hover:bg-action/90"
                  >
                    Skip flight
                  </button>
                </div>
              </div>
            ) : showStartScreen ? (
              <StartScreen />
            ) : storyActive ? (
              <StoryPanel />
            ) : workspaceTab === 'explore' ? (
              <ExplorePanel />
            ) : workspaceTab === 'combine' ? (
              <CombinePanel />
            ) : workspaceTab === 'priority' ? (
              <PriorityPanel />
            ) : (
              <ComparePanel />
            )}
          </div>
        </aside>
      </main>

      <AboutModal />
      </div>

      <PrintableAreaBrief />
    </>
  );
}
