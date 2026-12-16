import type { SupportedLanguage } from '@agromind/shared';
import { env } from '../config/env.js';
import { resolveGeminiModel } from '../services/llm.js';
import { logger } from '../config/logger.js';
import {
  districtForecastData,
  inferMarketCropKey,
  marketCropData,
  marketOverviewData,
  yieldData,
} from './agentData.js';

/**
 * Google ADK advisor agent (Track 3, 2026-12-12) — TypeScript @google/adk.
 *
 * A genuine ADK `LlmAgent` + `InMemoryRunner` with FunctionTools that call
 * the same in-process market/yield/weather data as the REST API and the
 * Mastra agent (agents/agentData.ts).
 *
 * Loading discipline: @google/adk is heavy (~200 packages), so it is
 * dynamically imported only when this agent is actually invoked — server
 * boot and every other route never pay for it. The same applies to the
 * demo script (scripts/adkDemo.ts).
 *
 * Key handling: ADK reads GEMINI_API_KEY (or GOOGLE_API_KEY /
 * GOOGLE_GENAI_API_KEY) from the environment. We accept the existing
 * LLM_API_KEY as a fallback by mirroring it into GEMINI_API_KEY for the
 * ADK call, so no new key is required to deploy. With no key at all the
 * runner fails honestly ("API key must be provided…") and this module
 * returns a flagged structured fallback instead of pretending.
 */

export interface AdkAdvisorResult {
  mode: 'google_adk' | 'fallback_no_llm' | 'fallback_llm_error';
  language: SupportedLanguage;
  answer: string;
  cropKey: string | null;
  district: string | null;
  data: Record<string, unknown>;
  disclaimer: { bn: string; en: string };
}

const DISCLAIMER = {
  bn: 'দাম সর্বশেষ প্রকাশিত সরকারি বোর্ডের (DAM/TCB) স্ন্যাপশট — লাইভ দাম নয়। বিক্রির আগে স্থানীয় বাজার ও কৃষি কর্মকর্তার পরামর্শ যাচাই করুন।',
  en: 'Prices are the latest published government-board (DAM/TCB) snapshot — not live prices. Check your local market and agriculture officer before acting.',
};

const INSTRUCTION = `You are the AgroMind advisor for smallholder farmers in Bangladesh.
Give the concrete direct answer in the FIRST sentence from the tool results; never make 'ask the officer/check locally' the main answer. Answer ONLY from the tool results. Never invent a price, date, yield or forecast.
Prices are the latest published government-board snapshot (DAM/TCB), NOT live prices — always state the price date, unit, market level and source when you quote one.
The 2-3 month price band is an estimate, not a guarantee — say so when you mention it.
If a tool returns found:false or available:false, say plainly the data is not available; do not guess.
Never give pesticide or chemical doses. Keep answers short and practical.`;

export function adkApiKey(): string {
  return (
    env.GEMINI_API_KEY ||
    env.LLM_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.GOOGLE_GENAI_API_KEY ||
    ''
  ).trim();
}

/**
 * Build the ADK agent + tools. Exported for tests/demo so construction and
 * tool execution are verifiable without a live Gemini call.
 */
export async function createAdkAdvisor() {
  const { FunctionTool, LlmAgent } = await import('@google/adk');

  // Tool parameters use Google GenAI Schema objects rather than Zod:
  // @google/adk bundles Zod 4 while the server is on Zod 3.25, and the two
  // ZodObject types are nominally incompatible (private fields) even though
  // both work at runtime. Schema is ADK's other supported parameter form.
  const stringParam = (name: string, description: string) =>
    ({
      type: 'OBJECT',
      properties: { [name]: { type: 'STRING', description } },
      required: [name],
    }) as never;

  const tools = [
    new FunctionTool({
      name: 'market_overview',
      description:
        'List every crop in the AgroMind market snapshot with its latest published government-board price (stamped source/date/unit; null when none published).',
      parameters: { type: 'OBJECT', properties: {} } as never,
      execute: async () => marketOverviewData(),
    }),
    new FunctionTool({
      name: 'market_crop_detail',
      description:
        'Full market detail for one crop key (rice, potato, onion, lentil, chilli…): dated board prices, price history, flagged 2-3 month estimate, seasonality, demand.',
      parameters: stringParam('cropKey', 'Market crop key, e.g. "rice"'),
      execute: async (input: unknown) =>
        marketCropData(String((input as { cropKey?: string })?.cropKey ?? '')),
    }),
    new FunctionTool({
      name: 'crop_yield',
      description: 'Verified BBS average yield (kg per acre, 2024-25) for a crop key, with variants and form notes.',
      parameters: stringParam('cropKey', 'Market crop key, e.g. "rice"'),
      execute: async (input: unknown) =>
        yieldData(String((input as { cropKey?: string })?.cropKey ?? '')),
    }),
    new FunctionTool({
      name: 'district_forecast',
      description:
        '7-day Open-Meteo forecast for a Bangladesh district. available:false honestly when unknown/unreachable.',
      parameters: stringParam('district', 'District name, e.g. "Dhaka"'),
      execute: async (input: unknown) =>
        districtForecastData(String((input as { district?: string })?.district ?? '')),
    }),
  ];

  const agent = new LlmAgent({
    name: 'agromind_adk_advisor',
    model: resolveGeminiModel(),
    description: 'AgroMind market/yield/weather advisor grounded in verified board data.',
    instruction: INSTRUCTION,
    tools,
  });

  return { agent, tools };
}

export async function runAdkAdvisor(options: {
  question: string;
  language: SupportedLanguage;
  cropKey?: string;
  district?: string;
  userId?: string;
}): Promise<AdkAdvisorResult> {
  const cropKey = options.cropKey?.trim().toLowerCase() || inferMarketCropKey(options.question);
  const district = options.district?.trim() || null;

  const fallback = async (
    mode: 'fallback_no_llm' | 'fallback_llm_error',
    reason: string,
  ): Promise<AdkAdvisorResult> => {
    const overview = marketOverviewData();
    const crop = cropKey ? marketCropData(cropKey) : null;
    const data: Record<string, unknown> = { overview, crop, reason };
    if (cropKey) data.yield = yieldData(cropKey);
    if (district) data.forecast = await districtForecastData(district);
    const name = crop?.found ? (options.language === 'bn' ? crop.nameBn : crop.nameEn) : null;
    const priceLine =
      crop?.found && crop.latestPrice
        ? options.language === 'bn'
          ? `${name}: ${crop.latestPrice.low}–${crop.latestPrice.high} টাকা/${crop.latestPrice.unit} (দামের তারিখ ${crop.latestPrice.priceDate}, সূত্র ${crop.latestPrice.source})।`
          : `${name}: BDT ${crop.latestPrice.low}–${crop.latestPrice.high} per ${crop.latestPrice.unit} (price date ${crop.latestPrice.priceDate}, source ${crop.latestPrice.source}).`
        : options.language === 'bn'
          ? 'এই প্রশ্নের জন্য যাচাইকৃত বোর্ড-দাম পাওয়া যায়নি; কোনো সংখ্যা আন্দাজ করা হচ্ছে না।'
          : 'No verified board price was found for this question; no number is being guessed.';
    const note =
      options.language === 'bn'
        ? 'নোট: Google ADK এজেন্ট এখন সক্রিয় নয় (GEMINI_API_KEY সেট করা নেই বা কল ব্যর্থ হয়েছে); তথ্য সরাসরি যাচাইকৃত ডেটা থেকে দেওয়া।'
        : 'Note: the Google ADK agent is not active right now (GEMINI_API_KEY not set, or the call failed); figures come directly from the verified data.';
    return {
      mode,
      language: options.language,
      answer: `${priceLine}\n${note}`,
      cropKey,
      district,
      data,
      disclaimer: DISCLAIMER,
    };
  };

  const apiKey = adkApiKey();
  if (!apiKey) return fallback('fallback_no_llm', 'GEMINI_API_KEY not configured');

  try {
    // ADK resolves the key from the environment; mirror our configured key
    // (GEMINI_API_KEY or the existing LLM_API_KEY) without overwriting an
    // explicitly set one.
    if (!process.env.GEMINI_API_KEY && !process.env.GOOGLE_API_KEY && !process.env.GOOGLE_GENAI_API_KEY) {
      process.env.GEMINI_API_KEY = apiKey;
    }
    const { InMemoryRunner, isFinalResponse, stringifyContent } = await import('@google/adk');
    const { agent } = await createAdkAdvisor();
    const runner = new InMemoryRunner({ agent, appName: 'agromind' });
    const prompt = [
      options.question,
      cropKey ? `(crop key hint: ${cropKey})` : '',
      district ? `(district hint: ${district})` : '',
      options.language === 'bn' ? 'Answer in simple Bangla.' : 'Answer in English.',
    ]
      .filter(Boolean)
      .join(' ');

    let finalText = '';
    for await (const event of runner.runEphemeral({
      userId: options.userId ?? 'agromind-user',
      newMessage: { role: 'user', parts: [{ text: prompt }] },
    })) {
      if (isFinalResponse(event) && event.content) {
        finalText = stringifyContent(event).trim();
      }
    }
    if (!finalText) return fallback('fallback_llm_error', 'ADK returned no final response');
    return {
      mode: 'google_adk',
      language: options.language,
      answer: finalText,
      cropKey,
      district,
      data: {},
      disclaimer: DISCLAIMER,
    };
  } catch (error) {
    logger.warn({ err: error }, 'Google ADK advisor failed; returning structured fallback');
    return fallback(
      'fallback_llm_error',
      error instanceof Error ? error.message.slice(0, 200) : 'unknown error',
    );
  }
}
