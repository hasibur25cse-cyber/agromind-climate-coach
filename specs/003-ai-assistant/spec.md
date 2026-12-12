# Feature Specification: AI Agriculture Assistant

**Status**: Implemented and live (Round 2, Phase C; photo diagnosis added
later — see `specs/002-photo-disease-id/spec.md`).
**Code**: `server/src/routes/assistant.routes.ts`, `advisor.routes.ts`;
services `advisor.ts`, `advisorIntent.ts`, `llm.ts`, `retrieval.ts`,
`qaRetrieval.ts`, `advisorQa.ts`, `groundingCheck.ts`, `fieldMemory.ts`.

## Overview

A Bangla-first, agriculture-only AI assistant with its own UI, synced with
the farmer's My Crops data. It answers from a curated, cited knowledge
base using retrieval-augmented generation with agentic intent routing,
contextual + corrective retrieval, and a grounding self-check, backed by
Google Gemini. **Graph RAG is not implemented and is not claimed.**
pgvector/embeddings code exists env-gated and unprovisioned; keyword
retrieval is the live default.

## User stories

1. As a farmer, I want to ask farming questions in Bangla and get answers
   grounded in verified Bangladeshi agronomic sources.
2. As a farmer, I want 5 Quick Actions — new crop advice,
   fertilizer/irrigation calculation, disease ID, weather & risk, care
   schedule — so common tasks take one tap.
3. As a farmer, I want the assistant to know my crops (My Crops sync) so
   advice fits my actual fields and crop stages.
4. As a farmer, I want honest answers: if the knowledge base does not
   cover my question, say so instead of inventing agronomy.
5. As an officer/admin, I want the same grounded behaviour so AI advice
   never contradicts verified guidance.

## Functional requirements

- **FR-1** Agriculture-only scope: off-topic requests are declined
  politely and redirected to farming topics.
- **FR-2** Agentic intent routing (`advisorIntent.ts`) classifies each
  request and routes it to the right capability (advice, calculation,
  disease, weather/risk, schedule).
- **FR-3** Retrieval is contextual (uses the farmer's crops, district, and
  crop stage — `sowing | vegetative | flowering | ripening | harvest`) and
  corrective (retrieved chunks are checked for relevance; weak retrieval
  triggers correction/retry rather than an ungrounded answer).
- **FR-4** A grounding self-check (`groundingCheck.ts`) verifies the
  drafted answer against retrieved material before it is served;
  ungrounded claims are removed or the answer is honestly limited.
- **FR-5** Knowledge comes only from the curated, cited seed
  (`server/src/data/knowledgeSeed.ts`; sources such as BARI, BRRI, DAE,
  FAO). Chunks flagged `needs_verification` are never exposed to farmers.
- **FR-6** Fertilizer/irrigation calculations use the verified rule/dose
  tables (`fertilizerRules.ts`, `fertilizerDoseTables.ts`), not LLM
  arithmetic from memory.
- **FR-7** Weather & risk answers use the same NASA POWER pipeline as the
  dashboard risk surfaces (risk types exactly `heat`, `heavy_rain`,
  `drought`, `cold_wave`) — one weather truth across the app.
- **FR-8** Crop recommendation answers use the SPAS-Dataset-BD
  district + season lookup of recorded crops; the ML model is never fed
  live weather, and the season-determines-the-list property is disclosed.
- **FR-9** Env-gated: without a Gemini API key the assistant shows an
  honest unconfigured state. No fake answers.
- **FR-10** Bangla-first i18n with bn/en parity for all UI text; detailed
  answer blocks are collapsed by default behind one clickable header
  (app-wide A2 rule).

## Acceptance criteria

- [x] Assistant UI is separate from the dashboard, with the 5 Quick
      Actions, synced with My Crops.
- [x] Answers cite/are grounded in curated knowledge; self-check runs
      before serving.
- [x] Off-topic and uncovered questions get honest, bounded responses.
- [x] Weather answers match dashboard risk surfaces (10-surface
      weather-truth audit: 0 inconsistencies).
- [x] No Graph RAG claims anywhere; vector DB/embeddings described only as env-gated/unprovisioned.

## Non-goals / honest limitations

- Not a general-purpose chatbot; agriculture only.
- No Graph RAG or fine-tuning. Local-LLM (Ollama) provider exists for local use; production is Gemini.
- Retrieval quality is bounded by the curated knowledge base's coverage;
  uncovered topics are declined honestly rather than improvised.
