# AgroMind Constitution

Spec-Kit style governing principles for AgroMind Climate Coach. Every
feature specification under `specs/` must comply with this constitution.
The binding project rules are in [`../PROJECT_RULES.md`](../PROJECT_RULES.md);
operational guidance for agents is in [`../AGENTS.md`](../AGENTS.md).

## Principles

### I. Zero fabricated data (non-negotiable)
No invented prices, yields, thresholds, profiles, testimonials, history, or
statistics anywhere — code, seed data, UI, documentation, or submissions.
Unavailable data renders as an honest empty state, never a plausible fake.

### II. Provenance and confidence
Every figure shown to a farmer carries its source, the date printed by the
source, its unit and market/measurement level, and a confidence label
(`low` / `moderate` / `high`) where applicable. Estimates are flagged as
estimates with a method note.

### III. Verified knowledge only
Agronomic advice comes from curated, cited sources (BARI, BRRI, DAE, FAO,
CIMMYT, IRRI, BMD). Unverified material is flagged `needs_verification`
and never exposed to farmers. AI outputs are constrained to verified
material where safety depends on it (e.g. photo diagnosis).

### IV. Bangla-first
Bangla is the default UI language; English is secondary. All user-facing
strings are externalised to i18n dictionaries with exact bn/en key parity.
No hardcoded UI strings; no English or mixed text in Bangla fields.

### V. Additive, env-gated change
Features extend the platform without removing or silently changing existing
behaviour. Integrations needing keys (Gemini, VAPID push, super-admin
email) degrade to an honest unconfigured state when keys are absent.

### VI. Security and farmer data sovereignty
No hardcoded secrets; fail-fast environment validation; strict Zod payload
validation; role-based access (`farmer` / `officer` / `admin`) enforced at
middleware; secure cookies, rate limiting, CORS allowlist. Farmers own
their data: explicit consent at registration, full export
(`GET /api/me/data-export`), and cascading account deletion
(`DELETE /api/me`).

### VII. Honest capability claims
Only implemented capabilities are claimed. Agentic routing, contextual +
corrective retrieval, and grounding self-check are implemented. MCP,
agent frameworks, an Ollama provider, and env-gated pgvector/B2/Redis
storage were added 2026-12-12 (backends unprovisioned until env vars are
set). Graph RAG and fine-tuning are not implemented and must not be
claimed in product copy, docs, or submissions.

### VIII. Verify-then-push
Nothing is "done" until the fetched remote tree builds, the full test
suites pass against it, and the live deployment (Vercel client / Render
API) is checked. New server dependencies require booting the built server
locally before pushing.

## Specification workflow

1. Each feature gets `specs/NNN-feature-name/spec.md` with user stories,
   functional requirements, and acceptance criteria.
2. Specs describe **real implemented behaviour**; aspirational behaviour is
   labelled as future work, never written as if it exists.
3. A spec change that would violate a principle above requires amending
   this constitution first, with the reason recorded.
