import { KnowledgeChunk } from '../models/KnowledgeChunk.js';
import { getCropCatalogEntry } from '../data/crops.js';
import { isVectorStoreConfigured, semanticRetrieveChunks } from './vectorStore.js';

export interface RetrievedQaChunk {
  id: string;
  text: string;
  topic: string;
  cropStage: string | null;
  sourceTitle: string;
  publisher: string;
  sourceUrl: string;
  retrievedAt: string;
  score: number;
}

const MAX_CHUNKS = 5;
const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'with', 'is', 'are', 'was', 'were',
  'what', 'how', 'why', 'when', 'where', 'which', 'can', 'should', 'i', 'my', 'we', 'our', 'this',
  'that', 'it', 'do', 'does', 'be', 'if', 'about', 'from', 'at', 'by', 'as', 'please', 'tell', 'me',
  'কি', 'কী', 'কিভাবে', 'কেন', 'কখন', 'কোথায়', 'আমি', 'আমার', 'আমরা', 'এই', 'সেই', 'এবং', 'বা', 'জন্য',
  'করা', 'করব', 'হয়', 'হবে', 'উচিত', 'একটি', 'একটা', 'থেকে', 'সাথে', 'সম্পর্কে', 'বলুন',
]);

function tokenize(text: string): string[] {
  return [
    ...new Set(
      text
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .map((token) => token.trim())
        .filter((token) => token.length >= 2 && !STOPWORDS.has(token)),
    ),
  ];
}

function cropWords(cropKey?: string): string[] {
  if (!cropKey) return [];
  const crop = getCropCatalogEntry(cropKey);
  if (!crop) return [cropKey];
  return [crop.key, ...crop.aliases];
}

/**
 * Contextual RAG (Phase C, Round 2): retrieval is scored against the farm
 * context — district, season and crop growth stage — not just the raw
 * question text. A chunk that matches the farmer's district, the current
 * season, or the crop's actual growth stage outranks a generic text match;
 * a chunk written for a different growth stage is softly demoted.
 */
export interface QaRetrievalContext {
  district?: string;
  districtBn?: string;
  season?: 'kharif1' | 'kharif2' | 'rabi';
  stage?: string | null;
}

const SEASON_WORDS: Record<NonNullable<QaRetrievalContext['season']>, string[]> = {
  kharif1: ['kharif 1', 'kharif-1', 'খরিফ ১', 'aus', 'আউস'],
  kharif2: ['kharif 2', 'kharif-2', 'খরিফ ২', 'aman', 'আমন'],
  rabi: ['rabi', 'রবি', 'boro', 'বোরো', 'winter', 'শীতকাল'],
};

function includesWord(haystack: string, word: string): boolean {
  if (word.length <= 4 && /^[a-z ]+$/.test(word)) {
    return new RegExp(`(^|[^a-z])${word.replace(/[.*+?^${'{}'}()|[\]\\]/g, '\\$&')}([^a-z]|$)`).test(haystack);
  }
  return haystack.includes(word);
}

export function scoreQaChunk(chunk: {
  text: string;
  topic?: string;
  tags?: string[];
  metadata?: Record<string, unknown>;
  crop?: string;
  cropStage?: string | null;
}, terms: string[], cropKey?: string, context?: QaRetrievalContext): number {
  const haystack = `${chunk.text} ${chunk.topic ?? ''} ${(chunk.tags ?? []).join(' ')} ${chunk.crop ?? ''}`.toLowerCase();
  let score = 0;
  for (const term of terms) {
    if (haystack.includes(term)) score += 2;
  }
  if (cropKey) {
    const metadataCrop = typeof chunk.metadata?.cropKey === 'string' ? chunk.metadata.cropKey : null;
    if (metadataCrop === cropKey || chunk.crop === cropKey) score += 4;
    if (cropWords(cropKey).some((word) => haystack.includes(word.toLowerCase()))) score += 1;
  }
  // Contextual RAG boosts: same district, same season, same growth stage.
  if (context?.district) {
    if (haystack.includes(context.district.toLowerCase())) score += 2;
    if (context.districtBn && haystack.includes(context.districtBn)) score += 2;
  }
  if (context?.season) {
    if (SEASON_WORDS[context.season].some((word) => includesWord(haystack, word))) score += 2;
  }
  if (context?.stage && chunk.cropStage) {
    score += chunk.cropStage === context.stage ? 3 : -2;
  }
  return score;
}

export async function retrieveVerifiedChunksForQuestion(options: {
  question: string;
  cropKey?: string;
  limit?: number;
  /** Contextual RAG: farm context used in chunk scoring. */
  context?: QaRetrievalContext;
  /** Corrective RAG: extra terms added by the retry in advisorQa. */
  extraTerms?: string[];
}): Promise<RetrievedQaChunk[]> {
  const extra = (options.extraTerms ?? []).map((term) => term.trim().toLowerCase()).filter(Boolean);
  const terms = [...new Set([...tokenize(options.question), ...extra])];
  if (terms.length === 0) return [];

  // Track 5: semantic (pgvector) retrieval is attempted ONLY when
  // DATABASE_URL and an embedding key are configured. Any failure or a
  // result under the similarity floor returns [] from the vector path
  // and the keyword scoring below runs exactly as before.
  if (isVectorStoreConfigured()) {
    const semantic = await semanticRetrieveChunks(
      extra.length > 0 ? `${options.question} ${extra.join(' ')}` : options.question,
      { cropKey: options.cropKey, stage: options.context?.stage ?? null, limit: options.limit ?? MAX_CHUNKS },
    );
    if (semantic.length > 0) {
      return semantic.map((row) => ({
        id: row.chunkId,
        text: row.text,
        topic: row.topic,
        cropStage: row.cropStage,
        sourceTitle: row.sourceTitle,
        publisher: row.publisher,
        sourceUrl: row.sourceUrl,
        retrievedAt: row.retrievedAt,
        score: row.score,
      }));
    }
  }

  const chunks = await KnowledgeChunk.find({ status: 'verified' })
    .populate('source', 'title publisher url status retrievedAt')
    .lean();

  const scored: RetrievedQaChunk[] = [];

  for (const raw of chunks as unknown as Array<Record<string, unknown>>) {
    const source = raw.source as
      | { title?: string; publisher?: string; url?: string; status?: string; retrievedAt?: Date | string }
      | null;
    if (!source || source.status !== 'verified' || !source.url) continue;

    const record = raw as {
      _id: { toString(): string };
      text?: string;
      topic?: string;
      tags?: string[];
      crop?: string;
      cropStage?: string;
      metadata?: Record<string, unknown>;
    };
    const text = typeof record.text === 'string' ? record.text : '';
    if (!text) continue;

    const score = scoreQaChunk(
      {
        text,
        topic: record.topic,
        tags: record.tags,
        metadata: record.metadata,
        crop: record.crop,
        cropStage: record.cropStage ?? null,
      },
      terms,
      options.cropKey,
      options.context,
    );
    if (score <= 0) continue;

    scored.push({
      id: record._id.toString(),
      text,
      topic: record.topic ?? 'general',
      cropStage: record.cropStage ?? null,
      sourceTitle: source.title ?? 'Verified source',
      publisher: source.publisher ?? '',
      sourceUrl: source.url,
      retrievedAt:
        source.retrievedAt instanceof Date
          ? source.retrievedAt.toISOString()
          : typeof source.retrievedAt === 'string'
            ? source.retrievedAt
            : new Date().toISOString(),
      score,
    });
  }

  scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return scored.slice(0, options.limit ?? MAX_CHUNKS);
}
