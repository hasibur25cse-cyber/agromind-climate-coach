# Team Structure — AgroMind Climate Coach

Five roles, each tied to work that already exists in this repository. Replace `[NAME]` with the real team member for submission.

---

## 1. Team Leader / Coordinator — `[NAME]`

Owns scope, sequencing, and delivery. Keeps the seven non-negotiable rules in `PROJECT_RULES.md` enforced across every workstream, coordinates the client/server/shared workspaces, tracks the gap list in `docs/ROADMAP.md`, and signs off that no submission claim exceeds what has actually been verified. Runs the final requirements traceability review before submission.

## 2. Business Analyst / Data Scientist — `[NAME]`

Owns the problem definition, user needs, and evidence quality. Selected and documented the four verified risk rules and their thresholds/citations (`docs/RISK_RULES.md`, `server/src/risk/riskRules.v1.json`), curated the 18-source / 48-chunk knowledge base (46 verified, 2 needs_verification; `docs/KNOWLEDGE_BASE.md`), and defined the confidence formula, honest `unknown` semantics, back-test logic, and impact-ledger metrics. Maintains `docs/ASSUMPTIONS.md` so every limitation is explicit.

## 3. UI/UX / Frontend Developer — `[NAME]`

Owns the Bangla-first React + Vite + TypeScript SPA. Built the design system, landing page, farm onboarding wizard, risk/advice/back-test/impact tabs, officer dashboard, admin knowledge screens, and the public `/about-ai` page. Implemented full Bangla/English i18n, the PWA shell and offline page, accessibility and reduced-motion behaviour, self-hosted subsetted fonts, and the advice layout fix that removed measurable layout shift (`client/src`, `client/public/sw.js`).

## 4. Backend / Data Engineer — `[NAME]`

Owns the Node.js + Express + Mongoose API and data layer. Implemented the real NASA POWER daily ingestion and 6-hour cache (`server/src/services/nasaPower.ts`), the versioned risk engine (`server/src/risk/engine.ts`), and the retrieval-then-generation RAG pipeline with trace validation and `source_fallback` (`server/src/services/retrieval.ts`, `llm.ts`, `advisor.ts`). Also owns JWT/RBAC security, consent enforcement, data export and cascading deletion, the production SPA-serving path, seed scripts, and the server test suite.

## 5. Presentation / Communication Lead — `[NAME]`

Owns the demo story and external communication. Maintains the screenshot set in `docs/screenshots/`, the demo walkthrough in `docs/SUBMISSION.md`, the three-minute video pitch structure (problem → solution → demo → AI approach → impact), and the submission package. Ensures every public claim matches the measured evidence and that limitations are stated plainly rather than hidden.
