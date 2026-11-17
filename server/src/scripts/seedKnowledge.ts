import { connectDB, disconnectDB } from '../config/db.js';
import { logger } from '../config/logger.js';
import { KnowledgeSource } from '../models/KnowledgeSource.js';
import { KnowledgeChunk } from '../models/KnowledgeChunk.js';
import { KNOWLEDGE_RETRIEVED_AT, SEED_CHUNKS, SEED_SOURCES } from '../data/knowledgeSeed.js';

async function seedKnowledge(): Promise<void> {
  try {
    await connectDB();

    await KnowledgeChunk.syncIndexes();

    const sourceIds = new Map<string, string>();
    let sourcesCreated = 0;
    let sourcesUpdated = 0;

    for (const source of SEED_SOURCES) {
      const existing = await KnowledgeSource.findOne({ url: source.url });
      if (existing) {
        existing.title = source.title;
        existing.publisher = source.publisher;
        existing.license = source.license;
        existing.language = source.language;
        existing.status = 'verified';
        existing.retrievedAt = new Date(KNOWLEDGE_RETRIEVED_AT);
        await existing.save();
        sourceIds.set(source.key, existing.id);
        sourcesUpdated += 1;
      } else {
        const created = await KnowledgeSource.create({
          title: source.title,
          publisher: source.publisher,
          url: source.url,
          license: source.license,
          language: source.language,
          status: 'verified',
          retrievedAt: new Date(KNOWLEDGE_RETRIEVED_AT),
        });
        sourceIds.set(source.key, created.id);
        sourcesCreated += 1;
      }
    }

    let chunksCreated = 0;
    let chunksUpdated = 0;

    for (const chunk of SEED_CHUNKS) {
      const sourceId = sourceIds.get(chunk.sourceKey);
      if (!sourceId) {
        throw new Error(`Seed source not found for key: ${chunk.sourceKey}`);
      }

      const existing = await KnowledgeChunk.findOne({ source: sourceId, text: chunk.text });
      if (existing) {
        existing.topic = chunk.topic;
        existing.riskTypes = chunk.riskTypes;
        existing.crop = chunk.crop ?? 'rice';
        existing.language = chunk.language ?? 'bn';
        existing.status = chunk.status ?? 'verified';
        existing.tags = chunk.tags;
        existing.metadata = chunk.metadata;
        if (chunk.cropStage) existing.cropStage = chunk.cropStage;
        else existing.cropStage = undefined;
        await existing.save();
        chunksUpdated += 1;
      } else {
        await KnowledgeChunk.create({
          source: sourceId,
          text: chunk.text,
          language: chunk.language ?? 'bn',
          crop: chunk.crop ?? 'rice',
          topic: chunk.topic,
          riskTypes: chunk.riskTypes,
          cropStage: chunk.cropStage,
          status: chunk.status ?? 'verified',
          tags: chunk.tags,
          metadata: chunk.metadata,
        });
        chunksCreated += 1;
      }
    }

    const [sourceTotal, chunkTotal] = await Promise.all([
      KnowledgeSource.countDocuments({ status: 'verified' }),
      KnowledgeChunk.countDocuments({ status: 'verified' }),
    ]);

    logger.info(
      {
        sourcesCreated,
        sourcesUpdated,
        chunksCreated,
        chunksUpdated,
        verifiedSourcesInDb: sourceTotal,
        verifiedChunksInDb: chunkTotal,
      },
      'Knowledge base seed complete',
    );
    console.log(
      `Knowledge seed complete: sources created ${sourcesCreated}, updated ${sourcesUpdated}; chunks created ${chunksCreated}, updated ${chunksUpdated}. Verified in DB: ${sourceTotal} sources, ${chunkTotal} chunks.`,
    );

    await disconnectDB();
    process.exit(0);
  } catch (error) {
    logger.error({ error }, 'Failed to seed knowledge base');
    await disconnectDB();
    process.exit(1);
  }
}

seedKnowledge();
