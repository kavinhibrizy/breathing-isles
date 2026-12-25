'use client';

import { useMemo, useState } from 'react';
import { formatAreaValue, useAtlasStore } from '@/lib/atlasStore';

interface SearchResultItem {
  kind: 'area' | 'la';
  id: number;
  title: string;
  subtitle: string;
  valueStr?: string;
}

export default function SearchBar({
  autoFocus = false,
  onSelectDone,
  className = 'relative w-44 sm:w-52',
}: {
  autoFocus?: boolean;
  onSelectDone?: () => void;
  className?: string;
}) {
  const meta = useAtlasStore((s) => s.meta);
  const decoded = useAtlasStore((s) => s.decoded);
  const names = useAtlasStore((s) => s.names);
  const viewMode = useAtlasStore((s) => s.viewMode);
  const activeColumnValues = useAtlasStore((s) => s.activeColumnValues);
  const flyToArea = useAtlasStore((s) => s.flyToArea);
  const flyToLocalAuthority = useAtlasStore((s) => s.flyToLocalAuthority);

  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);

  const results = useMemo<SearchResultItem[]>(() => {
    const q = query.trim().toLowerCase();
    if (!meta || !decoded || q.length < 2) return [];

    const out: SearchResultItem[] = [];

    // 1. Match Local Authorities first (up to 3)
    for (let i = 0; i < meta.localAuthorities.length; i++) {
      const la = meta.localAuthorities[i];
      if (la.name.toLowerCase().includes(q) || la.code.toLowerCase().includes(q)) {
        out.push({
          kind: 'la',
          id: i,
          title: la.name,
          subtitle: `Local authority · ${la.totalAreas.toLocaleString('en-GB')} small areas`,
        });
        if (out.length >= 3) break;
      }
    }

    // 2. Match individual small area codes & names (fill up to 8 total)
    for (let i = 0; i < decoded.count && out.length < 8; i++) {
      const code = meta.codes[i];
      const name = names?.[i] ?? '';
      if (code.toLowerCase().includes(q) || name.toLowerCase().includes(q)) {
        const laIdx = decoded.laIdx[i];
        const laName = laIdx < meta.localAuthorities.length ? meta.localAuthorities[laIdx].name : 'Not available';
        const val = activeColumnValues ? activeColumnValues[i] : null;
        const hasData = decoded.hasData[i] === 1;
        out.push({
          kind: 'area',
          id: i,
          title: name || code,
          subtitle: `${code} · ${laName}`,
          valueStr: formatAreaValue(val, viewMode, hasData),
        });
      }
    }

    return out;
  }, [query, meta, decoded, names, activeColumnValues, viewMode]);

  const chooseItem = (item: SearchResultItem) => {
    if (item.kind === 'la') {
      flyToLocalAuthority(item.id);
    } else {
      flyToArea(item.id);
    }
    setOpen(false);
    setQuery('');
    onSelectDone?.();
  };

  return (
    <div className={className}>
      <input
        type="search"
        autoFocus={autoFocus}
        value={query}
        onChange={(ev) => {
          setQuery(ev.target.value);
          setOpen(true);
          setActiveIdx(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setTimeout(() => setOpen(false), 150);
        }}
        onKeyDown={(ev) => {
          if (!open || results.length === 0) return;
          if (ev.key === 'ArrowDown') {
            ev.preventDefault();
            setActiveIdx((prev) => (prev + 1) % results.length);
          } else if (ev.key === 'ArrowUp') {
            ev.preventDefault();
            setActiveIdx((prev) => (prev - 1 + results.length) % results.length);
          } else if (ev.key === 'Enter') {
            ev.preventDefault();
            chooseItem(results[activeIdx]);
          } else if (ev.key === 'Escape') {
            setOpen(false);
            setQuery('');
            onSelectDone?.();
          }
        }}
        placeholder="Find my area"
        aria-label="Find my area by name, area code, or local authority"
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-autocomplete="list"
        className="w-full bg-transparent border-b border-haze/45 focus:border-chalk py-1 text-xs sm:text-sm text-chalk placeholder:text-mist focus:outline-none"
      />

      {open && results.length > 0 && (
        <ul
          role="listbox"
          className="absolute right-0 mt-1.5 w-72 sm:w-80 max-h-72 overflow-y-auto quiet-scroll bg-deep border border-haze/45 z-40 divide-y divide-haze/20"
        >
          {results.map((item, idx) => (
            <li key={`${item.kind}-${item.id}`} role="option" aria-selected={idx === activeIdx}>
              <button
                type="button"
                onMouseDown={(ev) => {
                  ev.preventDefault();
                  chooseItem(item);
                }}
                className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                  idx === activeIdx ? 'bg-sea text-chalk' : 'text-chalk hover:bg-sea/70'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-medium truncate">{item.title}</div>
                  <div className="text-mist truncate">{item.subtitle}</div>
                </div>
                {item.valueStr && (
                  <span className="tabular-nums shrink-0 text-chalk">{item.valueStr}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
