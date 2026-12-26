'use client';

import React, { useEffect } from 'react';
import { useAtlasV2Store } from '../lib/atlasV2Store';

export default function AboutModal() {
  const open = useAtlasV2Store((s) => s.aboutOpen);
  const setOpen = useAtlasV2Store((s) => s.setAboutOpen);
  const condMeta = useAtlasV2Store((s) => s.condMeta);
  const meta = useAtlasV2Store((s) => s.meta);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div className="quiet-scroll max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded border border-line bg-panel p-6 text-sm text-ink shadow-md">
        <div className="flex items-start justify-between gap-4 border-b border-line pb-3">
          <div>
            <h2 id="about-modal-title" className="font-display text-2xl font-normal text-ink">
              Methodology &amp; Official Sources
            </h2>
            <p className="text-xs text-muted">
              The Breathing Isles v2 — Honest baselines paired cleanly with modelled 2025–2050 estimates
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded border border-line px-2.5 py-1 text-xs font-medium text-ink hover:bg-ground"
          >
            Close
          </button>
        </div>

        <div className="mt-4 space-y-4 text-sm leading-relaxed text-ink">
          <section>
            <h3 className="font-semibold text-ink">1. Modelled Climate Action Impacts (All UK)</h3>
            <p className="mt-1 text-muted">
              Source: Sudmant &amp; Higgins-Lavery (2025),{' '}
              <span className="italic">The Co-Benefits of Reaching Net-Zero</span> (
              <a
                href="https://doi.org/10.7488/ds/7978"
                target="_blank"
                rel="noreferrer"
                className="text-action underline underline-offset-2"
              >
                doi:10.7488/ds/7978
              </a>
              , CC BY 4.0). Processed and joined to 2021 population figures by Kavin Hibrizy.
            </p>
            <p className="mt-1 text-xs text-muted">{meta?.unitNote}</p>
            <p className="mt-1 text-xs text-muted">
              Two Northern Ireland zones (N20001080 and N20001366) lack CO-BENS rows and are always
              shown as <span className="font-medium text-ink">No data</span>, never zero.
            </p>
          </section>

          <section>
            <h3 className="font-semibold text-ink">2. Current Conditions (England First)</h3>
            <ul className="mt-1.5 list-disc space-y-2 pl-5 text-xs text-muted">
              {condMeta?.columns.map((col) => (
                <li key={col.key}>
                  <span className="font-medium text-ink">{col.label}</span> ({col.sourceYear}):{' '}
                  {col.sourceName} ({col.licence}). {col.caveat.replace(/cut-off/gi, 'threshold')}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted">
              <span className="font-medium text-ink">Heat hazard:</span> omitted cleanly because no
              unauthenticated, current, England-wide small-area heat hazard dataset is available, and
              CO-BENS Excess heat averages under £0.01 per person.
            </p>
            <p className="mt-1 text-xs text-muted">
              <span className="font-medium text-ink">Wales, Scotland and Northern Ireland:</span>{' '}
              retains all modelled 2025–2050 values and displays{' '}
              <span className="italic">Condition data not yet added</span> for condition metrics.
            </p>
          </section>

          <section>
            <h3 className="font-semibold text-ink">3. Small-Area Boundaries &amp; Start-Screen Elevation</h3>
            <p className="mt-1 text-xs text-muted">
              Vector tiles (<span className="font-medium text-ink">areas.pmtiles</span>) combine all{' '}
              {(meta?.count ?? 0).toLocaleString('en-GB')} polygons with zero null geometries: ONS Lower
              layer Super Output Areas (Dec 2021) for England &amp; Wales (OGL v3.0), Scottish Government
              2011 Data Zones, and NISRA Census 2021 Data Zones (OGL v3.0).
            </p>
            <p className="mt-1.5 text-xs text-muted">
              Start-screen terrain heightmap uses{' '}
              <span className="font-medium text-ink">Copernicus DEM GLO-30</span> overviews via AWS Open
              Data (© DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018 provided under
              COPERNICUS by the European Union and ESA). Ireland is shown in muted grey. Ocean normal
              texture from Three.js examples (MIT).
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
