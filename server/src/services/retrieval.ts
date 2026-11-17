import type { CropStage, RiskType } from '@agromind/shared';
import { KnowledgeChunk } from '../models/KnowledgeChunk.js';
import { cropMatches } from '../risk/rules.js';

export interface RetrievedChunk {
  id: string;
  text: string;
  topic: string;
  cropStage: CropStage | null;
  sourceTitle: string;
  publisher: string;
  sourceUrl: string;
}

const MAX_CHUNKS = 6;

export async function retrieveVerifiedChunks(options: {
  cropName: string;
  riskType: RiskType;
  stage: CropStage | null;
  limit?: number;
}): Promise<RetrievedChunk[]> {
  const { cropName, riskType, stage, limit = MAX_CHUNKS } = options;

  if (!cropMatches(cropName)) return [];

  const chunks = await KnowledgeChunk.find({
    status: 'verified',
    riskTypes: riskType,
    crop: { $regex: /rice|paddy|ধান/i },
  })
    .populate('source', 'title publisher url status')
    .lean();

  const eligible = chunks.filter((chunk) => {
    const source = chunk.source as unknown as
      | { title?: string; publisher?: string; url?: string; status?: string }
      | null;
    if (!source || source.status !== 'verified' || !source.url) return false;
    if (chunk.cropStage && chunk.cropStage !== stage) return false;
    return true;
  });

  eligible.sort((a, b) => {
    const aSpecific = Boolean(a.cropStage);
    const bSpecific = Boolean(b.cropStage);
    if (aSpecific !== bSpecific) return aSpecific ? -1 : 1;
    const aTopic = a.topic ?? '';
    const bTopic = b.topic ?? '';
    return aTopic.localeCompare(bTopic);
  });

  return eligible.slice(0, limit).map((chunk) => {
    const source = chunk.source as unknown as {
      title: string;
      publisher: string;
      url: string;
    };
    return {
      id: chunk._id.toString(),
      text: chunk.text,
      topic: chunk.topic,
      cropStage: (chunk.cropStage as CropStage | undefined) ?? null,
      sourceTitle: source.title,
      publisher: source.publisher,
      sourceUrl: source.url,
    };
  });
}
