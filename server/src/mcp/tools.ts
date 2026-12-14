/**
 * AgroMind MCP tools — read-only wrappers over the EXISTING AgroMind
 * services/data. No new data is created here and nothing is fabricated:
 * every tool returns the same figures the AgroMind website/API serves,
 * with the same source labels and honesty limits, stated both in the
 * tool descriptions (so MCP clients/agents see them before calling) and
 * in each result payload.
 *
 * Tools:
 *   crop_recommendations — district+season lookup (SPAS-Dataset-BD)
 *   market_prices        — dated DAM/TCB government-board price snapshot
 *   weather_forecast     — 7-day Open-Meteo forecast for a district
 *   pest_risks           — compiled pest/disease awareness profiles
 *   yield_estimate       — BBS Yearbook average-yield estimator
 *   marketplace_listings — public approved marketplace listings (read-only)
 */
import { z } from 'zod';
import mongoose from 'mongoose';
import { MarketplaceListing } from '../models/MarketplaceListing.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { recommendCrops, SEASON_KEYS, type SeasonKey } from '../services/cropRecommend.js';
import { CROP_LOOKUP_SOURCE } from '../data/cropLookup.js';
import {
  MARKET_DATA_SOURCE,
  MARKET_SNAPSHOT_RETRIEVED_AT,
  getMarketCropDetail,
  listMarketCrops,
} from '../data/marketData.js';
import {
  FORECAST_SOURCE,
  ForecastUpstreamError,
  getDistrictForecast,
  type DistrictForecast,
} from '../services/weatherForecast.js';
import { PEST_RISK_SOURCE, getCropPestProfile, listPestProfileCrops } from '../data/pestRisks.js';
import { getCropCatalogEntry, inferCropKeyFromText } from '../data/crops.js';
import {
  YIELD_BAND_PERCENT,
  YIELD_SOURCE,
  YIELD_SOURCE_YEAR,
  getCropYield,
} from '../data/yieldData.js';

/** Error whose message is safe/useful to return to the MCP client. */
export class McpToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'McpToolError';
  }
}

export interface PublicMarketplaceListing {
  id: string;
  type: string;
  title: string;
  crop?: string;
  district: string;
  upazila?: string;
  priceBDT?: number;
  unit?: string;
  quantity?: string;
  description?: string;
  createdAt?: string;
}

export interface McpToolDeps {
  /** Injectable for tests; defaults to the real Open-Meteo-backed service. */
  getDistrictForecast?: (district: string) => Promise<DistrictForecast | undefined>;
  /** Injectable for tests; defaults to the MarketplaceListing model query. */
  listMarketplaceListings?: (input: {
    district?: string;
    type?: 'dealer' | 'sale' | 'equipment';
    limit: number;
  }) => Promise<PublicMarketplaceListing[]>;
}

const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
} as const;

function jsonResult(payload: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(payload, null, 2) }],
  };
}

function errorResult(error: unknown) {
  const message =
    error instanceof McpToolError
      ? error.message
      : 'The tool could not complete the request. Please try again later.';
  return {
    content: [{ type: 'text' as const, text: message }],
    isError: true,
  };
}

/* ------------------------------------------------------------------ */
/* crop_recommendations                                                */
/* ------------------------------------------------------------------ */

export function cropRecommendationsTool(input: { district: string; season?: SeasonKey }) {
  const result = recommendCrops({ district: input.district, season: input.season });
  return {
    source: CROP_LOOKUP_SOURCE,
    provenance:
      'District+season lookup built from the public SPAS-Dataset-BD dataset ' +
      '(64 districts, seasons kharif1/kharif2/rabi). This is the same lookup ' +
      'the AgroMind website serves; the trained model memorises exact dataset ' +
      'profiles, so live weather is deliberately NOT fed into it.',
    limits:
      'Honest dataset property: within a season the crop list is the same or ' +
      'nearly the same for all districts — season, not district, mostly ' +
      'determines the list. Transplant/harvest months are the dataset\u2019s ' +
      'typical months, not a guarantee for a specific field or year.',
    matched: result.matched,
    district: result.district,
    season: result.season,
    crops: result.crops,
    ...(result.matched
      ? {}
      : {
          message:
            `No crop recommendation data for district "${input.district}". ` +
            'Use one of Bangladesh\u2019s 64 district names (English).',
        }),
  };
}

/* ------------------------------------------------------------------ */
/* market_prices                                                       */
/* ------------------------------------------------------------------ */

export function marketPricesTool(input: { crop?: string }) {
  const base = {
    source: MARKET_DATA_SOURCE,
    snapshotRetrievedAt: MARKET_SNAPSHOT_RETRIEVED_AT,
    limits:
      'DATED SNAPSHOT, NOT LIVE PRICES. Bangladesh publishes no official ' +
      'live price API; these are verified DAM/TCB government-board prices ' +
      'retrieved on the snapshot date, each stamped with its own price ' +
      'date, unit, market and market level (retail/wholesale). Crops with ' +
      'no published board price return latestPrice: null — never an ' +
      'invented number. Any 2\u20133 month figure is flagged isEstimate: true ' +
      'and is an indicative band, not a forecast.',
  };

  if (!input.crop?.trim()) {
    return { ...base, crops: listMarketCrops() };
  }

  const key = input.crop.trim().toLowerCase();
  const detail = getMarketCropDetail(key);
  if (!detail) {
    throw new McpToolError(
      `Unknown market crop "${input.crop}". Available crop keys: ` +
        listMarketCrops()
          .map((crop) => crop.key)
          .join(', '),
    );
  }
  return {
    ...base,
    crop: {
      key: detail.key,
      nameEn: detail.nameEn,
      nameBn: detail.nameBn,
      latestPrice: detail.latestPrice,
      priceFormNote: detail.priceFormNote,
      priceEntries: detail.priceEntries,
      relatedEntries: detail.relatedEntries,
      priceHistory: detail.priceHistory,
      estimate: detail.estimate,
      demandNow: detail.demandNow,
      dataNotes: detail.dataNotes,
    },
  };
}

/* ------------------------------------------------------------------ */
/* weather_forecast                                                    */
/* ------------------------------------------------------------------ */

export async function weatherForecastTool(input: { district: string }, deps: McpToolDeps = {}) {
  const fetchForecast = deps.getDistrictForecast ?? getDistrictForecast;
  let forecast: DistrictForecast | undefined;
  try {
    forecast = await fetchForecast(input.district);
  } catch (error) {
    if (error instanceof ForecastUpstreamError) {
      throw new McpToolError(
        'Weather forecast is temporarily unavailable (Open-Meteo could not ' +
          'be reached). Please try again later — no forecast has been invented.',
      );
    }
    throw error;
  }
  if (!forecast) {
    throw new McpToolError(
      `Unknown district "${input.district}". Use one of Bangladesh\u2019s 64 ` +
        'district names (English or Bangla).',
    );
  }
  return {
    source: FORECAST_SOURCE,
    provenance:
      '7-day model forecast from Open-Meteo (free, no API key) for the ' +
      'district centroid, Asia/Dhaka dates. This is a forecast of the ' +
      'coming days — separate from AgroMind\u2019s NASA POWER observed-data ' +
      'pipeline. Values are verbatim from Open-Meteo; a null stays null.',
    retrievedAt: forecast.retrievedAt.toISOString(),
    district: forecast.district,
    districtBn: forecast.districtBn,
    latitude: forecast.latitude,
    longitude: forecast.longitude,
    days: forecast.days,
  };
}

/* ------------------------------------------------------------------ */
/* pest_risks                                                          */
/* ------------------------------------------------------------------ */

export function pestRisksTool(input: { crop: string }) {
  const raw = input.crop.trim();
  const lowered = raw.toLowerCase();
  const key = getCropCatalogEntry(lowered) ? lowered : (inferCropKeyFromText(raw) ?? lowered);
  const profile = getCropPestProfile(key);
  if (!profile) {
    throw new McpToolError(
      `No pest-risk information available for crop "${raw}". Available crops: ` +
        listPestProfileCrops().join(', '),
    );
  }
  const entry = getCropCatalogEntry(profile.crop);
  return {
    source: PEST_RISK_SOURCE,
    limits:
      'Awareness only: major pests/diseases, the crop stage window in which ' +
      'each typically attacks, and weather risks. Contains NO pesticide ' +
      'names or doses — control decisions belong with the local agriculture ' +
      'officer after field inspection.',
    crop: profile.crop,
    cropName: entry?.nameEn ?? profile.crop,
    cropNameBn: entry?.nameBn ?? profile.crop,
    pests: profile.pests,
    weatherRisks: profile.weatherRisks,
  };
}

/* ------------------------------------------------------------------ */
/* yield_estimate                                                      */
/* ------------------------------------------------------------------ */

export function yieldEstimateTool(input: { crop: string; acres?: number; variant?: string }) {
  const key = input.crop.trim().toLowerCase();
  const market = getMarketCropDetail(key);
  if (!market) {
    throw new McpToolError(
      `Unknown crop "${input.crop}". Available crop keys: ` +
        listMarketCrops()
          .map((crop) => crop.key)
          .join(', '),
    );
  }
  const acres = input.acres ?? 1;
  const cropYield = getCropYield(key);
  const methodNote =
    `National average yield per acre (BBS, ${YIELD_SOURCE_YEAR}) with an ` +
    `indicative \u00b1${YIELD_BAND_PERCENT}% band. Actual yield varies with ` +
    'variety, soil, weather and care. This is an estimate, not a forecast.';

  if (!cropYield) {
    return {
      source: YIELD_SOURCE,
      cropKey: key,
      available: false,
      sourceYear: YIELD_SOURCE_YEAR,
      methodNote,
      message:
        'No verified BBS yield figure for this crop (e.g. paddy: BBS rice ' +
        'yield is milled rice, and no verified milling ratio exists), so no ' +
        'estimate is given rather than guessing.',
    };
  }

  let variants = cropYield.variants;
  if (input.variant) {
    const wanted = input.variant.trim().toLowerCase();
    variants = variants.filter((variant) => variant.variantKey === wanted);
    if (variants.length === 0) {
      throw new McpToolError(
        `Unknown variant "${input.variant}" for crop "${key}". Available variants: ` +
          cropYield.variants.map((variant) => variant.variantKey ?? '(single)').join(', '),
      );
    }
  }

  // Expected income only where the dated board price is per kg for the
  // SAME produce form as the yield (mirrors GET /api/yield/:cropKey).
  const price = market.latestPrice;
  const incomePrice =
    cropYield.incomeFromBoardPrice && price && price.unit === 'kg'
      ? {
          low: price.low,
          high: price.high,
          currency: price.currency,
          unit: price.unit,
          priceDate: price.priceDate,
          marketLevel: price.marketLevel,
          source: price.source,
          note: 'Dated government-board snapshot price, not a live price.',
        }
      : null;

  const band = YIELD_BAND_PERCENT / 100;
  return {
    source: YIELD_SOURCE,
    cropKey: key,
    available: true,
    sourceYear: YIELD_SOURCE_YEAR,
    bandPercent: YIELD_BAND_PERCENT,
    methodNote,
    formNote: cropYield.formNote,
    acres,
    estimates: variants.map((variant) => {
      const expectedKg = variant.kgPerAcre * acres;
      const lowKg = expectedKg * (1 - band);
      const highKg = expectedKg * (1 + band);
      return {
        variantKey: variant.variantKey,
        nameEn: variant.nameEn,
        nameBn: variant.nameBn,
        kgPerAcre: variant.kgPerAcre,
        expectedKg: Math.round(expectedKg),
        lowKg: Math.round(lowKg),
        highKg: Math.round(highKg),
        expectedIncomeBDT: incomePrice
          ? {
              low: Math.round(lowKg * incomePrice.low),
              high: Math.round(highKg * incomePrice.high),
              note:
                'Indicative only: yield band \u00d7 dated board price band. ' +
                'Not a guaranteed income.',
            }
          : null,
      };
    }),
    incomePrice,
  };
}


/* ------------------------------------------------------------------ */
/* marketplace_listings                                                */
/* ------------------------------------------------------------------ */

async function queryMarketplaceListings(input: {
  district?: string;
  type?: 'dealer' | 'sale' | 'equipment';
  limit: number;
}): Promise<PublicMarketplaceListing[]> {
  if (mongoose.connection.readyState !== 1) return [];
  const filter: Record<string, unknown> = { status: { $in: ['approved', 'active'] } };
  if (input.district?.trim()) {
    filter.district = new RegExp(`^${input.district.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
  }
  if (input.type) filter.type = input.type;
  const docs = await MarketplaceListing.find(filter)
    .sort({ createdAt: -1 })
    .limit(input.limit)
    .select('type title crop district upazila priceBDT unit quantity description createdAt')
    .lean();
  return docs.map((d) => ({
    id: String(d._id),
    type: d.type,
    title: d.title,
    crop: d.crop,
    district: d.district,
    upazila: d.upazila,
    priceBDT: d.priceBDT,
    unit: d.unit,
    quantity: d.quantity,
    description: d.description,
    createdAt: d.createdAt ? new Date(d.createdAt).toISOString() : undefined,
  }));
}

export async function marketplaceListingsTool(
  input: { district?: string; type?: 'dealer' | 'sale' | 'equipment'; limit?: number },
  deps: McpToolDeps = {},
) {
  const limit = Math.min(Math.max(input.limit ?? 20, 1), 50);
  const fetchListings = deps.listMarketplaceListings ?? queryMarketplaceListings;
  const listings = await fetchListings({ district: input.district, type: input.type, limit });
  return {
    source: 'AgroMind marketplace (user-posted listings, admin-approved)',
    limits:
      'User-posted listings only; prices are asking prices set by posters, ' +
      'not verified market prices. No contact details or owner data are ' +
      'exposed. An empty list means no approved listings match — nothing ' +
      'has been invented.',
    district: input.district ?? null,
    type: input.type ?? null,
    count: listings.length,
    listings: listings.slice(0, limit),
  };
}

/* ------------------------------------------------------------------ */
/* Registration                                                        */
/* ------------------------------------------------------------------ */

export function registerAgroMindTools(server: McpServer, deps: McpToolDeps = {}): void {
  server.registerTool(
    'crop_recommendations',
    {
      title: 'Crop recommendations by district and season (Bangladesh)',
      description:
        'Recommended crops for a Bangladesh district and season ' +
        '(kharif1 = Mar\u2013Jun, kharif2 = Jul\u2013Oct, rabi = Nov\u2013Feb; ' +
        'defaults to the current season), with typical transplant/harvest ' +
        'months. Provenance: district+season lookup built from the public ' +
        'SPAS-Dataset-BD dataset (64 districts) — the same lookup the ' +
        'AgroMind website serves; live weather is deliberately not fed ' +
        'into the trained model. Limit: within a season the list is the ' +
        'same or nearly the same for all districts in the source dataset.',
      inputSchema: {
        district: z
          .string()
          .min(1)
          .describe('Bangladesh district name in English, e.g. "Dhaka", "Rajshahi"'),
        season: z
          .enum(SEASON_KEYS as [SeasonKey, ...SeasonKey[]])
          .optional()
          .describe('Season key; omit to use the current season'),
      },
      annotations: { ...READ_ONLY, openWorldHint: false },
    },
    async (input) => {
      try {
        return jsonResult(cropRecommendationsTool(input));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'market_prices',
    {
      title: 'Bangladesh crop market prices (dated government-board snapshot)',
      description:
        'Crop market prices in Bangladesh. IMPORTANT: this is a DATED ' +
        'SNAPSHOT of DAM/TCB government-board prices (retrieved ' +
        `${MARKET_SNAPSHOT_RETRIEVED_AT}), NOT live prices — Bangladesh ` +
        'publishes no official live price API. Every price carries its ' +
        'price date, unit, market and level (retail/wholesale); crops ' +
        'with no published board price return latestPrice: null. Omit ' +
        '"crop" to list all crops, or pass a crop key (e.g. "rice", ' +
        '"potato", "onion") for stamped price entries, dated price ' +
        'history and the flagged isEstimate 2\u20133 month indicative band.',
      inputSchema: {
        crop: z
          .string()
          .optional()
          .describe('Optional market crop key, e.g. "rice", "potato", "lentil"'),
      },
      annotations: { ...READ_ONLY, openWorldHint: false },
    },
    async (input) => {
      try {
        return jsonResult(marketPricesTool(input));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'weather_forecast',
    {
      title: '7-day weather forecast for a Bangladesh district (Open-Meteo)',
      description:
        '7-day weather FORECAST for a Bangladesh district centroid from ' +
        'Open-Meteo: daily precipitation (mm), precipitation probability ' +
        '(%), max/min temperature (\u00b0C) and max wind speed (km/h), ' +
        'Asia/Dhaka dates. This is a model forecast of the coming days, ' +
        'separate from AgroMind\u2019s NASA POWER observed-data pipeline. ' +
        'Values are verbatim from Open-Meteo (nulls stay null); if the ' +
        'upstream cannot be reached the tool errors honestly instead of ' +
        'inventing a forecast.',
      inputSchema: {
        district: z
          .string()
          .min(1)
          .describe('Bangladesh district name (English or Bangla), e.g. "Dhaka"'),
      },
      annotations: { ...READ_ONLY, openWorldHint: true },
    },
    async (input) => {
      try {
        return jsonResult(await weatherForecastTool(input, deps));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'pest_risks',
    {
      title: 'Pest, disease and weather risks for a crop (Bangladesh)',
      description:
        'Major pests/diseases of a crop in Bangladesh, the crop age/stage ' +
        'window in which each typically attacks (English + Bangla), and ' +
        'the crop\u2019s weather risks. Provenance: compiled crop-protection ' +
        'awareness reference following DAE / BRRI / BARI field guidance. ' +
        'AWARENESS ONLY — contains no pesticide names or doses; control ' +
        'decisions belong with the local agriculture officer.',
      inputSchema: {
        crop: z.string().min(1).describe('Crop key or name, e.g. "rice", "potato", "tomato"'),
      },
      annotations: { ...READ_ONLY, openWorldHint: false },
    },
    async (input) => {
      try {
        return jsonResult(pestRisksTool(input));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'yield_estimate',
    {
      title: 'Expected crop yield estimate (BBS national average)',
      description:
        'Expected yield for a crop from verified Bangladesh Bureau of ' +
        'Statistics (BBS) Yearbook of Agricultural Statistics-2025 ' +
        `Table 2.1.1 average yields (${YIELD_SOURCE_YEAR}, kg/acre), ` +
        `scaled by acres with an indicative \u00b1${YIELD_BAND_PERCENT}% ` +
        'band. This is an ESTIMATE from a national average, not a ' +
        'forecast for a specific field. Expected income is included only ' +
        'where a dated government-board price exists for the same ' +
        'produce form. Crops without a verified figure (e.g. paddy) ' +
        'return available: false rather than a guess.',
      inputSchema: {
        crop: z.string().min(1).describe('Market crop key, e.g. "rice", "potato", "maize"'),
        acres: z
          .number()
          .positive()
          .max(100000)
          .optional()
          .describe('Land area in acres (default 1)'),
        variant: z
          .string()
          .optional()
          .describe('Optional variant key, e.g. "boro", "aman", "aus" for rice'),
      },
      annotations: { ...READ_ONLY, openWorldHint: false },
    },
    async (input) => {
      try {
        return jsonResult(yieldEstimateTool(input));
      } catch (error) {
        return errorResult(error);
      }
    },
  );
  server.registerTool(
    'marketplace_listings',
    {
      title: 'AgroMind marketplace listings (dealers, crops for sale, equipment)',
      description:
        'Public approved AgroMind marketplace listings: verified dealers, ' +
        'crops for sale and equipment rental, optionally filtered by ' +
        'district and type. Read-only; public fields only (no contact or ' +
        'owner data). Prices are posters\u2019 asking prices, not verified ' +
        'market prices. Empty result means no approved listings match.',
      inputSchema: {
        district: z.string().optional().describe('Optional district name, e.g. "Bogura"'),
        type: z
          .enum(['dealer', 'sale', 'equipment'])
          .optional()
          .describe('Optional listing type'),
        limit: z.number().int().min(1).max(50).optional().describe('Max listings (default 20)'),
      },
      annotations: { ...READ_ONLY, openWorldHint: false },
    },
    async (input) => {
      try {
        return jsonResult(await marketplaceListingsTool(input, deps));
      } catch (error) {
        return errorResult(error);
      }
    },
  );
}
