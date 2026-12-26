'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useAtlasV2Store, type SearchHit } from '../lib/atlasV2Store';

export default function SearchBox() {
  const ready = useAtlasV2Store((s) => s.ready);
  const loadData = useAtlasV2Store((s) => s.loadData);
  const searchFocusNonce = useAtlasV2Store((s) => s.searchFocusNonce);
  const searchPlaces = useAtlasV2Store((s) => s.searchPlaces);
  const selectArea = useAtlasV2Store((s) => s.selectArea);
  const selectLocalAuthority = useAtlasV2Store((s) => s.selectLocalAuthority);

  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();

  useEffect(() => {
    if (searchFocusNonce > 0 && ready) {
      inputRef.current?.focus();
    }
  }, [searchFocusNonce, ready]);

  const results = useMemo(() => {
    if (!ready || query.trim().length < 2) return [];
    return searchPlaces(query, 10);
  }, [ready, query, searchPlaces]);

  const isDropdownVisible = open && results.length > 0;

  const choose = (hit: SearchHit) => {
    if (hit.kind === 'la') {
      selectLocalAuthority(hit.idx);
    } else {
      selectArea(hit.idx, true);
    }
    setQuery(hit.label);
    setOpen(false);
    inputRef.current?.blur();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isDropdownVisible) {
      if (e.key === 'Escape') {
        setQuery('');
        setOpen(false);
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + results.length) % results.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = results[activeIndex] ?? results[0];
      if (target) choose(target);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
    }
  };

  return (
    <div className="relative w-full max-w-md">
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          type="search"
          value={query}
          placeholder="Search area, council or code"
          aria-label="Search area, council name, or small area code"
          role="combobox"
          aria-expanded={isDropdownVisible}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={isDropdownVisible && results[activeIndex] ? `${listboxId}-opt-${activeIndex}` : undefined}
          onChange={(e) => {
            if (!ready) void loadData();
            setQuery(e.target.value);
            setActiveIndex(0);
            setOpen(true);
          }}
          onFocus={() => {
            if (!ready) void loadData();
            setOpen(true);
          }}
          onBlur={() => {
            window.setTimeout(() => setOpen(false), 150);
          }}
          onKeyDown={handleKeyDown}
          className="w-full rounded border border-line bg-ground px-3 py-1.5 pr-14 text-sm text-ink placeholder:text-muted/80 focus:border-action focus:bg-panel focus:outline-none focus:ring-2 focus:ring-action/20"
        />
        {query && (
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              setQuery('');
              setOpen(false);
              inputRef.current?.focus();
            }}
            className="absolute right-2 rounded px-1.5 py-0.5 text-xs text-muted hover:bg-line/50 hover:text-ink"
          >
            Clear
          </button>
        )}
      </div>

      {isDropdownVisible && (
        <ul
          id={listboxId}
          role="listbox"
          className="quiet-scroll absolute left-0 right-0 top-full z-40 mt-1 max-h-72 overflow-y-auto rounded border border-line bg-panel py-1 shadow-sm"
        >
          {results.map((hit, i) => {
            const active = i === activeIndex;
            return (
              <li
                key={`${hit.kind}-${hit.code}-${hit.idx}`}
                id={`${listboxId}-opt-${i}`}
                role="option"
                aria-selected={active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(hit);
                }}
                onMouseEnter={() => setActiveIndex(i)}
                className={`cursor-pointer px-3 py-2 text-sm transition-colors ${
                  active ? 'bg-action-soft text-ink' : 'text-ink hover:bg-ground'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-ink">{hit.label}</span>
                  <span className="text-[11px] uppercase tracking-wide text-muted">
                    {hit.kind === 'la' ? 'Council' : 'Area'}
                  </span>
                </div>
                <div className="text-xs text-muted">{hit.sublabel}</div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
