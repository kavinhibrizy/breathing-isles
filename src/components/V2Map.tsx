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
} from '../lib/atlasV2Store';
import {
  formatCobensValue,
  formatConditionThreshold,
  formatConditionValue,
  formatQuantileCut,
} from '../lib/formatters';

interface HoverTip {
  left: number;
  top: number;
  idx: number;
}

function getBoundsPadding(container: HTMLElement | null) {
  const isMobile = (container?.clientWidth ?? 1000) < 640;
  return isMobile
    ? { top: 54, bottom: 56, left: 12, right: 12 }
    : { top: 58, bottom: 96, left: 24, right: 24 };
}

export default function V2Map() {
  const ready = useAtlasV2Store((s) => s.ready);
  const meta = useAtlasV2Store((s) => s.meta);
  const condMeta = useAtlasV2Store((s) => s.condMeta);
  const names = useAtlasV2Store((s) => s.names);
  const decodedAreas = useAtlasV2Store((s) => s.decodedAreas);
  const decodedCond = useAtlasV2Store((s) => s.decodedCond);
  const coastlineTopo = useAtlasV2Store((s) => s.coastlineTopo);

  const layerDomain = useAtlasV2Store((s) => s.layerDomain);
  const activeCobensKey = useAtlasV2Store((s) => s.activeCobensKey);
  const cobensUnit = useAtlasV2Store((s) => s.cobensUnit);
  const quantileCache = useAtlasV2Store((s) => s.quantileCache);
  const activeConditionKey = useAtlasV2Store((s) => s.activeConditionKey);
  const incomeFilter = useAtlasV2Store((s) => s.incomeFilter);
  const selectedAreaIdx = useAtlasV2Store((s) => s.selectedAreaIdx);
  const focusedLaIdx = useAtlasV2Store((s) => s.focusedLaIdx);
  const flyRequest = useAtlasV2Store((s) => s.flyRequest);

  const selectArea = useAtlasV2Store((s) => s.selectArea);
  const flyTo = useAtlasV2Store((s) => s.flyTo);
  const resetView = useAtlasV2Store((s) => s.resetView);
  const getActiveAreaColorAndOpacity = useAtlasV2Store((s) => s.getActiveAreaColorAndOpacity);
  const getAreaCobensDisplayValue = useAtlasV2Store((s) => s.getAreaCobensDisplayValue);

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const prevHoverRef = useRef<number | null>(null);
  const prevSelectedRef = useRef<number | null>(null);

  const [mapReady, setMapReady] = useState(false);
  const [hoverTip, setHoverTip] = useState<HoverTip | null>(null);

  const coastlineGeoJson = useMemo<GeoJSON.FeatureCollection>(() => {
    if (!coastlineTopo) return { type: 'FeatureCollection', features: [] };
    const topo = coastlineTopo as TopoJSON.Topology;
    const obj = topo.objects.countries as TopoJSON.GeometryCollection;
    return feature(topo, obj) as unknown as GeoJSON.FeatureCollection;
  }, [coastlineTopo]);

  // Initialise MapLibre GL + PMTiles once data & coastline GeoJSON are ready
  useEffect(() => {
    if (!ready || !containerRef.current || mapRef.current) return;

    const protocol = new Protocol();
    maplibregl.addProtocol('pmtiles', protocol.tile);
    maplibregl.setWorkerUrl(`${window.location.origin}/maplibre-gl-worker.js`);

    const pmtilesUrl = `pmtiles://${window.location.origin}/data/areas.pmtiles`;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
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
      fitBoundsOptions: { padding: getBoundsPadding(containerRef.current) },
      maxBounds: [
        [-26.0, 42.0],
        [16.0, 68.0],
      ],
      minZoom: 2.6,
      maxZoom: 15.5,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: { compact: true },
    });

    map.touchZoomRotate.disableRotation();

    map.on('load', () => {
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
      const hits = map.queryRenderedFeatures(e.point, { layers: ['areas-fill'] });
      if (!hits.length) {
        useAtlasV2Store.getState().selectArea(null);
        return;
      }
      const rawId = hits[0].properties?.i ?? hits[0].id;
      const idx = typeof rawId === 'number' ? rawId : Number(rawId);
      if (!Number.isInteger(idx)) return;

      useAtlasV2Store.getState().selectArea(idx, false);
      if (map.getZoom() < 8.4) {
        const lonLatArr = useAtlasV2Store.getState().areaLonLat;
        if (lonLatArr) {
          map.easeTo({
            center: [lonLatArr[idx * 2], lonLatArr[idx * 2 + 1]],
            zoom: 9.8,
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
  }, [ready, coastlineGeoJson]);

  // Apply dynamic polygon colours + opacity across all 46,428 areas whenever layer/filter switches
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !meta) return;

    for (let i = 0; i < meta.count; i++) {
      const { color, opacity } = getActiveAreaColorAndOpacity(i);
      map.setFeatureState({ source: 'areas', sourceLayer: 'areas', id: i }, { c: color, o: opacity });
    }
  }, [
    mapReady,
    meta,
    layerDomain,
    activeCobensKey,
    cobensUnit,
    activeConditionKey,
    incomeFilter,
    getActiveAreaColorAndOpacity,
  ]);

  // Highlight active selected area polygon border cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;

    const prev = prevSelectedRef.current;
    if (prev !== null && prev !== selectedAreaIdx) {
      map.setFeatureState(
        { source: 'areas', sourceLayer: 'areas', id: prev },
        { selected: false }
      );
    }
    if (selectedAreaIdx !== null) {
      map.setFeatureState(
        { source: 'areas', sourceLayer: 'areas', id: selectedAreaIdx },
        { selected: true }
      );
    }
    prevSelectedRef.current = selectedAreaIdx;
  }, [mapReady, selectedAreaIdx]);

  // Handle imperative flyTo / fitBounds requests cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !flyRequest) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (flyRequest.bounds) {
      map.fitBounds(flyRequest.bounds, {
        padding: getBoundsPadding(containerRef.current),
        duration: reducedMotion ? 0 : 750,
      });
    } else if (flyRequest.center) {
      map.easeTo({
        center: flyRequest.center,
        zoom: flyRequest.zoom ?? 11.2,
        duration: reducedMotion ? 0 : 750,
      });
    }
  }, [mapReady, flyRequest]);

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

  // Build hover readout string safely
  let hoverReadout = '';
  let hoverPlace = '';
  let hoverCouncil = '';
  if (hoverTip && meta && names && decodedAreas) {
    const idx = hoverTip.idx;
    hoverPlace = names[idx] ?? meta.codes[idx];
    hoverCouncil = meta.localAuthorities[decodedAreas.laIdx[idx]]?.name ?? '';
    if (layerDomain === 'condition') {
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
    <div className="relative h-full w-full select-none bg-water">
      <div ref={containerRef} className="h-full w-full" aria-label="Interactive UK climate map" />

      {/* Top-left Quick City Focus Strip */}
      <div className="pointer-events-auto absolute left-3 top-3 z-10 flex max-w-[calc(100%-24px)] flex-wrap items-center gap-1 rounded border border-line bg-panel/95 px-2 py-1.5 text-xs shadow-sm">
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
      <div className="pointer-events-auto absolute bottom-3 right-3 z-10 flex flex-col overflow-hidden rounded border border-line bg-panel shadow-sm">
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

      {/* Bottom-left Plain-Language Legend Card */}
      {meta && condMeta && (
        <div className="pointer-events-auto absolute bottom-3 left-3 z-10 min-w-[235px] max-w-[calc(100%-64px)] rounded border border-line bg-panel/95 p-2.5 text-xs shadow-sm sm:min-w-[275px] sm:max-w-[310px] sm:p-3">
          {layerDomain === 'cobens' && activeCobensMeta ? (
            <>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold text-ink">{activeCobensMeta.label}</span>
                <span className="text-[11px] text-muted">
                  2025–2050 · {cobensUnit === 'per_person' ? 'per person' : 'per area'}
                </span>
              </div>

              {activeCobensMeta.isNearZero || !activeQuantileSpec ? (
                <p className="mt-1.5 text-[11px] text-muted">
                  Near £0 everywhere across the UK (scale held unstretched).
                </p>
              ) : (
                (() => {
                  const palette =
                    activeQuantileSpec.mode === 'gains' ? GAIN_CLASS_COLORS : COST_CLASS_COLORS;
                  const signMul = activeQuantileSpec.mode === 'gains' ? 1 : -1;
                  const [b0, b1, b2, b3, b4, b5] = activeQuantileSpec.breaks;
                  const f = (n: number) => formatQuantileCut(signMul * n, cobensUnit);
                  const bandLabels = [
                    { name: 'Highest fifth', range: `${f(b4)} to ${f(b5)}`, color: palette[4] },
                    { name: 'Fourth fifth', range: `${f(b3)} – ${f(b4)}`, color: palette[3] },
                    { name: 'Middle fifth', range: `${f(b2)} – ${f(b3)}`, color: palette[2] },
                    { name: 'Second fifth', range: `${f(b1)} – ${f(b2)}`, color: palette[1] },
                    { name: 'Lowest fifth', range: `${f(b0)} – ${f(b1)}`, color: palette[0] },
                  ];

                  return (
                    <>
                      {/* Desktop: 5 explicit quantile rows in plain words */}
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

                      {/* Mobile compact 5-class bar */}
                      <div className="mt-2 sm:hidden">
                        <div className="grid h-2.5 w-full grid-cols-5 gap-0.5">
                          {palette.map((hex, k) => (
                            <div
                              key={k}
                              className="rounded-xs border border-line/70"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                        <div className="mt-1 flex justify-between gap-2 text-[10px] tabular-nums text-muted">
                          <span>Lowest fifth ({f(b0)})</span>
                          <span>Highest fifth ({f(b4)}+)</span>
                        </div>
                      </div>

                      {(activeQuantileSpec.oppositeCount > 0 || activeQuantileSpec.zeroCount > 0) && (
                        <div className="mt-1.5 space-y-0.5 border-t border-line pt-1.5 text-[11px] text-muted">
                          {activeQuantileSpec.oppositeCount > 0 && (
                            <div className="flex items-center gap-2">
                              <span
                                className="h-2.5 w-3.5 shrink-0 rounded-xs border border-line"
                                style={{
                                  backgroundColor:
                                    activeQuantileSpec.mode === 'gains'
                                      ? COST_CLASS_COLORS[4]
                                      : GAIN_CLASS_COLORS[4],
                                }}
                              />
                              <span>
                                {activeQuantileSpec.mode === 'gains'
                                  ? `${activeQuantileSpec.oppositeCount.toLocaleString('en-GB')} areas with net cost (< £0)`
                                  : `${activeQuantileSpec.oppositeCount.toLocaleString('en-GB')} areas with net gain (> £0)`}
                              </span>
                            </div>
                          )}
                          {activeQuantileSpec.zeroCount > 100 && (
                            <div className="flex items-center gap-2">
                              <span
                                className="h-2.5 w-3.5 shrink-0 rounded-xs border border-line"
                                style={{ backgroundColor: '#ECEFEE' }}
                              />
                              <span>
                                £0 change ({activeQuantileSpec.zeroCount.toLocaleString('en-GB')} areas)
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  );
                })()
              )}

              <p className="mt-1.5 hidden text-[11px] text-muted sm:block">
                {activeQuantileSpec?.mode === 'costs'
                  ? 'Five equal fifths of areas with costs.'
                  : 'Five equal fifths of areas with gains.'}
              </p>
            </>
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
                  55 dB cut-off · combined transport noise only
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
    </div>
  );
}
