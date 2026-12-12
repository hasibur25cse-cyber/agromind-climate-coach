import { describe, expect, it } from 'vitest';
import {
  createMarketAnalystAgent,
  cropYieldTool,
  districtForecastTool,
  marketCropTool,
  marketOverviewTool,
  runMarketAnalyst,
} from '../src/agents/marketAnalyst.js';

/**
 * Mastra market analyst (Track 3): real Mastra tools over the real
 * in-process market/yield/weather data, honest no-key fallback, and a
 * mocked-LLM run through the genuine Mastra Agent loop (stub
 * LanguageModel emitting a tool call, then a final answer — Mastra itself
 * executes the tool).
 */


type ExecutableTool = { execute?: (input: never, context: never) => Promise<unknown> };
async function execTool<T>(tool: ExecutableTool, input: Record<string, unknown>): Promise<T> {
  return (await tool.execute!(input as never, {} as never)) as T;
}

describe('Mastra market-analyst tools (real data)', () => {
  it('market overview returns stamped board prices, never live claims', async () => {
    const overview = await execTool<ReturnType<typeof import('../src/agents/agentData.js').marketOverviewData>>(marketOverviewTool, {});
    expect(overview.retrievedAt).toBeTruthy();
    expect(overview.note).toContain('not a live price feed');
    const rice = overview.crops.find((crop) => crop.key === 'rice');
    expect(rice).toBeTruthy();
    if (rice?.latestPrice) {
      expect(rice.latestPrice.priceDate).toBeTruthy();
      expect(rice.latestPrice.source).toBeTruthy();
      expect(rice.latestPrice.unit).toBeTruthy();
    }
  });

  it('crop detail tool returns dated price + flagged estimate for rice', async () => {
    const detail = await execTool<ReturnType<typeof import('../src/agents/agentData.js').marketCropData>>(marketCropTool, { cropKey: 'rice' });
    expect(detail.found).toBe(true);
    if (detail.found) {
      expect(detail.note).toContain('not a live price feed');
      if (detail.estimate) expect(detail.estimate.isEstimate).toBe(true);
    }
  });

  it('unknown crop is found:false with available keys, not invented', async () => {
    const detail = await execTool<ReturnType<typeof import('../src/agents/agentData.js').marketCropData>>(marketCropTool, { cropKey: 'dragonfruit-xyz' });
    expect(detail.found).toBe(false);
    if (!detail.found) expect(detail.availableCropKeys).toContain('rice');
  });

  it('yield tool returns BBS variants for rice', async () => {
    const result = await execTool<ReturnType<typeof import('../src/agents/agentData.js').yieldData>>(cropYieldTool, { cropKey: 'rice' });
    expect(result.found).toBe(true);
    if (result.found) {
      expect(result.sourceYear).toBe('2024-25');
      expect(result.variants.length).toBeGreaterThan(0);
      expect(result.variants[0].kgPerAcre).toBeGreaterThan(0);
    }
  });

  it('forecast tool is honest for an unknown district (no network guess)', async () => {
    const result = await execTool<{ available: boolean; reason?: string }>(districtForecastTool, { district: 'Notadistrict' });
    expect(result.available).toBe(false);
    if (!result.available) expect(result.reason).toBe('UNKNOWN_DISTRICT');
  });
});

describe('Mastra market analyst fallback + mocked LLM', () => {
  it('no LLM key -> structured fallback_no_llm with real stamped data', async () => {
    const result = await runMarketAnalyst(
      { question: 'What is the rice price?', language: 'en' },
      { apiKey: '' },
    );
    expect(result.mode).toBe('fallback_no_llm');
    expect(result.cropKey).toBe('rice');
    expect(result.answer).toContain('not a live price');
    expect(result.answer).toContain('AI analyst is not active');
    const crop = result.data.crop as { found: boolean };
    expect(crop.found).toBe(true);
  });

  it('mocked LLM: Mastra agent loop executes the tool and answers', async () => {
    let call = 0;
    const stubModel = {
      specificationVersion: 'v3',
      provider: 'mock',
      modelId: 'mock-market-analyst',
      supportedUrls: {},
      doGenerate: async () => {
        call += 1;
        if (call === 1) {
          return {
            content: [
              {
                type: 'tool-call',
                toolCallId: 'call-1',
                toolName: 'marketCropTool',
                input: JSON.stringify({ cropKey: 'rice' }),
              },
            ],
            finishReason: 'tool-calls',
            usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            warnings: [],
          };
        }
        return {
          content: [{ type: 'text', text: 'Rice board price checked from the tool result.' }],
          finishReason: 'stop',
          usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
          warnings: [],
        };
      },
      doStream: async () => {
        throw new Error('streaming not used in this test');
      },
    };

    const agent = createMarketAnalystAgent(stubModel);
    const result = await runMarketAnalyst(
      { question: 'What is the rice price?', language: 'en', cropKey: 'rice' },
      { agent },
    );
    expect(result.mode).toBe('mastra_agent');
    expect(result.answer).toContain('Rice board price checked');
    expect(call).toBe(2); // tool-call round + final-answer round
    const toolCalls = result.data.toolCalls as Array<{ toolName: string }>;
    expect(toolCalls.length).toBeGreaterThan(0);
  });

  it('LLM failure -> fallback_llm_error, never a fabricated agent answer', async () => {
    const failingModel = {
      specificationVersion: 'v3',
      provider: 'mock',
      modelId: 'mock-failing',
      supportedUrls: {},
      doGenerate: async () => {
        throw new Error('upstream down');
      },
      doStream: async () => {
        throw new Error('upstream down');
      },
    };
    const agent = createMarketAnalystAgent(failingModel);
    const result = await runMarketAnalyst(
      { question: 'What is the onion price?', language: 'en' },
      { agent },
    );
    expect(result.mode).toBe('fallback_llm_error');
    expect(result.answer).toContain('not a live price');
  });
});
