import { Agent } from '@mastra/core/agent';
import { createTool } from '@mastra/core/tools';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { z } from 'zod';
import type { SupportedLanguage } from '@agromind/shared';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import {
  districtForecastData,
  inferMarketCropKey,
  marketCropData,
  marketOverviewData,
  yieldData,
} from './agentData.js';

/**
 * Mastra market-analyst agent (Track 3, 2026-12-12).
 *
 * A genuine Mastra `Agent` (@mastra/core) whose tools call the same
 * in-process services as the REST API: the dated DAM/TCB market snapshot
 * (data/marketData.ts), the BBS yield table (data/yieldData.ts) and the
 * Open-Meteo district forecast (services/weatherForecast.ts). The model
 * is Gemini via @ai-sdk/google, keyed by GEMINI_API_KEY or the existing
 * LLM_API_KEY — no new key is required to deploy.
 *
 * Honesty rules, same as the rest of AgroMind:
 * - Prices are the latest published government-board snapshot with source
 *   and date stamps, never "live".
 * - The 2–3 month band is labelled an estimate wherever it appears.
 * - With no LLM key configured (or if the LLM call fails), the endpoint
 *   returns a structured deterministic fallback built from the same tool
 *   data, clearly flagged `mode: 'fallback_no_llm' | 'fallback_llm_error'`
 *   — it never pretends an agent answered.
 */

export const marketOverviewTool = createTool({
  id: 'market-overview',
  description:
    'List every crop in the AgroMind market snapshot with its latest published government-board price (source, date, unit, market level stamped; null when no board price is published).',
  inputSchema: z.object({}),
  execute: async () => marketOverviewData(),
});

export const marketCropTool = createTool({
  id: 'market-crop-detail',
  description:
    'Full market detail for one crop key (e.g. rice, potato, onion, lentil, chilli): dated board prices, price history, the flagged 2-3 month estimate band, seasonality and demand notes.',
  inputSchema: z.object({ cropKey: z.string().describe('Market crop key, e.g. "rice"') }),
  execute: async ({ cropKey }) => marketCropData(cropKey),
});

export const cropYieldTool = createTool({
  id: 'crop-yield',
  description:
    'Verified BBS average yield (kg per acre, 2024-25) for a crop key, with variants (e.g. boro/aman/aus for rice) and form notes.',
  inputSchema: z.object({ cropKey: z.string().describe('Market crop key, e.g. "rice"') }),
  execute: async ({ cropKey }) => yieldData(cropKey),
});

export const districtForecastTool = createTool({
  id: 'district-forecast',
  description:
    '7-day Open-Meteo weather forecast for a Bangladesh district (rain, temperature, wind). Returns available:false honestly when the district is unknown or the upstream is unreachable.',
  inputSchema: z.object({ district: z.string().describe('District name, e.g. "Dhaka"') }),
  execute: async ({ district }) => districtForecastData(district),
});

export const marketAnalystTools = {
  marketOverviewTool,
  marketCropTool,
  cropYieldTool,
  districtForecastTool,
};

const INSTRUCTIONS = `You are the AgroMind market analyst for smallholder farmers in Bangladesh.
Answer ONLY from the tool results. Never invent a price, date, yield or forecast.
Prices are the latest published government-board snapshot (DAM/TCB), NOT live prices — always state the price date, unit, market level and source when you quote one.
The 2-3 month price band is an estimate, not a guarantee — say so every time you mention it.
If a tool returns found:false or available:false, say plainly that the data is not available; do not guess.
Never mix forms: milled-rice retail prices are not paddy farm-gate prices.
Keep the answer short and practical. End with one line reminding the farmer to check the local market before selling.`;

export function marketAnalystApiKey(): string {
  return (env.GEMINI_API_KEY || env.LLM_API_KEY || '').trim();
}

/**
 * Build the Mastra agent. `modelOverride` exists for tests (a stub
 * LanguageModel) — production passes nothing and gets Gemini via
 * @ai-sdk/google using the configured key/model.
 */
export function createMarketAnalystAgent(modelOverride?: unknown): Agent {
  const model =
    modelOverride ??
    createGoogleGenerativeAI({ apiKey: marketAnalystApiKey() })(
      env.LLM_MODEL.startsWith('gemini') ? env.LLM_MODEL : 'gemini-2.5-flash',
    );
  return new Agent({
    id: 'agromind-market-analyst',
    name: 'AgroMind Market Analyst',
    instructions: INSTRUCTIONS,
    // Mastra accepts AI SDK language models; the override is a test stub.
    model: model as never,
    tools: marketAnalystTools,
  });
}

export interface MarketAnalystResult {
  mode: 'mastra_agent' | 'fallback_no_llm' | 'fallback_llm_error';
  language: SupportedLanguage;
  answer: string;
  cropKey: string | null;
  district: string | null;
  /** Tool payloads the answer is built from (fallback) — auditable numbers. */
  data: Record<string, unknown>;
  disclaimer: { bn: string; en: string };
}

const DISCLAIMER = {
  bn: 'দাম সর্বশেষ প্রকাশিত সরকারি বোর্ডের (DAM/TCB) স্ন্যাপশট — লাইভ দাম নয়। ২–৩ মাসের হিসাব আনুমানিক। বিক্রির আগে স্থানীয় বাজার যাচাই করুন।',
  en: 'Prices are the latest published government-board (DAM/TCB) snapshot — not live prices. The 2-3 month band is an estimate. Check your local market before selling.',
};

function fallbackAnswer(
  language: SupportedLanguage,
  crop: ReturnType<typeof marketCropData> | null,
  overview: ReturnType<typeof marketOverviewData>,
): string {
  const lines: string[] = [];
  if (crop?.found) {
    const name = language === 'bn' ? crop.nameBn : crop.nameEn;
    if (crop.latestPrice) {
      const p = crop.latestPrice;
      lines.push(
        language === 'bn'
          ? `${name}: ${p.low}–${p.high} টাকা/${p.unit} (${p.market}, ${p.marketLevel === 'retail' ? 'খুচরা' : 'পাইকারি'}, দামের তারিখ ${p.priceDate}, সূত্র ${p.source})। এটি সর্বশেষ প্রকাশিত সরকারি বোর্ডের দাম, লাইভ দাম নয়।`
          : `${name}: BDT ${p.low}–${p.high} per ${p.unit} (${p.market}, ${p.marketLevel}, price date ${p.priceDate}, source ${p.source}). This is the latest published government-board price, not a live price.`,
      );
    } else {
      lines.push(
        language === 'bn'
          ? `${name}-এর জন্য প্রকাশিত সরকারি বোর্ডের দাম আমাদের কাছে নেই, তাই কোনো দাম আন্দাজ করা হচ্ছে না।`
          : `No published government-board price is available for ${name}, so no price is being guessed.`,
      );
    }
    if (crop.estimate) {
      const h = crop.estimate.horizons.map((x) => `${x.monthsAhead}mo: ${x.low}–${x.high}`).join(', ');
      lines.push(
        language === 'bn'
          ? `আনুমানিক ২–৩ মাসের হিসাব (${crop.estimate.horizons[0]?.unit ?? ''}): ${h} — এটি আনুমানিক হিসাব, বাস্তব পূর্বাভাস নয়।`
          : `Estimated 2-3 month band (${crop.estimate.horizons[0]?.unit ?? ''}): ${h} — this is an estimate, not a guaranteed forecast.`,
      );
    }
    lines.push(language === 'bn' ? crop.demandNow.note.bn : crop.demandNow.note.en);
  } else {
    const priced = overview.crops.filter((c) => c.latestPrice);
    lines.push(
      language === 'bn'
        ? `সর্বশেষ সরকারি বোর্ডের দাম (সংগ্রহ ${overview.retrievedAt}, লাইভ নয়):`
        : `Latest government-board prices (retrieved ${overview.retrievedAt}, not live):`,
    );
    for (const c of priced.slice(0, 8)) {
      const p = c.latestPrice!;
      lines.push(
        `• ${language === 'bn' ? c.nameBn : c.nameEn}: ${p.low}–${p.high} BDT/${p.unit} (${p.priceDate})`,
      );
    }
  }
  lines.push(
    language === 'bn'
      ? 'নোট: AI বিশ্লেষক এখন সক্রিয় নয় (LLM কী সেট করা নেই বা কল ব্যর্থ হয়েছে); উপরের তথ্য সরাসরি যাচাইকৃত বাজার ডেটা থেকে দেওয়া।'
      : 'Note: the AI analyst is not active right now (no LLM key configured, or the call failed); the figures above come directly from the verified market data.',
  );
  return lines.join('\n');
}

export async function runMarketAnalyst(
  options: {
    question: string;
    language: SupportedLanguage;
    cropKey?: string;
    district?: string;
  },
  deps: { agent?: Agent; apiKey?: string } = {},
): Promise<MarketAnalystResult> {
  const cropKey = options.cropKey?.trim().toLowerCase() || inferMarketCropKey(options.question);
  const district = options.district?.trim() || null;
  const apiKey = deps.apiKey ?? marketAnalystApiKey();

  const buildFallback = async (
    mode: 'fallback_no_llm' | 'fallback_llm_error',
  ): Promise<MarketAnalystResult> => {
    const overview = marketOverviewData();
    const crop = cropKey ? marketCropData(cropKey) : null;
    const data: Record<string, unknown> = { overview, crop };
    if (cropKey) data.yield = yieldData(cropKey);
    if (district) data.forecast = await districtForecastData(district);
    return {
      mode,
      language: options.language,
      answer: fallbackAnswer(options.language, crop, overview),
      cropKey,
      district,
      data,
      disclaimer: DISCLAIMER,
    };
  };

  if (!deps.agent && !apiKey) return buildFallback('fallback_no_llm');

  try {
    const agent = deps.agent ?? createMarketAnalystAgent();
    const prompt = [
      `Farmer question (${options.language === 'bn' ? 'answer in simple Bangla' : 'answer in English'}): ${options.question}`,
      cropKey ? `Crop key hint: ${cropKey}` : '',
      district ? `District hint: ${district}` : '',
      'Use the tools to fetch the numbers before answering.',
    ]
      .filter(Boolean)
      .join('\n');
    const result = await agent.generate(prompt, { maxSteps: 5 });
    const text = result.text?.trim();
    if (!text) return buildFallback('fallback_llm_error');
    const toolCalls = (result.toolCalls ?? []).map((call) => ({
      toolName: (call as { payload?: { toolName?: string } }).payload?.toolName ?? 'unknown',
    }));
    return {
      mode: 'mastra_agent',
      language: options.language,
      answer: text,
      cropKey,
      district,
      data: { toolCalls },
      disclaimer: DISCLAIMER,
    };
  } catch (error) {
    logger.warn({ err: error }, 'Mastra market analyst failed; returning structured fallback');
    return buildFallback('fallback_llm_error');
  }
}
