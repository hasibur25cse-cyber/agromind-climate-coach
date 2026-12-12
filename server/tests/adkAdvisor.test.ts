import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { env } from '../src/config/env.js';
import { createAdkAdvisor, runAdkAdvisor } from '../src/agents/adkAdvisor.js';

/**
 * Google ADK advisor (Track 3, @google/adk TypeScript): real LlmAgent +
 * FunctionTool construction and tool execution against the real
 * in-process data, and the honest no-key fallback. No live Gemini call is
 * made in tests (no key is configured here, and keys are blanked below so
 * a developer .env can never turn this into a network test).
 */

const saved = { gemini: env.GEMINI_API_KEY, llm: env.LLM_API_KEY };

beforeEach(() => {
  env.GEMINI_API_KEY = '';
  env.LLM_API_KEY = '';
  delete process.env.GOOGLE_API_KEY;
  delete process.env.GOOGLE_GENAI_API_KEY;
});

afterEach(() => {
  env.GEMINI_API_KEY = saved.gemini;
  env.LLM_API_KEY = saved.llm;
});

describe('Google ADK advisor', () => {
  it('constructs a real ADK LlmAgent with AgroMind FunctionTools', async () => {
    const { agent, tools } = await createAdkAdvisor();
    expect(agent.name).toBe('agromind_adk_advisor');
    expect(tools.map((tool) => tool.name)).toEqual([
      'market_overview',
      'market_crop_detail',
      'crop_yield',
      'district_forecast',
    ]);
  });

  it('ADK tool executes against the real dated market data', async () => {
    const { tools } = await createAdkAdvisor();
    const detailTool = tools.find((tool) => tool.name === 'market_crop_detail')!;
    const executed = (await (detailTool as unknown as { execute: (input: unknown) => Promise<unknown> }).execute({ cropKey: 'rice' })) as {
      found: boolean;
      latestPrice?: { priceDate: string; source: string } | null;
      note?: string;
    };
    expect(executed.found).toBe(true);
    expect(executed.note).toContain('not a live price feed');
    if (executed.latestPrice) {
      expect(executed.latestPrice.priceDate).toBeTruthy();
      expect(executed.latestPrice.source).toBeTruthy();
    }
  });

  it('no GEMINI_API_KEY -> honest fallback_no_llm with real data', async () => {
    const result = await runAdkAdvisor({
      question: 'What is the rice price?',
      language: 'en',
    });
    expect(result.mode).toBe('fallback_no_llm');
    expect(result.cropKey).toBe('rice');
    expect(result.answer).toContain('Google ADK agent is not active');
    const crop = result.data.crop as { found: boolean };
    expect(crop.found).toBe(true);
  });
});
