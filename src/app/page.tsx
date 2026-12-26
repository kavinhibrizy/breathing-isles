'use client';

import React from 'react';
import { useEffect } from 'react';
import { useAtlasV2Store } from '../lib/atlasV2Store';
import type { WorkspaceTab } from '../lib/v2Analysis';
import V2Map from '../components/V2Map';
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
  const storyActive = useAtlasV2Store((s) => s.storyActive);
  const storyStep = useAtlasV2Store((s) => s.storyStep);
  const setWorkspaceTab = useAtlasV2Store((s) => s.setWorkspaceTab);
  const openStartScreen = useAtlasV2Store((s) => s.openStartScreen);
  const selectedAreaIdx = useAtlasV2Store((s) => s.selectedAreaIdx);
  const searchResetNonce = useAtlasV2Store((s) => s.searchResetNonce);
  const names = useAtlasV2Store((s) => s.names);
  const meta = useAtlasV2Store((s) => s.meta);
  const mobileSheetExpanded = useAtlasV2Store((s) => s.mobileSheetExpanded);
  const setMobileSheetExpanded = useAtlasV2Store((s) => s.setMobileSheetExpanded);
  const setAboutOpen = useAtlasV2Store((s) => s.setAboutOpen);

  useEffect(() => {
    void loadData();
  }, [loadData]);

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

        <div className="order-2 flex items-center gap-2 md:order-3">
          {!showStartScreen && (
            <button
              type="button"
              onClick={openStartScreen}
              className="rounded border border-line bg-panel px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-ground"
            >
              Questions
            </button>
          )}
          <button
            type="button"
            onClick={() => setAboutOpen(true)}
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
            <StartDioramaHost />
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
