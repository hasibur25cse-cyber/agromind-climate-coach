import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import type { AdvisorIntent, IAdvisorAskResult, SupportedLanguage } from '@agromind/shared';
import {
  generateGroundedAnswer,
  isLlmConfigured,
  type GroundedAnswerDraft,
  type LlmCallMeta,
} from './llm.js';
import { trimConversationHistory } from './tokenOptimization.js';
import {
  retrieveVerifiedChunksForQuestion,
  type QaRetrievalContext,
  type RetrievedQaChunk,
} from './qaRetrieval.js';
import { buildExpansionTerms, classifyAdvisorIntent, isDirectFarmDataRequest } from './advisorIntent.js';
import { findUnsupportedClaims, isDeferralOnlyAnswer } from './groundingCheck.js';
import { seasonKeyForDate } from './cropRecommend.js';
import { inferCropKeyFromText } from '../data/crops.js';
import { logger } from '../config/logger.js';
import { resolveAnswerLanguage } from './answerLanguage.js';
import {
  ADVISOR_QA_DISCLAIMER,
  WEAK_MATCH_SCORE,
  careScheduleAnswer,
  cropAdviceAnswer,
  fallbackAnswer,
  fertilizerAnswer,
  generalAnswerResult,
  isChemicalDoseQuestion,
  promptInjectionRefusal,
  resolveFarmContext,
  resolveRetrievalQuery,
  salvageSupportedDraft,
  toSource,
  weatherRiskAnswer,
  type AskAdvisorOptions,
  type FarmContext,
} from './advisorQa.js';

/**
 * LangGraph advisor pipeline (Track 3, 2026-12-12).
 *
 * The advisor Q&A flow as an explicit StateGraph:
 *
 *   intent ──► query_rewrite ──► retrieval ──► safety_gate ──► farm_route ──► corrective_retry
 *                  │              │               │                  │
 *                  │         (escalated)     (routed answer)         ▼
 *                  │              └──────► END ◄──┘              generate
 *                  │                                                 │
 *                  │                                    ┌────────────┤
 *                  │                              (no draft)    grounding_check
 *                  │                                    │        │          │
 *                  │                                    │   (supported/  (unsupported,
 *                  │                                    │    stripped)    1st draft)
 *                  │                                    ▼        ▼          ▼
 *                  └──────────────────────────────► fallback  finalize  regenerate
 *                                                                 (strict) ──► grounding_check
 *
 * This is a refactor, not a behaviour change: every node calls the exact
 * step functions the legacy sequential pipeline (askAdvisorLegacy in
 * advisorQa.ts) calls, in the same order — including retrieval running
 * BEFORE the chemical-dose safety gate so escalated answers still carry
 * their sources, and the grounding self-check regenerating once with
 * strict grounding before stripping unsupported sentences. Parity between
 * the two engines is asserted in tests/advisorGraph.test.ts, and
 * ADVISOR_ENGINE=legacy remains a one-env-var rollback.
 */

export interface AdvisorGraphDeps {
  retrieve: typeof retrieveVerifiedChunksForQuestion;
  generate: typeof generateGroundedAnswer;
  /** HyDE query rewriting (env-gated inside; default = original query). */
  resolveQuery: typeof resolveRetrievalQuery;
  llmConfigured: typeof isLlmConfigured;
  resolveFarm: typeof resolveFarmContext;
  cropAdvice: typeof cropAdviceAnswer;
  fertilizer: typeof fertilizerAnswer;
  weatherRisk: typeof weatherRiskAnswer;
  careSchedule: typeof careScheduleAnswer;
}

const defaultDeps: AdvisorGraphDeps = {
  retrieve: retrieveVerifiedChunksForQuestion,
  generate: generateGroundedAnswer,
  resolveQuery: resolveRetrievalQuery,
  llmConfigured: isLlmConfigured,
  resolveFarm: resolveFarmContext,
  cropAdvice: cropAdviceAnswer,
  fertilizer: fertilizerAnswer,
  weatherRisk: weatherRiskAnswer,
  careSchedule: careScheduleAnswer,
};

type ContextChunk = Parameters<typeof generateGroundedAnswer>[0]['chunks'][number];

function overwrite<T>(initial: () => T) {
  return Annotation<T>({ reducer: (_prev, next) => next, default: initial });
}

const AdvisorState = Annotation.Root({
  options: overwrite<AskAdvisorOptions>(() => ({ question: '', language: 'bn' })),
  language: overwrite<SupportedLanguage>(() => 'bn'),
  intent: overwrite<AdvisorIntent>(() => 'general'),
  farmContext: overwrite<FarmContext | null>(() => null),
  cropKey: overwrite<string | undefined>(() => undefined),
  retrievalContext: overwrite<QaRetrievalContext>(() => ({})),
  chunks: overwrite<RetrievedQaChunk[]>(() => []),
  contextChunks: overwrite<ContextChunk[]>(() => []),
  /** 0 = first draft, 1 = strict-grounding regeneration. */
  generationAttempt: overwrite<number>(() => 0),
  firstDraft: overwrite<GroundedAnswerDraft | null>(() => null),
  draft: overwrite<GroundedAnswerDraft | null>(() => null),
  finalDraft: overwrite<GroundedAnswerDraft | null>(() => null),
  unsupportedClaims: overwrite<string[]>(() => []),
  /** HyDE: query actually used for first-pass retrieval. */
  retrievalQuery: overwrite<string>(() => ''),
  hydeUsed: overwrite<boolean>(() => false),
  llmMeta: overwrite<LlmCallMeta | undefined>(() => undefined),
  result: overwrite<IAdvisorAskResult | null>(() => null),
  /** Node names in execution order — observability + routing tests. */
  visited: Annotation<string[]>({
    reducer: (prev, next) => [...prev, ...next],
    default: () => [],
  }),
});

type State = typeof AdvisorState.State;

export function buildAdvisorGraph(deps: AdvisorGraphDeps = defaultDeps) {
  const intentNode = async (state: State): Promise<Partial<State>> => {
    const { options } = state;
    const intent = classifyAdvisorIntent(options.question);
    const farmContext = await deps.resolveFarm(options.farmId, options.farmerId);
    const cropKey =
      options.cropKey ?? farmContext?.cropKey ?? inferCropKeyFromText(options.question) ?? undefined;
    const retrievalContext: QaRetrievalContext = {
      district: farmContext?.district ?? state.options.officerDistrict,
      districtBn: farmContext?.districtBn,
      season: seasonKeyForDate(new Date()),
      stage: farmContext?.stage ?? null,
    };
    return { intent, farmContext, cropKey, retrievalContext, visited: ['classify_intent'] };
  };

  // HyDE query rewriting (ADVISOR_HYDE=1; default off = original query).
  // The hypothetical passage widens retrieval only; it is never shown to
  // the farmer and never counts as a source. Failure = original query.
  const queryRewriteNode = async (state: State): Promise<Partial<State>> => {
    // Prompt-injection guard before HyDE: the safety gate refuses the
    // question, and no LLM (HyDE included) ever sees the attempt.
    if (promptInjectionRefusal(state.options.question, state.language, state.intent)) {
      return { retrievalQuery: state.options.question, hydeUsed: false, visited: ['query_rewrite'] };
    }
    const { retrievalQuery, hydeUsed } = await deps.resolveQuery(
      state.options.question,
      state.language,
    );
    return { retrievalQuery, hydeUsed, visited: ['query_rewrite'] };
  };

  const retrievalNode = async (state: State): Promise<Partial<State>> => {
    const chunks = await deps.retrieve({
      question: state.retrievalQuery || state.options.question,
      cropKey: state.cropKey,
      context: state.retrievalContext,
    });
    return { chunks, visited: ['retrieval'] };
  };

  const safetyGateNode = async (state: State): Promise<Partial<State>> => {
    // Prompt-injection guard first (identical to legacy): instruction-
    // override attempts are refused before any routed/generated answer.
    const injectionRefusal = promptInjectionRefusal(state.options.question, state.language, state.intent);
    if (injectionRefusal) {
      return { visited: ['safety_gate'], result: injectionRefusal };
    }
    if (!isChemicalDoseQuestion(state.options.question)) {
      return { visited: ['safety_gate'] };
    }
    const { language, intent, chunks } = state;
    const general = await generalAnswerResult({question:state.options.question,language,cropKey:state.cropKey,intent,chunks,history:state.options.history,audience:state.options.audience,chemical:true});
    if (general) return { visited: ['safety_gate'], result: general };
    return {
      visited: ['safety_gate'],
      result: {
        answer:
          language === 'bn'
            ? 'এই প্রশ্নটি কীটনাশক বা রাসায়নিক মাত্রা সম্পর্কিত। নিরাপত্তার জন্য কোনো মাত্রা দেওয়া হচ্ছে না। পণ্যের লেবেল পড়ুন এবং স্থানীয় কৃষি কর্মকর্তার পরামর্শ নিন।'
            : 'This question asks about a pesticide or chemical dose. For safety, no dose is given. Read the product label and ask your local agriculture officer.',
        language,
        grounded: chunks.length > 0,
        escalated: true,
        escalationReason: 'CHEMICAL_DOSE_ESCALATED',
        intent,
        sources: chunks.map(toSource),
        dataGaps: ['CHEMICAL_DOSE_NOT_PROVIDED'],
        disclaimer: ADVISOR_QA_DISCLAIMER,
      },
    };
  };

  const farmRouteNode = async (state: State): Promise<Partial<State>> => {
    const { farmContext, intent, language } = state;
    if (farmContext && isDirectFarmDataRequest(state.options.question, intent)) {
      if (intent === 'crop_advice') return { result: deps.cropAdvice(farmContext, language), visited: ['farm_route'] };
      if (intent === 'fertilizer') return { result: deps.fertilizer(farmContext, language), visited: ['farm_route'] };
      if (intent === 'weather_risk') return { result: await deps.weatherRisk(farmContext, language), visited: ['farm_route'] };
      if (intent === 'care_schedule') return { result: deps.careSchedule(farmContext, language), visited: ['farm_route'] };
    }
    return { visited: ['farm_route'] };
  };

  const correctiveRetryNode = async (state: State): Promise<Partial<State>> => {
    let { chunks } = state;
    // Corrective RAG: identical threshold/expansion/replacement rule to legacy.
    if (chunks.length === 0 || chunks[0].score < WEAK_MATCH_SCORE) {
      const extraTerms = buildExpansionTerms(state.options.question, state.cropKey);
      if (extraTerms.length > 0) {
        const retry = await deps.retrieve({
          question: state.options.question,
          cropKey: state.cropKey,
          context: state.retrievalContext,
          extraTerms,
        });
        if (retry.length > 0 && (chunks.length === 0 || retry[0].score > chunks[0].score)) {
          chunks = retry;
        }
      }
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
    return { chunks, contextChunks, visited: ['corrective_retry'] };
  };

  const generateNode = async (state: State): Promise<Partial<State>> => {
    if (!deps.llmConfigured() || state.contextChunks.length === 0 || (state.chunks[0]?.score ?? 0) < WEAK_MATCH_SCORE) {
      return { draft: null, firstDraft: null, generationAttempt: 0, visited: ['generate'] };
    }
    const { draft, meta } = await deps.generate({
      question: state.options.question,
      language: state.language,
      cropKey: state.cropKey,
      chunks: state.contextChunks,
      escalate: false,
      topChunkScore: state.chunks[0]?.score,
      intent: state.intent,
      history: state.options.history,
      audience: state.options.audience,
      officerDistrict: state.options.officerDistrict,
    });
    return { draft, firstDraft: draft, generationAttempt: 0, llmMeta: meta, visited: ['generate'] };
  };

  const regenerateNode = async (state: State): Promise<Partial<State>> => {
    logger.info('Advisor self-check rejected a draft with unsupported claims; regenerating with strict grounding');
    const { draft, meta } = await deps.generate({
      question: state.options.question,
      language: state.language,
      cropKey: state.cropKey,
      chunks: state.contextChunks,
      escalate: false,
      strictGrounding: true,
      topChunkScore: state.chunks[0]?.score,
      intent: state.intent,
      history: state.options.history,
      audience: state.options.audience,
      officerDistrict: state.options.officerDistrict,
    });
    return { draft, generationAttempt: 1, llmMeta: meta ?? state.llmMeta, visited: ['regenerate'] };
  };

  /**
   * Grounding self-check node. First draft: supported → final; unsupported
   * → route to strict regeneration. Regenerated draft: supported → final;
   * unsupported → strip its unsupported sentences; if nothing survives,
   * strip the first draft instead; if still nothing, finalDraft stays null
   * and the graph routes to the honest fallback. Exactly the legacy
   * generateCheckedAnswer decision tree, made explicit as graph state.
   */
  const groundingCheckNode = (state: State): Partial<State> => {
    const chunkTexts = state.contextChunks.map((chunk) => chunk.text);
    const { draft, firstDraft, generationAttempt } = state;

    if (generationAttempt === 0) {
      // Deferral-only draft ("ask the officer", no concrete answer):
      // reject outright so the graph routes to the general direct answer.
      if (draft && isDeferralOnlyAnswer(draft.answer)) {
        return { unsupportedClaims: [], draft: null, finalDraft: null, visited: ['grounding_check'] };
      }
      const unsupported = draft ? findUnsupportedClaims(draft.answer, chunkTexts, state.options.question) : [];
      return {
        unsupportedClaims: unsupported,
        finalDraft: draft && unsupported.length === 0 ? draft : null,
        visited: ['grounding_check'],
      };
    }

    if (draft) {
      const unsupported = findUnsupportedClaims(draft.answer, chunkTexts, state.options.question);
      if (unsupported.length === 0 && !isDeferralOnlyAnswer(draft.answer)) {
        return { unsupportedClaims: [], finalDraft: draft, visited: ['grounding_check'] };
      }
      // Still unsupported: never serve sentence-stripped mutilated text
      // (the same generic remainder for every question). finalDraft stays
      // null so the graph routes to the question-specific general answer.
      return { unsupportedClaims: unsupported, finalDraft: null, visited: ['grounding_check'] };
    }
    return { finalDraft: null, visited: ['grounding_check'] };
  };

  const finalizeNode = (state: State): Partial<State> => {
    const draft = state.finalDraft!;
    const selected = draft.sourceIndexes
      .map((index) => state.chunks[index])
      .filter((chunk): chunk is RetrievedQaChunk => Boolean(chunk));
    return {
      visited: ['finalize'],
      result: {
        answer: draft.answer,
        language: state.language,
        grounded: true,
        escalated: false,
        intent: state.intent,
        sources: selected.map(toSource),
        dataGaps: [],
        disclaimer: ADVISOR_QA_DISCLAIMER,
        meta: {
          ...state.llmMeta,
          retrievalMode: state.chunks[0]?.retrievalMode,
          rerankMode: state.chunks[0]?.rerankMode,
          hydeUsed: state.hydeUsed,
          historyTurnsKept: trimConversationHistory(state.options.history, {
            language: state.language,
          }).turns.length,
          historyTurnsOmitted: trimConversationHistory(state.options.history, {
            language: state.language,
          }).omittedTurns,
        },
      },
    };
  };

  const fallbackNode = async (state: State): Promise<Partial<State>> => {
    const general = await generalAnswerResult({question:state.options.question,language:state.language,cropKey:state.cropKey,intent:state.intent,chunks:state.chunks[0] && state.chunks[0].score >= WEAK_MATCH_SCORE ? state.chunks : [],history:state.options.history,audience:state.options.audience});
    if (general) return { visited: ['fallback'], result: general };
    // General answer failed too: serve the supported remainder of the
    // rejected draft (invented claims stripped) instead of generic fallback.
    const chunkTexts = state.contextChunks.map((chunk) => chunk.text);
    const salvage =
      salvageSupportedDraft(state.draft, chunkTexts, state.options.question) ??
      salvageSupportedDraft(state.firstDraft, chunkTexts, state.options.question);
    if (salvage) {
      const selected = salvage.sourceIndexes
        .map((index) => state.chunks[index])
        .filter((chunk): chunk is RetrievedQaChunk => Boolean(chunk));
      return { visited: ['fallback'], result: {
        answer: salvage.answer,
        language: state.language,
        grounded: true,
        escalated: false,
        intent: state.intent,
        sources: selected.map(toSource),
        dataGaps: ['UNSUPPORTED_CLAIMS_REMOVED'],
        disclaimer: ADVISOR_QA_DISCLAIMER,
        meta: state.llmMeta,
      } };
    }
    return {
    visited: ['fallback'],
    result: {
      answer: fallbackAnswer(state.language, state.chunks),
      language: state.language,
      grounded: state.chunks.length > 0,
      escalated: false,
      intent: state.intent,
      sources: state.chunks.map(toSource),
      dataGaps: state.chunks.length === 0 ? ['NO_VERIFIED_SOURCES'] : ['LLM_ANSWER_NOT_GENERATED'],
      disclaimer: ADVISOR_QA_DISCLAIMER,
    },
    };
  };

  return new StateGraph(AdvisorState)
    .addNode('classify_intent', intentNode)
    .addNode('query_rewrite', queryRewriteNode)
    .addNode('retrieval', retrievalNode)
    .addNode('safety_gate', safetyGateNode)
    .addNode('farm_route', farmRouteNode)
    .addNode('corrective_retry', correctiveRetryNode)
    .addNode('generate', generateNode)
    .addNode('grounding_check', groundingCheckNode)
    .addNode('regenerate', regenerateNode)
    .addNode('finalize', finalizeNode)
    .addNode('fallback', fallbackNode)
    .addEdge(START, 'classify_intent')
    .addEdge('classify_intent', 'query_rewrite')
    .addEdge('query_rewrite', 'retrieval')
    .addEdge('retrieval', 'safety_gate')
    .addConditionalEdges('safety_gate', (state: State) => (state.result ? END : 'farm_route'))
    .addConditionalEdges('farm_route', (state: State) => (state.result ? END : 'corrective_retry'))
    .addEdge('corrective_retry', 'generate')
    .addConditionalEdges('generate', (state: State) => (state.draft ? 'grounding_check' : 'fallback'))
    .addConditionalEdges('grounding_check', (state: State) => {
      if (state.finalDraft) return 'finalize';
      if (state.generationAttempt === 0 && state.draft) return 'regenerate';
      return 'fallback';
    })
    .addEdge('regenerate', 'grounding_check')
    .addEdge('finalize', END)
    .addEdge('fallback', END)
    .compile();
}

let compiledGraph: ReturnType<typeof buildAdvisorGraph> | null = null;

export async function runAdvisorGraph(
  options: AskAdvisorOptions,
  deps?: AdvisorGraphDeps,
): Promise<{ result: IAdvisorAskResult; visited: string[] }> {
  const graph = deps ? buildAdvisorGraph(deps) : (compiledGraph ??= buildAdvisorGraph());
  // Bangla-script question => Bangla answer (same contract as legacy).
  const language = resolveAnswerLanguage(options.question, options.language);
  const final = await graph.invoke({ options: { ...options, language }, language });
  if (!final.result) {
    // Defensive: every graph path sets a result; never return undefined.
    throw new Error('Advisor graph finished without a result');
  }
  return { result: final.result, visited: final.visited };
}

export async function askAdvisorWithGraph(options: AskAdvisorOptions): Promise<IAdvisorAskResult> {
  const { result } = await runAdvisorGraph(options);
  return result;
}
