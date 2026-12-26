import { COLUMN_LABELS, type ValueColumnKey } from './areasCodec';
import type { ConditionColumnKey } from './conditionsCodec';
import type { CobensUnit } from './atlasV2Store';

export function formatGbpPerPerson(val: number): string {
  if (!Number.isFinite(val)) return 'No data';
  if (Math.abs(val) < 0.5) return '£0';
  const sign = val < 0 ? '-' : '+';
  const abs = Math.round(Math.abs(val));
  return `${sign}£${abs.toLocaleString('en-GB')}`;
}

export function formatMillionsPerArea(val: number): string {
  if (!Number.isFinite(val)) return 'No data';
  if (Math.abs(val) < 0.0005) return '£0';
  const sign = val < 0 ? '-' : '+';
  const abs = Math.abs(val);
  if (abs >= 10) return `${sign}£${abs.toFixed(1)}m`;
  if (abs >= 0.1) return `${sign}£${abs.toFixed(2)}m`;
  return `${sign}£${Math.round(abs * 1_000_000).toLocaleString('en-GB')}`;
}

export function formatCobensValue(val: number, unit: CobensUnit): string {
  if (!Number.isFinite(val)) return 'No data';
  return unit === 'per_person' ? `${formatGbpPerPerson(val)} / person` : formatMillionsPerArea(val);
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
