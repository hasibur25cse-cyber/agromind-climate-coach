# Token optimization + RAG upgrades (Round 3, Track A)

All eight items are **additive and env-gated**: with zero new environment
variables the advisor behaves exactly as before this track. Every feature
falls back to the previous path on any error, and every response carries
audit metadata (`meta` in the advisor result + `advisorMeta` in the audit
log) stating what actually ran. **No Graph RAG** is implemented or claimed.

| # | Feature | Enable | Default | Fallback |
|---|---------|--------|---------|----------|
| 1 | Gemini context caching (`cachedContents` API) | `GEMINI_CONTEXT_CACHE=1` | off | uncached full prompt |
| 2 | Semantic chunk dedup at ingest | always in ingest script; `RAG_DEDUP_THRESHOLD` (default `0.95`) | on (ingest only) | — |
| 3 | Cheap-model routing | `LLM_MODEL_ROUTING=1`, `LLM_CHEAP_MODEL` (default `gemini-2.0-flash-lite`) | off | standard model |
| 4 | Sliding-window history trimming | client sends `history`; `ADVISOR_HISTORY_TURNS` (default 6) | only when history sent | — |
| 5 | Hybrid keyword+vector search (RRF) | `RAG_HYBRID_SEARCH=1` + pgvector configured | off | vector-only / keyword-only as before |
| 6 | HyDE query rewriting (LangGraph `query_rewrite` node) | `ADVISOR_HYDE=1` | **off** (extra LLM call per question) | original query |
| 7 | Reranking | `RAG_RERANK=1`; BGE via `RAG_RERANK_BGE=1` | off | original order |
| 8 | Semantic chunking at ingest | `RAG_SEMANTIC_CHUNKING=1` | off | original chunks |

## Honest labels and limits

- **Context caching** caches the stable prompt prefix (instructions +
  verified excerpts), keyed by SHA-256 of model + context, TTL
  `GEMINI_CACHE_TTL_SECONDS` (default 3600). Below
  `GEMINI_CACHE_MIN_TOKENS` (default 1024 estimated tokens — the Gemini
  API enforces its own per-model minimum) no cache is attempted and the
  outcome is logged as `below_min_tokens`. Hit/miss/error are logged and
  returned in `meta.contextCache`. Token figures are estimates
  (chars/4 heuristic), never billed-usage claims.
- **Cheap-model routing** only applies when retrieval already constrains
  the output: verified chunks exist, the top chunk is a strong match
  (score ≥ 4) or the question is a greeting/FAQ, and the question is
  short. Chemical-dose escalation and strict-grounding regeneration
  always use the standard model. The grounding self-check is unchanged
  on either tier. Decision + reason are in `meta.routingTier/Reason`.
- **History trimming** keeps the last N turns. Older turns are replaced
  by a placeholder that openly states they were omitted — it is **not**
  an AI summary. History is context only, never a verified source.
- **Hybrid search** fuses keyword (MongoDB chunk scoring) and vector
  (pgvector cosine) rankings with Reciprocal Rank Fusion (k=60),
  normalized onto the existing 0–10 score scale so the advisor's
  weak-match threshold keeps its meaning. Without pgvector, keyword-only
  retrieval is byte-identical to before.
- **HyDE** generates a hypothetical answer passage used **only** to widen
  first-pass retrieval. It is never shown to the farmer and never counts
  as a source; the corrective retry still uses the original question.
  Default off because it costs an extra LLM call per question.
- **Reranking**: what actually runs is a **lexical-embedding rerank**
  (original score + lexical overlap + embedding cosine when an embedding
  key is configured; otherwise lexical-only, labelled exactly that). A
  local BGE cross-encoder is attempted only when `RAG_RERANK_BGE=1`
  **and** the optional `@huggingface/transformers` package is installed;
  it is deliberately not a project dependency (large native ONNX runtime
  + model download do not fit the free-tier server). If it cannot load,
  the fallback runs and is labelled `lexical-embedding`/`lexical-only` —
  BGE is claimed only when it genuinely scored the chunks
  (`meta.rerankMode: "bge-cross-encoder"`).
- **Semantic dedup** runs in the offline ingest script only: a chunk
  whose embedding cosine similarity to a kept chunk exceeds the
  threshold is skipped and counted (`duplicatesSkipped` in the ingest
  result + log). It never affects live requests.
- **Semantic chunking** splits long knowledge texts on heading /
  paragraph / topic-shift (embedding similarity) boundaries into
  `<chunkId>#s<index>` sub-chunks at ingest. Short texts keep their
  original id and text unchanged, so existing chunks stay compatible.

## Code map

- `server/src/services/tokenOptimization.ts` — routing decision, history
  trimming, token estimation.
- `server/src/services/geminiContextCache.ts` — cachedContents client.
- `server/src/services/ragUpgrades.ts` — dedup, RRF, rerank (+ BGE-ready
  interface), semantic chunking, HyDE.
- Wiring: `llm.ts` (cache/routing/history/HyDE generation),
  `qaRetrieval.ts` (hybrid + rerank), `vectorStore.ts` (ingest dedup +
  chunking), `advisorGraph.ts` (`query_rewrite` node), `advisorQa.ts`
  (legacy parity), `advisor.routes.ts` (`history` input + audit meta).
- Tests: `server/tests/r3aTokenRag.test.ts`,
  `server/tests/r3aHybridRetrieval.test.ts`.
