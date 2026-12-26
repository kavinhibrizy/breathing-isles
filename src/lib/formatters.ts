import { COLUMN_LABELS, type AreasMeta, type ValueColumnKey } from './areasCodec';
import type { ConditionColumnKey, ConditionsMeta } from './conditionsCodec';
import type { CobensUnitMode, LayerRef } from './v2Analysis';

export function formatLayerRefInfo(
  ref: LayerRef,
  meta: AreasMeta | null,
  condMeta: ConditionsMeta | null
): { label: string; shortLabel: string; kindTag: string; isCondition: boolean; unitHint: string } {
  if (ref.kind === 'condition') {
    const col = condMeta?.columns.find((c) => c.key === ref.key);
    return {
      label: col?.label ?? ref.key,
      shortLabel: col?.shortLabel ?? ref.key,
      kindTag: 'Current condition (England only)',
      isCondition: true,
      unitHint: col?.unit ?? '',
    };
  }
  const col = meta?.columns.find((c) => c.key === ref.key);
  return {
    label: col?.label ?? COLUMN_LABELS[ref.key],
    shortLabel: col?.label ?? COLUMN_LABELS[ref.key],
    kindTag: 'Modelled 2025–2050 (£)',
    isCondition: false,
    unitHint: '£ per person',
  };
}

export function formatCheckedIsoDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const mo = months[Number(m[2]) - 1] ?? m[2];
  return `${Number(m[3])} ${mo} ${m[1]}`;
}

export function formatResidentsCount(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  return Math.round(n).toLocaleString('en-GB');
}

export function formatGbpPerPerson(val: number, includePlus = true): string {
  if (!Number.isFinite(val)) return 'No data';
  if (Math.abs(val) < 0.5) return '£0';
  const sign = val < 0 ? '-' : includePlus ? '+' : '';
  const abs = Math.round(Math.abs(val));
  return `${sign}£${abs.toLocaleString('en-GB')}`;
}

export function formatTotalBillionsOrMillions(valMillions: number, includePlus = true): string {
  if (!Number.isFinite(valMillions)) return 'No data';
  if (Math.abs(valMillions) < 0.0005) return '£0';
  const sign = valMillions < 0 ? '-' : includePlus ? '+' : '';
  const abs = Math.abs(valMillions);
  if (abs >= 10_000) {
    return `${sign}£${Math.round(abs / 1_000).toLocaleString('en-GB')}bn`;
  }
  if (abs >= 1_000) {
    return `${sign}£${(abs / 1_000).toFixed(1)}bn`;
  }
  if (abs >= 10) {
    return `${sign}£${Math.round(abs).toLocaleString('en-GB')}m`;
  }
  if (abs >= 1) {
    return `${sign}£${abs.toFixed(1)}m`;
  }
  return `${sign}£${Math.round(abs * 1_000_000).toLocaleString('en-GB')}`;
}

export function formatMillionsPerArea(val: number, includePlus = true): string {
  return formatTotalBillionsOrMillions(val, includePlus);
}

export function formatCobensValue(val: number, unit: CobensUnitMode, includePlus = true): string {
  if (!Number.isFinite(val)) return 'No data';
  return unit === 'per_person'
    ? `${formatGbpPerPerson(val, includePlus)} per person`
    : formatTotalBillionsOrMillions(val, includePlus);
}

export function formatQuantileCut(val: number, unit: CobensUnitMode): string {
  if (!Number.isFinite(val)) return '£0';
  if (unit === 'per_area') {
    return formatTotalBillionsOrMillions(val, false);
  }
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  return `${sign}£${Math.round(abs).toLocaleString('en-GB')}`;
}

export function formatConditionValue(val: number, key: ConditionColumnKey): string {
  if (!Number.isFinite(val)) return 'Condition data not yet added';
  switch (key) {
    case 'pm25':
      return `${val.toFixed(1)} µg/m³`;
    case 'no2':
      return `${val.toFixed(1)} µg/m³`;
    case 'noise_55db':
      return `${Math.round(val)}%`;
    case 'fuel_poverty':
      return `${val.toFixed(1)}%`;
    case 'income_score':
      return `${val.toFixed(1)}%`;
  }
}

export function formatConditionThreshold(val: number, key: ConditionColumnKey): string {
  if (key === 'pm25' || key === 'no2') return `${val.toFixed(1)} µg/m³`;
  if (key === 'noise_55db') return `${val.toFixed(0)}%`;
  return `${val.toFixed(1)}%`;
}

export function getCobensPlainTitle(key: ValueColumnKey): string {
  return COLUMN_LABELS[key];
}

export function incomeDecilePlainLabel(decile: number): string {
  if (decile === 1) return 'Among the 10% lowest-income areas in England';
  if (decile === 2) return 'Among the 20% lowest-income areas in England';
  if (decile <= 4) return 'Lower-income half of England';
  if (decile <= 6) return 'Middle-income band in England';
  if (decile <= 8) return 'Higher-income half of England';
  return 'Among the highest-income areas in England';
}

export function countryNameForCode(code: string): string {
  if (code.startsWith('E01')) return 'England';
  if (code.startsWith('W01')) return 'Wales';
  if (code.startsWith('S01')) return 'Scotland';
  if (code.startsWith('N20')) return 'Northern Ireland';
  return 'UK';
}
