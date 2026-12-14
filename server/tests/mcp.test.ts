import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import {
  McpToolError,
  cropRecommendationsTool,
  marketPricesTool,
  pestRisksTool,
  weatherForecastTool,
  yieldEstimateTool,
} from '../src/mcp/tools.js';
import { ForecastUpstreamError, type DistrictForecast } from '../src/services/weatherForecast.js';

const MCP_HEADERS = {
  'Content-Type': 'application/json',
  Accept: 'application/json, text/event-stream',
};

function rpc(method: string, params: unknown, id = 1) {
  return { jsonrpc: '2.0', id, method, params };
}

describe('MCP tool handlers (unit)', () => {
  it('crop_recommendations returns the district+season lookup with provenance', () => {
    const result = cropRecommendationsTool({ district: 'Dhaka', season: 'rabi' });
    expect(result.matched).toBe(true);
    expect(result.district).toBe('Dhaka');
    expect(result.season).toBe('rabi');
    expect(result.crops.length).toBeGreaterThan(0);
    expect(result.source).toContain('SPAS-Dataset-BD');
    expect(result.limits).toContain('season, not district');
  });

  it('crop_recommendations is honest about an unknown district', () => {
    const result = cropRecommendationsTool({ district: 'Atlantis', season: 'rabi' });
    expect(result.matched).toBe(false);
    expect(result.crops).toEqual([]);
    expect(result.message).toContain('Atlantis');
  });

  it('market_prices lists crops as a dated snapshot, never as live prices', () => {
    const result = marketPricesTool({}) as Extract<
      ReturnType<typeof marketPricesTool>,
      { crops: unknown }
    >;
    expect(result.snapshotRetrievedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(result.limits).toContain('NOT LIVE PRICES');
    expect(result.crops.length).toBeGreaterThan(0);
    for (const crop of result.crops) {
      if (crop.latestPrice) {
        expect(crop.latestPrice.priceDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(crop.latestPrice.source.length).toBeGreaterThan(0);
      }
    }
  });

  it('market_prices returns stamped detail for one crop and errors on unknown keys', () => {
    const result = marketPricesTool({ crop: 'rice' }) as Extract<
      ReturnType<typeof marketPricesTool>,
      { crop: unknown }
    >;
    expect(result.crop.key).toBe('rice');
    expect(result.crop.latestPrice).not.toBeNull();
    expect(() => marketPricesTool({ crop: 'unobtainium' })).toThrow(McpToolError);
  });

  it('weather_forecast wraps the forecast service (mocked upstream)', async () => {
    const stub: DistrictForecast = {
      district: 'Dhaka',
      districtBn: 'ঢাকা',
      latitude: 23.81,
      longitude: 90.41,
      days: [
        {
          date: '2026-12-13',
          precipMm: 0,
          precipProb: 5,
          tempMax: 28.1,
          tempMin: 16.2,
          windMax: 11.2,
          windGustMax: 21.0,
        },
      ],
      retrievedAt: new Date('2026-12-12T00:00:00.000Z'),
    };
    const getDistrictForecast = vi.fn(async () => stub);
    const result = await weatherForecastTool({ district: 'Dhaka' }, { getDistrictForecast });
    expect(getDistrictForecast).toHaveBeenCalledWith('Dhaka');
    expect(result.source).toBe('Open-Meteo forecast');
    expect(result.days).toEqual(stub.days);
    expect(result.retrievedAt).toBe('2026-12-12T00:00:00.000Z');
  });

  it('weather_forecast errors honestly on unknown district and upstream failure', async () => {
    await expect(
      weatherForecastTool({ district: 'Atlantis' }, { getDistrictForecast: async () => undefined }),
    ).rejects.toThrow(McpToolError);
    await expect(
      weatherForecastTool(
        { district: 'Dhaka' },
        {
          getDistrictForecast: async () => {
            throw new ForecastUpstreamError('Open-Meteo responded with HTTP 502');
          },
        },
      ),
    ).rejects.toThrow(/temporarily unavailable/);
  });

  it('pest_risks returns the awareness profile without pesticide doses', () => {
    const result = pestRisksTool({ crop: 'rice' });
    expect(result.crop).toBe('rice');
    expect(result.pests.length).toBeGreaterThan(0);
    expect(result.limits).toContain('NO pesticide');
    expect(() => pestRisksTool({ crop: 'unobtainium' })).toThrow(McpToolError);
  });

  it('yield_estimate scales the BBS average by acres with the ±20% band', () => {
    const result = yieldEstimateTool({ crop: 'potato', acres: 2 }) as Extract<
      ReturnType<typeof yieldEstimateTool>,
      { estimates: unknown }
    >;
    expect(result.available).toBe(true);
    expect(result.source).toContain('Bangladesh Bureau of Statistics');
    expect(result.estimates).toHaveLength(1);
    const estimate = result.estimates[0];
    expect(estimate.expectedKg).toBe(estimate.kgPerAcre * 2);
    expect(estimate.lowKg).toBeLessThan(estimate.expectedKg);
    expect(estimate.highKg).toBeGreaterThan(estimate.expectedKg);
  });

  it('yield_estimate honours variants and refuses unverified crops', () => {
    const boro = yieldEstimateTool({ crop: 'rice', variant: 'boro' }) as Extract<
      ReturnType<typeof yieldEstimateTool>,
      { estimates: unknown }
    >;
    expect(boro.estimates).toHaveLength(1);
    expect(boro.estimates[0].variantKey).toBe('boro');
    // Rice income must stay null: yield is milled rice, farmers sell paddy.
    expect(boro.incomePrice).toBeNull();
    expect(boro.estimates[0].expectedIncomeBDT).toBeNull();

    const paddy = yieldEstimateTool({ crop: 'paddy' });
    expect(paddy.available).toBe(false);

    expect(() => yieldEstimateTool({ crop: 'rice', variant: 'nope' })).toThrow(McpToolError);
    expect(() => yieldEstimateTool({ crop: 'unobtainium' })).toThrow(McpToolError);
  });
});

describe('MCP Streamable HTTP transport at /mcp', () => {
  it('answers initialize with the server identity (stateless, no session id)', async () => {
    const res = await request(app)
      .post('/mcp')
      .set(MCP_HEADERS)
      .send(
        rpc('initialize', {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'vitest', version: '1.0.0' },
        }),
      );
    expect(res.status).toBe(200);
    expect(res.headers['mcp-session-id']).toBeUndefined();
    expect(res.body.result.serverInfo.name).toBe('agromind-climate-coach');
    expect(res.body.result.capabilities.tools).toBeDefined();
  });

  it('lists exactly the six read-only tools with provenance in descriptions', async () => {
    const res = await request(app).post('/mcp').set(MCP_HEADERS).send(rpc('tools/list', {}));
    expect(res.status).toBe(200);
    const tools = res.body.result.tools as Array<{
      name: string;
      description: string;
      annotations?: { readOnlyHint?: boolean };
    }>;
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      'crop_recommendations',
      'market_prices',
      'marketplace_listings',
      'pest_risks',
      'weather_forecast',
      'yield_estimate',
    ]);
    for (const tool of tools) {
      expect(tool.annotations?.readOnlyHint).toBe(true);
    }
    const market = tools.find((tool) => tool.name === 'market_prices')!;
    expect(market.description).toContain('NOT live prices');
  });

  it('calls a tool end-to-end over JSON-RPC', async () => {
    const res = await request(app)
      .post('/mcp')
      .set(MCP_HEADERS)
      .send(
        rpc('tools/call', {
          name: 'crop_recommendations',
          arguments: { district: 'Rajshahi', season: 'rabi' },
        }),
      );
    expect(res.status).toBe(200);
    expect(res.body.result.isError).toBeFalsy();
    const payload = JSON.parse(res.body.result.content[0].text);
    expect(payload.matched).toBe(true);
    expect(payload.district).toBe('Rajshahi');
    expect(payload.crops.length).toBeGreaterThan(0);
  });

  it('returns tool errors as isError results, not HTTP failures', async () => {
    const res = await request(app)
      .post('/mcp')
      .set(MCP_HEADERS)
      .send(rpc('tools/call', { name: 'market_prices', arguments: { crop: 'unobtainium' } }));
    expect(res.status).toBe(200);
    expect(res.body.result.isError).toBe(true);
    expect(res.body.result.content[0].text).toContain('Unknown market crop');
  });

  it('rejects GET/DELETE in stateless mode and leaves existing routes intact', async () => {
    const get = await request(app).get('/mcp').set(MCP_HEADERS);
    expect(get.status).toBe(405);
    expect(get.body.error.code).toBe(-32000);

    const del = await request(app).delete('/mcp').set(MCP_HEADERS);
    expect(del.status).toBe(405);

    const market = await request(app).get('/api/market/crops');
    expect(market.status).toBe(200);
    expect(market.body.success).toBe(true);
  });
});
