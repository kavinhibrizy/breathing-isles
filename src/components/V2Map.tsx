'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Protocol } from 'pmtiles';
import { feature } from 'topojson-client';
import type * as TopoJSON from 'topojson-specification';
import type * as GeoJSON from 'geojson';
import {
  CONDITION_THIRD_COLORS,
  COST_CLASS_COLORS,
  FOCUS_CITIES,
  GAIN_CLASS_COLORS,
  UK_DEFAULT_BOUNDS,
  useAtlasV2Store,
  type CobensUnit,
  type QuantileSpec,
} from '../lib/atlasV2Store';
import {
  formatCobensValue,
  formatConditionThreshold,
  formatConditionValue,
  formatLayerRefInfo,
  formatQuantileCut,
} from '../lib/formatters';
import { ENGLAND_AREA_COUNT } from '../lib/conditionsCodec';
import { BIVARIATE_COLORS, computeLiveResultSentence, describeBivariateCell } from '../lib/v2Analysis';
import DataTablePanel from './DataTablePanel';

function QuantileLegendBlock({
  title,
  subtitle,
  unit,
  spec,
}: {
  title: string;
  subtitle: string;
  unit: CobensUnit;
  spec: QuantileSpec | null;
}) {
  if (!spec || spec.mode === 'near_zero') {
    return (
      <>
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-semibold text-ink">{title}</span>
          <span className="text-[11px] text-muted">{subtitle}</span>
        </div>
        <p className="mt-1.5 text-[11px] text-muted">
          Near £0 everywhere across the UK (scale held unstretched).
        </p>
      </>
    );
  }

  const palette = spec.mode === 'gains' ? GAIN_CLASS_COLORS : COST_CLASS_COLORS;
  const signMul = spec.mode === 'gains' ? 1 : -1;
  const [b0, b1, b2, b3, b4, b5] = spec.breaks;
  const f = (n: number) => formatQuantileCut(signMul * n, unit);
  const bandLabels = [
    { name: 'Highest fifth', range: `${f(b4)} to ${f(b5)}`, color: palette[4] },
    { name: 'Fourth fifth', range: `${f(b3)} – ${f(b4)}`, color: palette[3] },
    { name: 'Middle fifth', range: `${f(b2)} – ${f(b3)}`, color: palette[2] },
    { name: 'Second fifth', range: `${f(b1)} – ${f(b2)}`, color: palette[1] },
    { name: 'Lowest fifth', range: `${f(b0)} – ${f(b1)}`, color: palette[0] },
  ];

  return (
    <>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-semibold text-ink">{title}</span>
        <span className="text-[11px] text-muted">{subtitle}</span>
      </div>

      <div className="mt-2 hidden space-y-1 text-[11px] tabular-nums sm:block">
        {bandLabels.map((band) => (
          <div key={band.name} className="flex items-center gap-2">
            <span
              className="h-3 w-3.5 shrink-0 rounded-xs border border-line"
              style={{ backgroundColor: band.color }}
            />
            <span className="font-medium text-ink">{band.name}</span>
            <span className="ml-auto text-muted">{band.range}</span>
          </div>
        ))}
      </div>

      <div className="mt-2 sm:hidden">
        <div className="grid h-2.5 w-full grid-cols-5 gap-0.5">
          {palette.map((hex, k) => (
            <div key={k} className="rounded-xs border border-line/70" style={{ backgroundColor: hex }} />
          ))}
        </div>
        <div className="mt-1 flex justify-between gap-2 text-[10px] tabular-nums text-muted">
          <span>Lowest fifth ({f(b0)})</span>
          <span>Highest fifth ({f(b4)}+)</span>
        </div>
      </div>

      {(spec.oppositeCount > 0 || spec.zeroCount > 100) && (
        <div className="mt-1.5 space-y-0.5 border-t border-line pt-1.5 text-[11px] text-muted">
          {spec.oppositeCount > 0 && (
            <div className="flex items-center gap-2">
              <span
                className="h-2.5 w-3.5 shrink-0 rounded-xs border border-line"
                style={{
                  backgroundColor: spec.mode === 'gains' ? COST_CLASS_COLORS[4] : GAIN_CLASS_COLORS[4],
                }}
              />
              <span>
                {spec.mode === 'gains'
                  ? `${spec.oppositeCount.toLocaleString('en-GB')} areas with net cost (< £0)`
                  : `${spec.oppositeCount.toLocaleString('en-GB')} areas with net benefit (> £0)`}
              </span>
            </div>
          )}
          {spec.zeroCount > 100 && (
            <div className="flex items-center gap-2">
              <span
                className="h-2.5 w-3.5 shrink-0 rounded-xs border border-line"
                style={{ backgroundColor: '#ECEFEE' }}
              />
              <span>£0 change ({spec.zeroCount.toLocaleString('en-GB')} areas)</span>
            </div>
          )}
        </div>
      )}

      <p className="mt-1.5 hidden text-[11px] text-muted sm:block">
        {spec.mode === 'costs'
          ? 'Five equal fifths of areas with costs.'
          : 'Five equal fifths of areas with benefits.'}
      </p>
    </>
  );
}

interface HoverTip {
  left: number;
  top: number;
  idx: number;
}

function getBoundsPadding(container: HTMLElement | null, compactMobileStart = false) {
  const isMobile = (container?.clientWidth ?? 1000) < 640;
  if (isMobile && compactMobileStart) {
    return { top: 8, bottom: 8, left: 8, right: 8 };
  }
  return isMobile
    ? { top: 54, bottom: 56, left: 12, right: 12 }
    : { top: 58, bottom: 96, left: 24, right: 24 };
}

const selectedCacheByMap = new WeakMap<maplibregl.Map, Set<number>>();

const paintCacheByMap = new WeakMap<
  maplibregl.Map,
  { colors: string[]; opacities: Float32Array; heights: Float32Array }
>();

function applyMapPaintDiff(
  map: maplibregl.Map,
  count: number,
  getStyle: (idx: number) => { color: string; opacity: number; extrudeHeight: number }
) {
  let cache = paintCacheByMap.get(map);
  if (!cache || cache.colors.length !== count) {
    cache = {
      colors: new Array<string>(count).fill(''),
      opacities: new Float32Array(count).fill(-1),
      heights: new Float32Array(count).fill(-1),
    };
    paintCacheByMap.set(map, cache);
  }
  for (let i = 0; i < count; i++) {
    const { color, opacity, extrudeHeight } = getStyle(i);
    if (
      cache.colors[i] !== color ||
      Math.abs(cache.opacities[i] - opacity) > 1e-4 ||
      Math.abs(cache.heights[i] - extrudeHeight) > 0.5
    ) {
      cache.colors[i] = color;
      cache.opacities[i] = opacity;
      cache.heights[i] = extrudeHeight;
      map.setFeatureState(
        { source: 'areas', sourceLayer: 'areas', id: i },
        { c: color, o: opacity, h: extrudeHeight }
      );
    }
  }
}

export default function V2Map() {
  const ready = useAtlasV2Store((s) => s.ready);
  const meta = useAtlasV2Store((s) => s.meta);
  const condMeta = useAtlasV2Store((s) => s.condMeta);
  const names = useAtlasV2Store((s) => s.names);
  const decodedAreas = useAtlasV2Store((s) => s.decodedAreas);
  const decodedCond = useAtlasV2Store((s) => s.decodedCond);
  const overlapCounts = useAtlasV2Store((s) => s.overlapCounts);
  const coastlineTopo = useAtlasV2Store((s) => s.coastlineTopo);

  const workspaceTab = useAtlasV2Store((s) => s.workspaceTab);
  const showStartScreen = useAtlasV2Store((s) => s.showStartScreen);
  const storyActive = useAtlasV2Store((s) => s.storyActive);
  const storyStep = useAtlasV2Store((s) => s.storyStep);
  const searchPromptMode = useAtlasV2Store((s) => s.searchPromptMode);
  const layerDomain = useAtlasV2Store((s) => s.layerDomain);
  const activeCobensKey = useAtlasV2Store((s) => s.activeCobensKey);
  const cobensUnit = useAtlasV2Store((s) => s.cobensUnit);
  const quantileCache = useAtlasV2Store((s) => s.quantileCache);
  const activeConditionKey = useAtlasV2Store((s) => s.activeConditionKey);
  const incomeFilter = useAtlasV2Store((s) => s.incomeFilter);
  const combineResult = useAtlasV2Store((s) => s.combineResult);
  const bivariateCellFilter = useAtlasV2Store((s) => s.bivariateCellFilter);
  const bivariateCellHover = useAtlasV2Store((s) => s.bivariateCellHover);
  const priorityIssue = useAtlasV2Store((s) => s.priorityIssue);
  const priorityResult = useAtlasV2Store((s) => s.priorityResult);
  const priorityGroupFilter = useAtlasV2Store((s) => s.priorityGroupFilter);
  const compareTargetA = useAtlasV2Store((s) => s.compareTargetA);
  const compareTargetB = useAtlasV2Store((s) => s.compareTargetB);
  const selectedAreaIdx = useAtlasV2Store((s) => s.selectedAreaIdx);
  const focusedLaIdx = useAtlasV2Store((s) => s.focusedLaIdx);
  const flyRequest = useAtlasV2Store((s) => s.flyRequest);

  const selectArea = useAtlasV2Store((s) => s.selectArea);
  const setBivariateCellFilter = useAtlasV2Store((s) => s.setBivariateCellFilter);
  const setBivariateCellHover = useAtlasV2Store((s) => s.setBivariateCellHover);
  const flyTo = useAtlasV2Store((s) => s.flyTo);
  const resetView = useAtlasV2Store((s) => s.resetView);
  const getActiveAreaColorAndOpacity = useAtlasV2Store((s) => s.getActiveAreaColorAndOpacity);
  const getAreaCobensDisplayValue = useAtlasV2Store((s) => s.getAreaCobensDisplayValue);

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const prevHoverRef = useRef<number | null>(null);

  const [mapReady, setMapReady] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);
  const [webglErrorDetail, setWebglErrorDetail] = useState<string | null>(null);
  const [hoverTip, setHoverTip] = useState<HoverTip | null>(null);

  const coastlineGeoJson = useMemo<GeoJSON.FeatureCollection>(() => {
    if (!coastlineTopo) return { type: 'FeatureCollection', features: [] };
    const topo = coastlineTopo as TopoJSON.Topology;
    const obj = topo.objects.countries as TopoJSON.GeometryCollection;
    return feature(topo, obj) as unknown as GeoJSON.FeatureCollection;
  }, [coastlineTopo]);

  // Initialise MapLibre GL + PMTiles once data & coastline GeoJSON are ready
  useEffect(() => {
    if (webglFailed || !ready || !containerRef.current || mapRef.current) return;

    const protocol = new Protocol();
    maplibregl.addProtocol('pmtiles', protocol.tile);
    maplibregl.setWorkerUrl(`${window.location.origin}/maplibre-gl-worker.js`);

    const pmtilesUrl = `pmtiles://${window.location.origin}/data/areas.pmtiles`;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        light: {
          anchor: 'viewport',
          color: '#ffffff',
          intensity: 0.35,
          position: [1.5, 200, 45],
        },
        sources: {
          coastline: {
            type: 'geojson',
            data: coastlineGeoJson,
          },
          areas: {
            type: 'vector',
            url: pmtilesUrl,
            promoteId: { areas: 'i' },
            minzoom: 3,
            maxzoom: 10,
          },
        },
        layers: [
          {
            id: 'sea',
            type: 'background',
            paint: { 'background-color': '#E4EFF3' },
          },
          {
            id: 'land-base',
            type: 'fill',
            source: 'coastline',
            paint: {
              'fill-color': '#EFF4F3',
            },
          },
          {
            id: 'areas-fill',
            type: 'fill',
            source: 'areas',
            'source-layer': 'areas',
            paint: {
              'fill-color': ['coalesce', ['feature-state', 'c'], '#E2E8E7'],
              'fill-opacity': ['coalesce', ['feature-state', 'o'], 0.92],
            },
          },
          {
            id: 'areas-extrusion',
            type: 'fill-extrusion',
            source: 'areas',
            'source-layer': 'areas',
            layout: {
              visibility: 'none',
            },
            paint: {
              'fill-extrusion-color': ['coalesce', ['feature-state', 'c'], '#0B6E69'],
              'fill-extrusion-height': ['coalesce', ['feature-state', 'h'], 0],
              'fill-extrusion-base': 0,
              'fill-extrusion-opacity': 0.94,
              'fill-extrusion-vertical-gradient': true,
            },
          },
          {
            id: 'areas-boundaries',
            type: 'line',
            source: 'areas',
            'source-layer': 'areas',
            minzoom: 7.5,
            paint: {
              'line-color': '#FFFFFF',
              'line-width': ['interpolate', ['linear'], ['zoom'], 7.5, 0.25, 12, 0.85],
              'line-opacity': ['interpolate', ['linear'], ['zoom'], 7.5, 0.2, 10, 0.55],
            },
          },
          {
            id: 'coastline-stroke',
            type: 'line',
            source: 'coastline',
            paint: {
              'line-color': '#B6C9CF',
              'line-width': 0.8,
            },
          },
          {
            id: 'areas-hover',
            type: 'line',
            source: 'areas',
            'source-layer': 'areas',
            paint: {
              'line-color': '#14232B',
              'line-width': ['case', ['boolean', ['feature-state', 'hover'], false], 1.75, 0],
            },
          },
          {
            id: 'areas-selected',
            type: 'line',
            source: 'areas',
            'source-layer': 'areas',
            paint: {
              'line-color': '#14232B',
              'line-width': ['case', ['boolean', ['feature-state', 'selected'], false], 2.8, 0],
            },
          },
        ],
      },
      bounds: UK_DEFAULT_BOUNDS,
      fitBoundsOptions: {
        padding: getBoundsPadding(containerRef.current, useAtlasV2Store.getState().showStartScreen),
      },
      maxBounds: [
        [-26.0, 42.0],
        [16.0, 68.0],
      ],
      minZoom: 3.0,
      maxZoom: 15.5,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: { compact: true },
      canvasContextAttributes: {
        antialias: false,
        powerPreference: 'default',
        failIfMajorPerformanceCaveat: false,
        contextType: 'webgl2',
      },
    });
    } catch (err) {
      maplibregl.removeProtocol('pmtiles');
      const msg = err instanceof Error ? err.message : 'WebGL2 context could not be created.';
      queueMicrotask(() => {
        setWebglErrorDetail(msg);
        setWebglFailed(true);
      });
      return;
    }

    map.touchZoomRotate.disableRotation();

    map.on('load', () => {
      paintCacheByMap.delete(map);
      setMapReady(true);
    });

    map.on('mousemove', 'areas-fill', (e: maplibregl.MapLayerMouseEvent) => {
      map.getCanvas().style.cursor = 'pointer';
      const feat = e.features?.[0];
      const rawId = feat?.properties?.i ?? feat?.id;
      const idx = typeof rawId === 'number' ? rawId : Number(rawId);
      if (!Number.isInteger(idx)) return;

      const prev = prevHoverRef.current;
      if (prev !== null && prev !== idx) {
        map.setFeatureState({ source: 'areas', sourceLayer: 'areas', id: prev }, { hover: false });
      }
      if (prev !== idx) {
        map.setFeatureState({ source: 'areas', sourceLayer: 'areas', id: idx }, { hover: true });
        prevHoverRef.current = idx;
      }
      const containerWidth = map.getContainer().clientWidth || 400;
      setHoverTip({
        left: Math.max(8, Math.min(e.point.x + 14, containerWidth - 240)),
        top: Math.max(e.point.y - 52, 10),
        idx,
      });
    });

    map.on('mouseleave', 'areas-fill', () => {
      map.getCanvas().style.cursor = '';
      if (prevHoverRef.current !== null) {
        map.setFeatureState(
          { source: 'areas', sourceLayer: 'areas', id: prevHoverRef.current },
          { hover: false }
        );
        prevHoverRef.current = null;
      }
      setHoverTip(null);
    });

    map.on('click', (e: maplibregl.MapMouseEvent) => {
      const st = useAtlasV2Store.getState();
      const queryLayers =
        st.storyActive && st.storyStep === 3 && map.getLayer('areas-extrusion')
          ? ['areas-extrusion', 'areas-fill']
          : ['areas-fill'];
      const hits = map.queryRenderedFeatures(e.point, { layers: queryLayers });
      if (!hits.length) {
        if (st.workspaceTab !== 'compare') {
          st.selectArea(null);
        }
        return;
      }
      const rawId = hits[0].properties?.i ?? hits[0].id;
      const idx = typeof rawId === 'number' ? rawId : Number(rawId);
      if (!Number.isInteger(idx)) return;

      if (st.workspaceTab === 'compare' && !st.storyActive && !st.showStartScreen && st.selectedAreaIdx === null) {
        st.pickAreaForCompare(idx);
        return;
      }

      st.selectArea(idx, false);
      if (map.getZoom() < 8.4 || map.getPitch() > 1) {
        const lonLatArr = useAtlasV2Store.getState().areaLonLat;
        if (lonLatArr) {
          map.easeTo({
            center: [lonLatArr[idx * 2], lonLatArr[idx * 2 + 1]],
            zoom: Math.max(map.getZoom(), 9.8),
            pitch: 0,
            bearing: 0,
            duration: reducedMotion ? 0 : 700,
          });
        }
      }
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      setMapReady(false);
      maplibregl.removeProtocol('pmtiles');
    };
  }, [ready, coastlineGeoJson, webglFailed]);

  // Apply dynamic polygon colours + opacity + fill-extrusion state (Chapter 4 only)
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !meta) return;
    const showExtrusion = storyActive && storyStep === 3 && selectedAreaIdx === null;
    if (map.getLayer('areas-extrusion')) {
      map.setLayoutProperty('areas-extrusion', 'visibility', showExtrusion ? 'visible' : 'none');
    }
    applyMapPaintDiff(map, meta.count, getActiveAreaColorAndOpacity);
  }, [
    mapReady,
    meta,
    workspaceTab,
    storyActive,
    storyStep,
    selectedAreaIdx,
    layerDomain,
    activeCobensKey,
    cobensUnit,
    activeConditionKey,
    incomeFilter,
    combineResult,
    bivariateCellFilter,
    bivariateCellHover,
    priorityResult,
    priorityGroupFilter,
    getActiveAreaColorAndOpacity,
  ]);

  // Highlight active selected area or compared areas cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;

    const prevSet = selectedCacheByMap.get(map) ?? new Set<number>();
    const nextSet = new Set<number>();
    if (selectedAreaIdx !== null) {
      nextSet.add(selectedAreaIdx);
    } else if (workspaceTab === 'compare' && !storyActive && !showStartScreen) {
      if (compareTargetA?.kind === 'area') nextSet.add(compareTargetA.idx);
      if (compareTargetB?.kind === 'area') nextSet.add(compareTargetB.idx);
    }

    for (const id of prevSet) {
      if (!nextSet.has(id)) {
        map.setFeatureState({ source: 'areas', sourceLayer: 'areas', id }, { selected: false });
      }
    }
    for (const id of nextSet) {
      if (!prevSet.has(id)) {
        map.setFeatureState({ source: 'areas', sourceLayer: 'areas', id }, { selected: true });
      }
    }
    selectedCacheByMap.set(map, nextSet);
  }, [mapReady, selectedAreaIdx, workspaceTab, storyActive, showStartScreen, compareTargetA, compareTargetB]);

  // Re-sync MapLibre canvas sizing when Start Screen height changes on mobile
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const raf = requestAnimationFrame(() => {
      map.resize();
    });
    return () => cancelAnimationFrame(raf);
  }, [mapReady, showStartScreen]);

  // Handle imperative flyTo / fitBounds requests cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !flyRequest) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (flyRequest.bounds) {
      map.fitBounds(flyRequest.bounds, {
        padding: getBoundsPadding(containerRef.current, showStartScreen),
        pitch: flyRequest.pitch ?? 0,
        bearing: flyRequest.bearing ?? 0,
        duration: reducedMotion ? 0 : 800,
      });
    } else if (flyRequest.center) {
      map.easeTo({
        center: flyRequest.center,
        zoom: flyRequest.zoom ?? 11.2,
        pitch: flyRequest.pitch ?? 0,
        bearing: flyRequest.bearing ?? 0,
        duration: reducedMotion ? 0 : 800,
      });
    }
  }, [mapReady, flyRequest, showStartScreen]);

  // Escape resets selected area or council focus cleanly
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (selectedAreaIdx !== null) {
        selectArea(null);
      } else if (focusedLaIdx !== null) {
        resetView();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedAreaIdx, focusedLaIdx, selectArea, resetView]);

  const activeCobensMeta = meta?.columns.find((c) => c.key === activeCobensKey);
  const activeCondMeta = condMeta?.columns.find((c) => c.key === activeConditionKey);
  const activeQuantileSpec = quantileCache[`${activeCobensKey}:${cobensUnit}`] ?? null;

  const liveResultSentence = useMemo(
    () =>
      computeLiveResultSentence({
        showStartScreen,
        storyActive,
        storyStep,
        searchPromptMode,
        selectedAreaIdx,
        workspaceTab,
        layerDomain,
        activeCobensKey,
        cobensUnit,
        activeConditionKey,
        incomeFilter,
        combineResult,
        bivariateCellHover,
        bivariateCellFilter,
        priorityResult,
        priorityGroupFilter,
        meta,
        condMeta,
        names,
        decodedAreas,
        decodedCond,
        quantileSpec: activeQuantileSpec,
      }),
    [
      showStartScreen,
      storyActive,
      storyStep,
      searchPromptMode,
      selectedAreaIdx,
      workspaceTab,
      layerDomain,
      activeCobensKey,
      cobensUnit,
      activeConditionKey,
      incomeFilter,
      combineResult,
      bivariateCellHover,
      bivariateCellFilter,
      priorityResult,
      priorityGroupFilter,
      meta,
      condMeta,
      names,
      decodedAreas,
      decodedCond,
      activeQuantileSpec,
    ]
  );

  // Build hover readout string safely across Explore, Combine & Priority Finder
  let hoverReadout = '';
  let hoverPlace = '';
  let hoverCouncil = '';
  if (hoverTip && meta && names && decodedAreas) {
    const idx = hoverTip.idx;
    hoverPlace = names[idx] ?? meta.codes[idx];
    hoverCouncil = meta.localAuthorities[decodedAreas.laIdx[idx]]?.name ?? '';

    if (storyActive && storyStep === 2) {
      if (!overlapCounts || idx >= ENGLAND_AREA_COUNT) {
        hoverReadout = 'Condition data not yet added';
      } else {
        const hits = overlapCounts[idx];
        hoverReadout =
          hits === 3
            ? 'Highest third on all 3 pressures'
            : hits === 2
              ? 'Highest third on 2 pressures'
              : '0 or 1 pressure in highest third';
      }
    } else if (workspaceTab === 'combine' && combineResult) {
      if (combineResult.mode === 'total') {
        hoverReadout = formatCobensValue(combineResult.values[idx], combineResult.unit);
      } else {
        const cell = combineResult.areaCells[idx];
        if (cell === 255) {
          hoverReadout =
            combineResult.scope === 'england' && idx >= (condMeta?.englandCount ?? ENGLAND_AREA_COUNT)
              ? 'Condition data not yet added'
              : 'No data';
        } else {
          const infoA = formatLayerRefInfo(combineResult.layerA, meta, condMeta ?? null);
          const infoB = formatLayerRefInfo(combineResult.layerB, meta, condMeta ?? null);
          const colA = cell % 3;
          const rowB = Math.floor(cell / 3);
          const tag =
            cell === 8
              ? 'Both high'
              : colA === 2 && rowB === 0
                ? `Only ${infoA.shortLabel} high`
                : colA === 0 && rowB === 2
                  ? `Only ${infoB.shortLabel} high`
                  : `${infoA.shortLabel} × ${infoB.shortLabel}`;
          hoverReadout = tag;
        }
      }
    } else if (workspaceTab === 'priority' && priorityResult) {
      const code = priorityResult.areaGroups[idx];
      if (code === 255) {
        hoverReadout = 'Condition data not yet added';
      } else {
        hoverReadout = priorityResult.groups[code].label;
      }
    } else if (layerDomain === 'condition') {
      if (idx >= (condMeta?.englandCount ?? 0)) {
        hoverReadout = 'Condition data not yet added';
      } else if (decodedCond) {
        const val =
          activeConditionKey === 'pm25'
            ? decodedCond.pm25[idx]
            : activeConditionKey === 'no2'
              ? decodedCond.no2[idx]
              : activeConditionKey === 'noise_55db'
                ? decodedCond.noise55Pct[idx]
                : decodedCond.fuelPoverty[idx];
        hoverReadout = formatConditionValue(val, activeConditionKey);
      }
    } else {
      hoverReadout = formatCobensValue(getAreaCobensDisplayValue(idx, activeCobensKey), cobensUnit);
    }
  }

  return (
    <div className="flex h-full w-full flex-col select-none bg-water">
      {/* Live Plain Result Sentence Bar Above the Map */}
      {liveResultSentence && (
        <div
          aria-live="polite"
          className="z-20 shrink-0 border-b border-line bg-panel/95 px-3 py-2 text-xs font-medium text-ink md:px-4 md:text-[13px]"
        >
          {liveResultSentence}
        </div>
      )}

      <div className="relative min-h-0 flex-1">
        {webglFailed ? (
          <DataTablePanel
            isWebglFallback
            webglErrorDetail={webglErrorDetail}
            onRetryMap={() => {
              setWebglErrorDetail(null);
              setWebglFailed(false);
            }}
          />
        ) : (
          <>
            <div ref={containerRef} className="h-full w-full" aria-label="Interactive UK climate map" />

        {/* Top-left Quick City Focus Strip (hidden on mobile Start Screen so preview map stays unobstructed) */}
        <div
          className={`pointer-events-auto absolute left-3 top-3 z-10 max-w-[calc(100%-24px)] flex-wrap items-center gap-1 rounded border border-line bg-panel/95 px-2 py-1.5 text-xs shadow-sm ${
            showStartScreen ? 'hidden sm:flex' : 'flex'
          }`}
        >
          <span className="mr-1 hidden text-[11px] font-medium text-muted sm:inline">Jump to</span>
          {FOCUS_CITIES.map((city) => (
            <button
              key={city.name}
              type="button"
              onClick={() => flyTo({ center: [city.lon, city.lat], zoom: city.zoom })}
              className="rounded px-1.5 py-0.5 text-ink hover:bg-ground hover:text-action"
            >
              {city.name}
            </button>
          ))}
          <span className="mx-0.5 h-3.5 w-px bg-line" aria-hidden="true" />
          <button
            type="button"
            onClick={resetView}
            className="rounded px-1.5 py-0.5 font-medium text-action hover:bg-action-soft"
          >
            Reset view
          </button>
        </div>

        {/* Bottom-right Zoom Buttons */}
        <div
          className={`pointer-events-auto absolute bottom-3 right-3 z-10 flex-col overflow-hidden rounded border border-line bg-panel shadow-sm ${
            showStartScreen ? 'hidden sm:flex' : 'flex'
          }`}
        >
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => mapRef.current?.zoomIn({ duration: 250 })}
            className="flex h-8 w-8 items-center justify-center border-b border-line text-base font-medium text-ink hover:bg-ground"
          >
            +
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => mapRef.current?.zoomOut({ duration: 250 })}
            className="flex h-8 w-8 items-center justify-center text-base font-medium text-ink hover:bg-ground"
          >
            -
          </button>
        </div>

        {/* Bottom-left Plain-Language Legend Card (hidden on mobile Start Screen so preview map stays unobstructed) */}
        {meta && condMeta && (
          <div
            className={`pointer-events-auto absolute bottom-3 left-3 z-10 rounded border border-line bg-panel/95 p-2.5 text-xs shadow-sm sm:p-3 ${
              showStartScreen ? 'hidden sm:block' : 'block'
            } ${
              workspaceTab === 'combine' && combineResult?.mode === 'bivariate'
                ? 'min-w-[265px] max-w-[calc(100%-56px)] sm:min-w-[330px] sm:max-w-[380px]'
                : 'min-w-[235px] max-w-[calc(100%-64px)] sm:min-w-[275px] sm:max-w-[320px]'
            }`}
          >
            {storyActive && storyStep === 2 ? (
              <>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold text-ink">Overlapping pressures</span>
                  <span className="text-[11px] text-muted">England · top third</span>
                </div>
                <div className="mt-2 space-y-1 text-[11px] tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-3 w-3.5 shrink-0 rounded-xs border border-line"
                        style={{ backgroundColor: '#8F2D14' }}
                      />
                      <span className="font-medium text-ink">High on all 3 issues</span>
                    </div>
                    <span className="text-muted">
                      {condMeta.storySummary.overlapAllThreeCount.toLocaleString('en-GB')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-3 w-3.5 shrink-0 rounded-xs border border-line"
                        style={{ backgroundColor: '#DF8E44' }}
                      />
                      <span className="font-medium text-ink">High on 2 issues</span>
                    </div>
                    <span className="text-muted">
                      {(
                        condMeta.storySummary.overlapAnyTwoTopThirdCount -
                        condMeta.storySummary.overlapAllThreeCount
                      ).toLocaleString('en-GB')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-3 w-3.5 shrink-0 rounded-xs border border-line"
                        style={{ backgroundColor: '#E3E9E6' }}
                      />
                      <span className="text-ink">0 or 1 high</span>
                    </div>
                    <span className="text-muted">
                      {(
                        condMeta.englandCount - condMeta.storySummary.overlapAnyTwoTopThirdCount
                      ).toLocaleString('en-GB')}
                    </span>
                  </div>
                </div>
                <div className="mt-1.5 flex items-center gap-1.5 border-t border-line pt-1.5 text-[11px] text-muted">
                  <span
                    className="inline-block h-2.5 w-3 shrink-0 rounded-xs border border-line"
                    style={{ backgroundColor: CONDITION_THIRD_COLORS.noData }}
                  />
                  <span>Wales, Scotland &amp; NI: Condition data not yet added</span>
                </div>
              </>
            ) : workspaceTab === 'combine' && combineResult ? (
              combineResult.mode === 'total' ? (
                <QuantileLegendBlock
                  title={`${formatLayerRefInfo(combineResult.layerA, meta, condMeta).shortLabel} + ${formatLayerRefInfo(combineResult.layerB, meta, condMeta).shortLabel}`}
                  subtitle={`Combined · ${combineResult.unit === 'per_person' ? 'per person' : 'per area'}`}
                  unit={combineResult.unit}
                  spec={combineResult.spec}
                />
              ) : (
                (() => {
                  const infoA = formatLayerRefInfo(combineResult.layerA, meta, condMeta);
                  const infoB = formatLayerRefInfo(combineResult.layerB, meta, condMeta);
                  const activeLegendCell = bivariateCellHover ?? bivariateCellFilter ?? 8;
                  const cellInfo = describeBivariateCell(
                    activeLegendCell,
                    combineResult,
                    meta,
                    condMeta
                  );
                  return (
                    <>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-semibold text-ink">
                          {infoA.shortLabel} &amp; {infoB.shortLabel}
                        </span>
                        <span className="text-[11px] text-muted">
                          {combineResult.scope === 'england' ? 'England' : 'All UK'}
                        </span>
                      </div>

                      <div className="mt-2 flex items-start gap-3">
                        {/* Interactive Larger 3x3 Grid + Explicit Word Axis Labels */}
                        <div className="shrink-0">
                          <div className="flex items-center gap-1.5">
                            <div className="flex h-[74px] flex-col justify-between text-right text-[10px] leading-none text-muted sm:h-[90px]">
                              <span className="font-medium text-ink">High</span>
                              <span>Mid</span>
                              <span>Low</span>
                            </div>

                            <div
                              className="grid h-[74px] w-[74px] grid-cols-3 gap-1 rounded border border-line bg-ground p-1 sm:h-[90px] sm:w-[90px]"
                              onMouseLeave={() => setBivariateCellHover(null)}
                              role="group"
                              aria-label="Interactive bivariate map legend squares"
                            >
                              {[2, 1, 0].map((r) =>
                                [0, 1, 2].map((c) => {
                                  const cellIdx = r * 3 + c;
                                  const isHover = bivariateCellHover === cellIdx;
                                  const isLock = bivariateCellFilter === cellIdx;
                                  return (
                                    <button
                                      key={cellIdx}
                                      type="button"
                                      onMouseEnter={() => setBivariateCellHover(cellIdx)}
                                      onFocus={() => setBivariateCellHover(cellIdx)}
                                      onBlur={() => setBivariateCellHover(null)}
                                      onClick={() =>
                                        setBivariateCellFilter(isLock ? null : cellIdx)
                                      }
                                      aria-label={describeBivariateCell(cellIdx, combineResult, meta, condMeta).title}
                                      aria-pressed={isLock}
                                      style={{ backgroundColor: BIVARIATE_COLORS[cellIdx] }}
                                      className={`h-full w-full rounded-[2px] border ${
                                        isLock
                                          ? 'border-ink ring-2 ring-ink'
                                          : isHover
                                            ? 'border-ink ring-1 ring-ink'
                                            : 'border-ink/15 hover:border-ink'
                                      }`}
                                    />
                                  );
                                })
                              )}
                            </div>
                          </div>
                          <div className="mt-1 pl-6 text-center text-[10px] text-muted">
                            <div className="flex justify-between">
                              <span>Low</span>
                              <span className="font-medium text-ink">High</span>
                            </div>
                            <div className="font-medium text-ink">{infoA.shortLabel} across</div>
                          </div>
                        </div>

                        {/* One-line explanation + Vertical Axis Label + Quick Reference */}
                        <div className="min-w-0 flex-1 space-y-1.5 text-[11px]">
                          <div className="text-[10px] text-muted">
                            Upwards: <span className="font-medium text-ink">{infoB.shortLabel}</span>
                          </div>
                          <div className="rounded border border-line bg-ground px-2 py-1.5">
                            <div className="flex items-center gap-1.5 font-semibold text-ink">
                              <span
                                className="inline-block h-2.5 w-3 shrink-0 rounded-xs border border-line"
                                style={{ backgroundColor: BIVARIATE_COLORS[activeLegendCell] }}
                              />
                              <span className="truncate">{cellInfo.title}</span>
                            </div>
                            <p className="mt-0.5 leading-snug text-muted">{cellInfo.sentence}</p>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[10px] text-muted">
                            <span>Hover square to highlight · click to lock</span>
                            {bivariateCellFilter !== null && (
                              <button
                                type="button"
                                onClick={() => setBivariateCellFilter(null)}
                                className="shrink-0 font-medium text-action underline"
                              >
                                Clear
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {combineResult.scope === 'england' && (
                        <div className="mt-2 flex items-center gap-1.5 border-t border-line pt-1.5 text-[11px] text-muted">
                          <span
                            className="inline-block h-2.5 w-3 shrink-0 rounded-xs border border-line"
                            style={{ backgroundColor: CONDITION_THIRD_COLORS.noData }}
                          />
                          <span>Wales, Scotland &amp; NI: Condition data not yet added</span>
                        </div>
                      )}
                    </>
                  );
                })()
              )
            ) : workspaceTab === 'priority' && priorityResult ? (
              <>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold text-ink">
                    Priority ·{' '}
                    {condMeta.priorityIssues.find((p) => p.id === priorityIssue)?.label}
                  </span>
                  <span className="text-[11px] text-muted">England only</span>
                </div>
                <div className="mt-2 hidden space-y-1 text-[11px] sm:block">
                  {priorityResult.groups.map((grp) => (
                    <div key={grp.id} className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-3 w-3.5 shrink-0 rounded-xs border border-line"
                          style={{ backgroundColor: grp.color }}
                        />
                        <span className="font-medium text-ink">{grp.label}</span>
                      </div>
                      <span className="tabular-nums text-muted">
                        {grp.areas.toLocaleString('en-GB')}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mt-1.5 grid grid-cols-2 gap-x-2.5 gap-y-1 text-[10px] sm:hidden">
                  {priorityResult.groups.map((grp) => (
                    <div key={grp.id} className="flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-3 shrink-0 rounded-xs border border-line"
                        style={{ backgroundColor: grp.color }}
                      />
                      <span className="truncate font-medium text-ink">
                        {grp.id === 'needs_other' ? 'Other measures' : grp.label}
                      </span>
                    </div>
                  ))}
                </div>
                {priorityIssue === 'noise' && (
                  <p className="mt-1 text-[10px] font-medium text-ink sm:mt-1.5 sm:text-[11px]">
                    55 dB level · combined transport noise only
                  </p>
                )}
                {storyActive && storyStep === 3 && (
                  <p className="mt-1 text-[10px] font-medium text-action sm:mt-1.5 sm:text-[11px]">
                    Act first areas raised above the map in 3D
                  </p>
                )}
                <div className="mt-1 flex items-center gap-1.5 border-t border-line pt-1 text-[10px] text-muted sm:mt-1.5 sm:pt-1.5 sm:text-[11px]">
                  <span
                    className="inline-block h-2.5 w-3 shrink-0 rounded-xs border border-line"
                    style={{ backgroundColor: CONDITION_THIRD_COLORS.noData }}
                  />
                  <span>Wales, Scotland &amp; NI: Condition data not yet added</span>
                </div>
              </>
            ) : layerDomain === 'cobens' && activeCobensMeta ? (
              <QuantileLegendBlock
                title={activeCobensMeta.label}
                subtitle={`2025–2050 · ${cobensUnit === 'per_person' ? 'per person' : 'per area'}`}
                unit={cobensUnit}
                spec={activeQuantileSpec}
              />
            ) : activeCondMeta ? (
              <>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold text-ink">{activeCondMeta.label}</span>
                  <span className="text-[11px] text-muted">England · {activeCondMeta.sourceYear}</span>
                </div>
                <div className="mt-2 space-y-1 text-[11px] tabular-nums">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-3 w-3.5 shrink-0 rounded-xs border border-line"
                      style={{ backgroundColor: CONDITION_THIRD_COLORS.highest }}
                    />
                    <span className="font-medium text-ink">Highest third</span>
                    <span className="ml-auto text-muted">
                      {formatConditionThreshold(activeCondMeta.topThirdCutoff, activeCondMeta.key)}+
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className="h-3 w-3.5 shrink-0 rounded-xs border border-line"
                      style={{ backgroundColor: CONDITION_THIRD_COLORS.middle }}
                    />
                    <span className="font-medium text-ink">Middle third</span>
                    <span className="ml-auto text-muted">
                      {formatConditionThreshold(activeCondMeta.p33, activeCondMeta.key)} –{' '}
                      {formatConditionThreshold(activeCondMeta.topThirdCutoff, activeCondMeta.key)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className="h-3 w-3.5 shrink-0 rounded-xs border border-line"
                      style={{ backgroundColor: CONDITION_THIRD_COLORS.lowest }}
                    />
                    <span className="font-medium text-ink">Lowest third</span>
                    <span className="ml-auto text-muted">
                      Under {formatConditionThreshold(activeCondMeta.p33, activeCondMeta.key)}
                    </span>
                  </div>
                </div>
                {activeCondMeta.key === 'noise_55db' && (
                  <p className="mt-1.5 text-[11px] font-medium text-ink">
                    55 dB level · combined transport noise only
                  </p>
                )}
                <div className="mt-1.5 flex items-center gap-1.5 border-t border-line pt-1.5 text-[11px] text-muted">
                  <span
                    className="inline-block h-2.5 w-3 shrink-0 rounded-xs border border-line"
                    style={{ backgroundColor: CONDITION_THIRD_COLORS.noData }}
                  />
                  <span>Wales, Scotland &amp; NI: Condition data not yet added</span>
                </div>
              </>
            ) : null}
          </div>
        )}

        {/* Floating Hover Tooltip */}
        {hoverTip && hoverPlace && (
          <div
            className="pointer-events-none absolute z-30 max-w-[230px] rounded border border-line bg-panel px-2.5 py-1.5 text-xs shadow-sm"
            style={{
              left: hoverTip.left,
              top: hoverTip.top,
            }}
          >
            <div className="font-semibold text-ink">{hoverPlace}</div>
            <div className="text-[11px] text-muted">{hoverCouncil}</div>
            <div className="mt-0.5 tabular-nums font-medium text-ink">{hoverReadout}</div>
          </div>
        )}
          </>
        )}
      </div>
    </div>
  );
}
