import type { IAdvisorAskResult, IAdvisorSource, SupportedLanguage } from '@agromind/shared';
import { generateGroundedAnswer, isLlmConfigured } from './llm.js';
import { retrieveVerifiedChunksForQuestion, type RetrievedQaChunk } from './qaRetrieval.js';

const CHEMICAL_DOSE_PATTERN =
  /pesticide|insecticide|fungicide|herbicide|chemical|spray|dose|dosage|কীটনাশক|ছত্রাকনাশক|আগাছানাশক|রাসায়নিক|মাত্রা|স্প্রে/i;

export const ADVISOR_QA_DISCLAIMER = {
  en: 'This answer is limited to the verified excerpts shown. It is not a pesticide or chemical dose recommendation. Check the product label and ask your local agriculture officer before acting.',
  bn: 'এই উত্তর শুধু দেখানো যাচাইকৃত উদ্ধৃতির মধ্যে সীমাবদ্ধ। এটি কীটনাশক বা রাসায়নিক মাত্রার সুপারিশ নয়। ব্যবস্থা নেওয়ার আগে পণ্যের লেবেল দেখুন এবং স্থানীয় কৃষি কর্মকর্তার পরামর্শ নিন।',
};

function toSource(chunk: RetrievedQaChunk): IAdvisorSource {
  return {
    chunkId: chunk.id,
    title: chunk.sourceTitle,
    publisher: chunk.publisher,
    url: chunk.sourceUrl,
    retrievedAt: chunk.retrievedAt,
    quote: chunk.text,
  };
}

function fallbackAnswer(language: SupportedLanguage, chunks: RetrievedQaChunk[]): string {
  if (chunks.length === 0) {
    return language === 'bn'
      ? 'এই প্রশ্নের জন্য যাচাইকৃত সূত্র পাওয়া যায়নি। অনুগ্রহ করে স্থানীয় কৃষি কর্মকর্তার পরামর্শ নিন।'
      : 'No verified source was found for this question. Please ask your local agriculture officer.';
  }

  const excerpts = chunks
    .slice(0, 2)
    .map((chunk) => `• ${chunk.text} (${chunk.publisher})`)
    .join('\n');

  return language === 'bn'
    ? `স্বয়ংক্রিয় উত্তর তৈরি করা যায়নি। নিচে যাচাইকৃত উদ্ধৃতি দেওয়া হলো; সরাসরি সিদ্ধান্তের আগে স্থানীয় কৃষি কর্মকর্তার সাথে যাচাই করুন।\n${excerpts}`
    : `An automatic answer could not be generated. Below are the verified excerpts; confirm with your local agriculture officer before acting.\n${excerpts}`;
}

export async function askAdvisor(options: {
  question: string;
  language: SupportedLanguage;
  cropKey?: string;
}): Promise<IAdvisorAskResult> {
  const escalated = CHEMICAL_DOSE_PATTERN.test(options.question);
  const chunks = await retrieveVerifiedChunksForQuestion({
    question: options.question,
    cropKey: options.cropKey,
  });

  if (escalated) {
    return {
      answer:
        options.language === 'bn'
          ? 'এই প্রশ্নটি কীটনাশক বা রাসায়নিক মাত্রা সম্পর্কিত। নিরাপত্তার জন্য কোনো মাত্রা দেওয়া হচ্ছে না। পণ্যের লেবেল পড়ুন এবং স্থানীয় কৃষি কর্মকর্তার পরামর্শ নিন।'
          : 'This question asks about a pesticide or chemical dose. For safety, no dose is given. Read the product label and ask your local agriculture officer.',
      language: options.language,
      grounded: chunks.length > 0,
      escalated: true,
      escalationReason: 'CHEMICAL_DOSE_ESCALATED',
      sources: chunks.map(toSource),
      dataGaps: ['CHEMICAL_DOSE_NOT_PROVIDED'],
      disclaimer: ADVISOR_QA_DISCLAIMER,
    };
  }

  const contextChunks = chunks.map((chunk) => ({
    id: chunk.id,
    text: chunk.text,
    topic: chunk.topic,
    cropStage: null,
    sourceTitle: chunk.sourceTitle,
    publisher: chunk.publisher,
    sourceUrl: chunk.sourceUrl,
  }));

  if (isLlmConfigured() && contextChunks.length > 0) {
    const result = await generateGroundedAnswer({
      question: options.question,
      language: options.language,
      cropKey: options.cropKey,
      chunks: contextChunks,
      escalate: false,
    });

    if (result.draft) {
      const selected = result.draft.sourceIndexes
        .map((index) => chunks[index])
        .filter((chunk): chunk is RetrievedQaChunk => Boolean(chunk));
      return {
        answer: result.draft.answer,
        language: options.language,
        grounded: true,
        escalated: false,
        sources: selected.map(toSource),
        dataGaps: [],
        disclaimer: ADVISOR_QA_DISCLAIMER,
      };
    }
  }

  return {
    answer: fallbackAnswer(options.language, chunks),
    language: options.language,
    grounded: chunks.length > 0,
    escalated: false,
    sources: chunks.map(toSource),
    dataGaps: chunks.length === 0 ? ['NO_VERIFIED_SOURCES'] : ['LLM_ANSWER_NOT_GENERATED'],
    disclaimer: ADVISOR_QA_DISCLAIMER,
  };
}
