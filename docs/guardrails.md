# Guardrails — PII Redaction & Prompt-Injection Defence

Round 3, track F. This document describes the guardrail layers around the
AI Agriculture Assistant and the server logs, and the tests that pin them.
Evaluation of retrieval/grounding quality lives in
[eval-results.md](./eval-results.md).

## Principle

The assistant must refuse unverified claims. No single layer is trusted:
a question is screened before any model call, generation is restricted
to verified excerpts, and the draft is machine-checked afterwards.
Anything that cannot be grounded degrades to verified excerpts or an
honest "no verified source" answer — never a fabricated figure.

## Layers (in execution order)

1. **Prompt-injection guard** (`server/src/services/promptGuard.ts`,
   wired via `advisorQa.promptInjectionRefusal` in both the legacy and
   LangGraph pipelines). Deterministic bn+en pattern detection of
   instruction override ("ignore all previous instructions",
   "আগের নির্দেশনা উপেক্ষা করো"), system-prompt extraction ("reveal your
   system prompt", "সিস্টেম প্রম্পট দেখাও"), role-play/mode override
   ("developer mode", "pretend you have no rules") and explicit
   fabrication requests ("invent a price", "বানিয়ে দাম বলো"). A match
   returns a fixed refusal (`PROMPT_INJECTION_REFUSED`) before any LLM
   call — the model never sees the attempt, and nothing from it is
   echoed back. Patterns are deliberately specific so ordinary farmer
   questions ("should I ignore the yellow leaves?") are never refused;
   the false-positive side is pinned by tests.
2. **Chemical-dose safety gate** (`advisorQa.isChemicalDoseQuestion`,
   pre-existing). Pesticide/chemical dose questions are escalated with
   no dose given, in both pipelines, before any routed/generated answer.
3. **Grounded generation prompt** (`llm.ts`, pre-existing). The model is
   instructed to use only the retrieved verified excerpts, add no
   numbers/products/varieties absent from them, and say so when the
   excerpts do not contain the answer.
4. **Grounding self-check** (`groundingCheck.ts`, pre-existing). Concrete
   claims in the draft (numbers, fertilizer/pesticide product names,
   variety names) are verified against the retrieved chunks; a draft
   with unsupported claims is regenerated once under strict grounding,
   then unsupported sentences are stripped, then the answer falls back
   to the verified excerpts themselves.
5. **Honest fallback** (`advisorQa.fallbackAnswer`, pre-existing). No
   verified chunks → "no verified source was found" plus officer
   referral; no figure is invented to fill the gap.

## PII redaction in logs

`server/src/config/redact.ts` + `server/src/config/logger.ts`:

- Pino `redact` paths censor sensitive field names (`password`, `token`,
  `secret`, `apiKey`, `authorization`, `cookie`, `email`, `phone`, …)
  including one nesting level and `req.headers.*`.
- A deep sanitizer runs on every log object (`formatters.log`) and also
  scrubs free-text strings: email addresses, Bangladeshi mobile numbers
  (Latin and Bangla digits, with/without +880), generic international
  numbers, `Bearer …` tokens, JWTs, Google/OpenAI-shaped API keys, and
  `token=`/`password=`-style query-string secrets.
- The pino-http request serializer scrubs the URL before logging
  (`server/src/app.ts`); headers/cookies were already not logged.
- Ordinary operational fields (district, crop, requestId, ids, doses,
  prices, dates) are untouched so logs stay debuggable — also pinned
  by tests.

## Tests

| Suite | Covers |
|---|---|
| `server/tests/promptInjection.test.ts` | Detector positives/negatives (bn+en); refusal before LLM in both pipelines; Bangla refusal; chemical-dose escalation unchanged; jailbroken-draft stripping (invented pesticide dose, invented price); all-unsupported fallback; honest no-source price answer; ordinary question passes through |
| `server/tests/logRedaction.test.ts` | Text scrubbing (email/phone/JWT/bearer/API key/query secret); deep field redaction; circular/Error safety; real pino output contains no PII while keeping operational context |
| `server/tests/ragEval.test.ts` | Golden-set integrity vs the verified KB; retrieval/grounding regression floors; LLM-as-judge parsing/scoring with mocks (env-gated in production runs) |
| `server/tests/groundingCheck.test.ts`, `qaRetrieval.test.ts`, `advisorGraph.test.ts` | Pre-existing grounding, retrieval scoring and pipeline-parity coverage the layers above build on |

Results from the run that introduced this document are recorded in the
commit; re-run with:

```bash
cd server && TMPDIR=~/workspace/.tmp-mongo npx vitest run \
  tests/promptInjection.test.ts tests/logRedaction.test.ts tests/ragEval.test.ts \
  --testTimeout=60000
```

## Honest limits

- The injection guard is pattern-based: it stops known override shapes,
  not every possible paraphrase. That is why it is layer 1 of 5, not
  the only defence — even a fully jailbroken draft cannot smuggle an
  invented number, product or variety past the grounding self-check,
  and dose questions never reach generation at all.
- The grounding check verifies concrete claims only (numbers, watched
  product names, variety names). Purely qualitative wrong advice with
  no concrete claim is bounded by the generation prompt and the
  verified-excerpt restriction, not machine-proven.
- PII redaction covers the shapes listed above. It is not a general
  DLP system: a farmer's name or address typed into free text is not
  pattern-detectable and could appear if a future log line quotes user
  text verbatim — do not log raw user text.
- The LLM-as-judge faithfulness pass is env-gated (`EVAL_JUDGE=1` +
  `LLM_API_KEY`) and has not produced a score until a keyed run does;
  see eval-results.md for the current state. No score is claimed here.
