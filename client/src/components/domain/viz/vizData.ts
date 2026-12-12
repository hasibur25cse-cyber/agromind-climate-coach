import type { AdminStats, AreaRiskOverview } from '@/api/types';

/**
 * Pure data shaping for the lazy visualization cards (Track 6).
 * Every value comes from an already-fetched real API response
 * (GET /api/admin/stats, GET /api/officer/area-risk) — no invented series.
 * Kept in a light module so the collapsed card headers and the accessible
 * data lists render without downloading ECharts/D3.
 */
export interface VizDatum {
  key: string;
  label: string;
  value: number;
  color: string;
}

// Earthy, theme-matched palette (globals.css risk/primary hues, as hex for canvas/SVG).
export const VIZ_COLORS = {
  farmer: '#1d7a4f',
  officer: '#7fb069',
  admin: '#b7791f',
  high: '#a93226',
  moderate: '#d97b29',
  low: '#1d7a4f',
  unknown: '#9aa0a6',
} as const;

export function usersByRoleData(
  stats: AdminStats,
  labels: { farmer: string; officer: string; admin: string },
): VizDatum[] {
  return [
    { key: 'farmer', label: labels.farmer, value: stats.users.farmers, color: VIZ_COLORS.farmer },
    { key: 'officer', label: labels.officer, value: stats.users.officers, color: VIZ_COLORS.officer },
    { key: 'admin', label: labels.admin, value: stats.users.admins, color: VIZ_COLORS.admin },
  ];
}

export function riskLevelData(
  levels: { high: number; moderate: number; low: number; unknown: number },
  labels: { high: string; moderate: string; low: string; unknown: string },
): VizDatum[] {
  return (['high', 'moderate', 'low', 'unknown'] as const).map((level) => ({
    key: level,
    label: labels[level],
    value: levels[level],
    color: VIZ_COLORS[level],
  }));
}

export function districtRiskData(
  areaRisk: AreaRiskOverview,
  labels: { high: string; moderate: string; low: string; unknown: string },
): VizDatum[] {
  return riskLevelData(areaRisk.farmsAtRisk, labels);
}
