import { describe, expect, it } from 'vitest';
import { capabilitiesByCategory } from '@/components/domain/viz/capabilitiesChartData';
import type { Capability } from '@/api/types';

function cap(id: string, category: string): Capability {
  return { id, name: id, category, visibleAt: '/docs', honestNote: '' };
}

describe('capabilitiesByCategory (Chart.js /docs chart data)', () => {
  it('counts per category, largest first', () => {
    const data = capabilitiesByCategory([
      cap('a', 'API'),
      cap('b', 'Agent framework'),
      cap('c', 'API'),
      cap('d', 'API'),
      cap('e', 'Agent framework'),
      cap('f', 'RAG'),
    ]);
    expect(data).toEqual([
      { label: 'API', value: 3 },
      { label: 'Agent framework', value: 2 },
      { label: 'RAG', value: 1 },
    ]);
  });

  it('returns empty for an empty registry (no invented bars)', () => {
    expect(capabilitiesByCategory([])).toEqual([]);
  });
});
