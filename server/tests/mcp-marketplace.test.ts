import { describe, expect, it } from 'vitest';
import { marketplaceListingsTool } from '../src/mcp/tools.js';

describe('marketplace_listings MCP tool', () => {
  it('returns public listings with district filter and limit', async () => {
    const result = await marketplaceListingsTool(
      { district: 'Bogura', type: 'sale', limit: 1 },
      {
        listMarketplaceListings: async (input) => {
          expect(input).toEqual({ district: 'Bogura', type: 'sale', limit: 1 });
          return [
            { id: '1', type: 'sale', title: 'Rice for sale', district: 'Bogura', priceBDT: 55, unit: 'kg' },
            { id: '2', type: 'sale', title: 'Extra', district: 'Bogura' },
          ];
        },
      },
    );
    expect(result.count).toBe(2);
    expect(result.listings).toHaveLength(1);
    expect(result.listings[0].title).toBe('Rice for sale');
    expect(result.limits).toContain('asking prices');
  });

  it('honest empty state when no listings match', async () => {
    const result = await marketplaceListingsTool(
      { district: 'Nowhere' },
      { listMarketplaceListings: async () => [] },
    );
    expect(result.count).toBe(0);
    expect(result.listings).toEqual([]);
  });
});
