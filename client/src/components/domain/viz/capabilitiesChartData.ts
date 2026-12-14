import type { Capability } from '@/api/types';

export interface CapabilityCategoryDatum {
  label: string;
  value: number;
}

/** Count implemented capabilities per category, largest first. Real registry data only. */
export function capabilitiesByCategory(capabilities: Capability[]): CapabilityCategoryDatum[] {
  const counts = new Map<string, number>();
  for (const capability of capabilities) {
    counts.set(capability.category, (counts.get(capability.category) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}
