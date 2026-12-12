# Feature Specification: Photo Disease Identification

**Status**: Implemented and live (Features 2+3 round).
**API**: `POST /api/assistant/diagnose` (`server/src/routes/assistant.routes.ts`,
`server/src/services/diagnosis.ts`); verified list in
`server/src/data/pestRisks.ts`.

## Overview

A farmer photographs an affected leaf/plant and receives a likely
disease/pest identification. The Gemini vision model is **constrained in
code** to the project's verified pest/disease list: it may only return an
entry from that list, or honestly report that the photo is unclear. The
feature never invents a diagnosis and never recommends a pesticide product
or dose.

## User stories

1. As a farmer, I want to upload a photo of a sick leaf and learn which
   known disease/pest it most likely is, in Bangla.
2. As a farmer, if my photo is blurry or shows no clear symptoms, I want
   to be told honestly that it is unclear — not given a confident guess.
3. As a farmer, I want safe next steps (what to check, when to contact an
   officer) without unsafe chemical instructions.
4. As an officer, I want farmers' photo diagnoses limited to verified
   problems so follow-up advice starts from a trustworthy identification.

## Functional requirements

- **FR-1** The endpoint accepts a validated image payload (strict Zod
  schema) from an authenticated user.
- **FR-2** Diagnosis is performed by Gemini vision (`server/src/services/llm.ts`
  pipeline) with the candidate set restricted in code to the verified
  pest/disease entries in `pestRisks.ts` (the same list behind the pest
  risk surfaces, `GET /api/pests?crop=...`).
- **FR-3** If the model cannot match the photo to a verified entry with
  sufficient clarity, the result is an explicit "unclear" outcome with
  guidance to retake the photo or consult an officer. No best-guess
  diagnosis is fabricated.
- **FR-4** Responses never include pesticide product names or doses.
  Management guidance is limited to the verified, non-chemical-safe
  content attached to the matched entry.
- **FR-5** Every result carries a disclaimer that the identification is
  indicative and not a substitute for officer/field confirmation.
- **FR-6** When the LLM is not configured (no API key), the feature
  degrades to an honest unconfigured state — never a fake result
  (env-gated integration rule).
- **FR-7** All farmer-facing text is i18n-externalised (bn/en parity);
  Bangla is the default.

## Acceptance criteria

- [x] `POST /api/assistant/diagnose` responds on the live API and rejects
      invalid payloads via schema validation.
- [x] Returned identifications are always members of the verified
      `pestRisks.ts` list, or the explicit unclear outcome.
- [x] No response contains a pesticide name or dose.
- [x] Disclaimer is present on every result.
- [ ] Live Gemini smoke test with a real leaf photo by the project owner
      (pending manual check; route and constraints are verified).

## Non-goals / honest limitations

- Not a laboratory diagnosis; accuracy depends on photo quality and the
  verified list's coverage (11 pest/disease entries with photos).
- No chemical prescription of any kind.
- Diseases outside the verified list return "unclear", by design.
