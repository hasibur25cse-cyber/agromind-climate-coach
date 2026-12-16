import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * LangGraph advisor pipeline (Track 3): graph routing + parity with the
 * legacy sequential pipeline. Both engines run against the SAME mocked
 * retrieval/LLM modules here; the existing advisor.test.ts suite also runs
 * unchanged against the graph because ADVISOR_ENGINE defaults to langgraph.
 */

const mockRetrieve = vi.hoisted(() => vi.fn());
const mockGenerate = vi.hoisted(() => vi.fn());
const mockLlmConfigured = vi.hoisted(() => vi.fn());

vi.mock('../src/services/qaRetrieval.js', () => ({
  retrieveVerifiedChunksForQuestion: mockRetrieve,
}));

vi.mock('../src/services/llm.js', () => ({
  generateGeneralAnswer: vi.fn(async () => ({ answer: null })),
    generateGroundedAnswer: mockGenerate,
  isLlmConfigured: mockLlmConfigured,
  // Round 3 Track A: HyDE generator; null = fall back to original query.
  generateHypotheticalDocument: vi.fn(async () => null),
}));

import { askAdvisorLegacy } from '../src/services/advisorQa.js';
import { runAdvisorGraph } from '../src/services/advisorGraph.js';

const chunk = {
  id: 'chunk-1',
  text: 'Apply 50 kg urea per hectare at tillering stage.',
  topic: 'fertilizer',
  cropStage: null,
  sourceTitle: 'BRRI guidance',
  publisher: 'BRRI',
  sourceUrl: 'https://example.org/brri',
  retrievedAt: '2026-11-10T00:00:00.000Z',
  score: 9,
};

beforeEach(() => {
  mockRetrieve.mockReset();
  mockGenerate.mockReset();
  mockLlmConfigured.mockReset();
  mockLlmConfigured.mockReturnValue(false);
});

describe('LangGraph advisor routing', () => {
  it('escalates chemical-dose questions at the safety gate, keeping sources', async () => {
    mockRetrieve.mockResolvedValue([chunk]);
    const { result, visited } = await runAdvisorGraph({
      question: 'What is the correct pesticide dose for rice?',
      language: 'en',
    });
    expect(visited).toEqual(['classify_intent', 'query_rewrite', 'retrieval', 'safety_gate']);
    expect(result.escalated).toBe(true);
    expect(result.escalationReason).toBe('CHEMICAL_DOSE_ESCALATED');
    expect(result.sources[0].chunkId).toBe('chunk-1');
    expect(mockGenerate).not.toHaveBeenCalled();
  });

  it('falls back honestly when no verified chunk and no LLM', async () => {
    mockRetrieve.mockResolvedValue([]);
    const { result, visited } = await runAdvisorGraph({
      question: 'How should I manage standing water?',
      language: 'en',
    });
    expect(visited).toEqual([
      'classify_intent',
      'query_rewrite',
      'retrieval',
      'safety_gate',
      'farm_route',
      'corrective_retry',
      'generate',
      'fallback',
    ]);
    expect(result.grounded).toBe(false);
    expect(result.dataGaps).toContain('NO_VERIFIED_SOURCES');
  });

  it('corrective retry: weak first pass is retried with expansion terms', async () => {
    mockRetrieve.mockResolvedValueOnce([]).mockResolvedValue([chunk]);
    const { result, visited } = await runAdvisorGraph({
      question: 'ধান গাছের রোগ হলে কী করব?',
      language: 'bn',
    });
    expect(mockRetrieve).toHaveBeenCalledTimes(2);
    const retryOptions = mockRetrieve.mock.calls[1][0] as { extraTerms?: string[] };
    expect(retryOptions.extraTerms).toEqual(expect.arrayContaining(['paddy', 'ধান']));
    expect(visited).toContain('corrective_retry');
    expect(result.grounded).toBe(true);
    expect(result.sources[0].chunkId).toBe('chunk-1');
  });

  it('grounding self-check: supported draft finalizes without regeneration', async () => {
    mockRetrieve.mockResolvedValue([chunk]);
    mockLlmConfigured.mockReturnValue(true);
    mockGenerate.mockResolvedValue({
      draft: { answer: 'Apply 50 kg urea per hectare.', sourceIndexes: [0] },
      failureReason: null,
    });
    const { result, visited } = await runAdvisorGraph({
      question: 'How much urea for rice?',
      language: 'en',
    });
    expect(visited).toEqual([
      'classify_intent',
      'query_rewrite',
      'retrieval',
      'safety_gate',
      'farm_route',
      'corrective_retry',
      'generate',
      'grounding_check',
      'finalize',
    ]);
    expect(mockGenerate).toHaveBeenCalledTimes(1);
    expect(result.answer).toBe('Apply 50 kg urea per hectare.');
    expect(result.grounded).toBe(true);
  });

  it('grounding self-check: unsupported draft regenerates with strict grounding', async () => {
    mockRetrieve.mockResolvedValue([chunk]);
    mockLlmConfigured.mockReturnValue(true);
    mockGenerate
      .mockResolvedValueOnce({
        draft: { answer: 'Apply 999 kg urea per hectare.', sourceIndexes: [0] },
        failureReason: null,
      })
      .mockResolvedValueOnce({
        draft: { answer: 'Apply 50 kg urea per hectare.', sourceIndexes: [0] },
        failureReason: null,
      });
    const { result, visited } = await runAdvisorGraph({
      question: 'How much urea for rice?',
      language: 'en',
    });
    expect(visited).toEqual([
      'classify_intent',
      'query_rewrite',
      'retrieval',
      'safety_gate',
      'farm_route',
      'corrective_retry',
      'generate',
      'grounding_check',
      'regenerate',
      'grounding_check',
      'finalize',
    ]);
    expect(mockGenerate).toHaveBeenCalledTimes(2);
    expect(mockGenerate.mock.calls[1][0]).toEqual(
      expect.objectContaining({ strictGrounding: true }),
    );
    expect(result.answer).toBe('Apply 50 kg urea per hectare.');
    expect(result.answer).not.toContain('999');
  });

  it('grounding self-check: still-unsupported draft never served, no excerpt dump', async () => {
    mockRetrieve.mockResolvedValue([chunk]);
    mockLlmConfigured.mockReturnValue(true);
    const bad = {
      draft: {
        answer: 'Apply 50 kg urea per hectare. Also spray 777 ml malathion.',
        sourceIndexes: [0],
      },
      failureReason: null,
    };
    mockGenerate.mockResolvedValue(bad);
    const { result, visited } = await runAdvisorGraph({
      question: 'How much urea for rice?',
      language: 'en',
    });
    expect(visited).toContain('regenerate');
    expect(result.answer).not.toContain(chunk.text);
    expect(result.answer).not.toContain('777');
    expect(result.answer).not.toContain('malathion');
  });
});

describe('LangGraph vs legacy parity', () => {
  const cases: Array<{
    name: string;
    question: string;
    setup: () => void;
  }> = [
    {
      name: 'no verified sources',
      question: 'How should I manage standing water?',
      setup: () => mockRetrieve.mockResolvedValue([]),
    },
    {
      name: 'chemical dose escalation',
      question: 'What is the correct pesticide dose for rice?',
      setup: () => mockRetrieve.mockResolvedValue([chunk]),
    },
    {
      name: 'chunk fallback without LLM',
      question: 'How should I manage standing water?',
      setup: () => mockRetrieve.mockResolvedValue([chunk]),
    },
    {
      name: 'supported LLM draft',
      question: 'How much urea for rice?',
      setup: () => {
        mockRetrieve.mockResolvedValue([chunk]);
        mockLlmConfigured.mockReturnValue(true);
        mockGenerate.mockResolvedValue({
          draft: { answer: 'Apply 50 kg urea per hectare.', sourceIndexes: [0] },
          failureReason: null,
        });
      },
    },
    {
      name: 'unsupported draft then strict regeneration',
      question: 'How much urea for rice?',
      setup: () => {
        mockRetrieve.mockResolvedValue([chunk]);
        mockLlmConfigured.mockReturnValue(true);
        mockGenerate
          .mockResolvedValueOnce({
            draft: { answer: 'Apply 999 kg urea per hectare.', sourceIndexes: [0] },
            failureReason: null,
          })
          .mockResolvedValue({
            draft: { answer: 'Apply 50 kg urea per hectare.', sourceIndexes: [0] },
            failureReason: null,
          });
      },
    },
  ];

  for (const testCase of cases) {
    it(`identical result: ${testCase.name}`, async () => {
      testCase.setup();
      const legacy = await askAdvisorLegacy({ question: testCase.question, language: 'en' });

      mockRetrieve.mockReset();
      mockGenerate.mockReset();
      mockLlmConfigured.mockReset();
      mockLlmConfigured.mockReturnValue(false);
      testCase.setup();
      const { result: graph } = await runAdvisorGraph({
        question: testCase.question,
        language: 'en',
      });

      expect(graph).toEqual(legacy);
    });
  }
});
