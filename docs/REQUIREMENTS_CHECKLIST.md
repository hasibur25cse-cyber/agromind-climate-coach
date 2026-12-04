# Requirements Traceability Checklist — AgroMind Climate Coach

**Date:** 2026-10-24
**Purpose:** Catch gaps before submission. A row is `DONE` only when a real, currently working artifact can be pointed to.

**Verification commands used:** `npm test` (207 tests pass: 179 server, 28 client), `npm run lint` (pass), `npm run build` (pass), production preview `/api/health` (200, MongoDB connected), mobile Lighthouse (single post-fix run per route, including `/admin`).

---

## Mandatory submission items

| # | Requirement | Status | Evidence / pointer |
| :-- | :--- | :--- | :--- |
| 1 | 3-minute video pitch with the required 0:00–0:30 problem / 0:30–1:00 solution / 1:00–2:00 demo / 2:00–2:30 AI approach / 2:30–3:00 impact structure | **NOT DONE** | No pitch script or storyboard exists in the repo. This is prepared outside the repo; `docs/SUBMISSION.md` §1–§6 and §4 provide the source material for it. |
| 2 | Clear problem and user definition | **DONE** | `README.md` (Overview) and `docs/SUBMISSION.md` §1 define the problem, farmers, extension officers, and administrators. |
| 3 | AI-native approach (LLM / RAG / ML) | **DONE** | Retrieval: `server/src/services/retrieval.ts`; LLM + trace validation: `server/src/services/llm.ts`; orchestration/fallback: `server/src/services/advisor.ts`; rule engine: `server/src/risk/engine.ts`. |
| 4 | Basic system flow (input → AI → output) | **DONE** | Mermaid flowchart in `docs/SUBMISSION.md` §2. |
| 5 | Initial demo / prototype / workflow | **DONE (local)** | Running React SPA + Express API; screenshots in `docs/screenshots/` (including `admin-dashboard-*.png` and `admin-users-1280.png`); walkthrough in `docs/SUBMISSION.md` §4. Public URL is **NOT DONE** (see #16). |
| 6 | Bangla / localization | **DONE** | `client/src/i18n/bn.json` and `en.json`; Bangla is default (`index.html` `lang="bn"`, `VITE_DEFAULT_LANGUAGE=bn`); `client/tests/language-switch.test.tsx`. |
| 7 | Defined potential impact / KPIs | **DONE** | `docs/ROADMAP.md` §5 "Definition of Done for the Finals"; real impact ledger endpoint `GET /api/farms/:id/impact` (`server/src/routes/impact.routes.ts`). |
| 8 | Problem Definition section | **DONE** | `docs/SUBMISSION.md` §1. |
| 9 | AI Architecture section | **DONE** | `docs/SUBMISSION.md` §2 with Mermaid diagram. |
| 10 | Data & Sovereignty Strategy section | **DONE** | `docs/SUBMISSION.md` §3; `docs/RISK_RULES.md`; `server/src/routes/me.routes.ts`; `client/public/sw.js`. |
| 11 | Demo section | **DONE** | `docs/SUBMISSION.md` §4, matched to real files in `docs/screenshots/`. |
| 12 | Scalability Roadmap section | **DONE** | `docs/SUBMISSION.md` §5 summarising `docs/ROADMAP.md`. |
| 13 | Ethical Safeguards section | **DONE** | `docs/SUBMISSION.md` §6; live page `/about-ai` (`client/src/pages/about-ai.tsx`). |
| 14 | Team role assignments | **DONE (names pending)** | `docs/TEAM.md` has all five roles with `[NAME]` placeholders and project-specific descriptions. |
| 15 | Zero fabricated / simulated results | **DONE** | Honesty sweep below; honest `NO_ACTIVE_RISK` / `NO_VERIFIED_KNOWLEDGE` states; `unknown` never shown as `low`. |
| 16 | Public HTTPS deployment URL | **NOT DONE** | No git remote, hosting credential, or deployment CLI; no URL was created or verified. Accurate manual steps are in `docs/DEPLOYMENT.md`. |
| 17 | Mobile Lighthouse median `>= 80` performance on landing / dashboard / advice | **PARTIAL** | Three-run medians (simulated mobile): landing **64**, dashboard **69**, advice **69**, rotation **68**, fertilizer **68**, admin **71**; accessibility/best-practices 100 on all, except advice/rotation/fertilizer SEO **63**. Every performance score is below the target, so this remains partial. Reports in `docs/lighthouse-*-mobile.report.{json,html}`; medians in `docs/lighthouse-mobile-median3-summary.json`. |
| 18 | Dependency audit: 0 high/critical findings | **PARTIAL** | `npm audit` reports 6 advisories (3 moderate, 1 high, 2 critical) in `vitest`/`@vitest/mocker`/`tinypool`, `react-router`/`react-router-dom`, and `zod`; all published fixes require breaking major upgrades. Runtime reachability not formally proven. |
| 19 | Cold-wave stage-unset retrieval verified in a test database | **PARTIAL** | General cold-wave chunk is seeded (48 chunks total; 46 verified) and `client/tests/empty-states.test.tsx` covers `cold_wave-no-stage`, but this pass did not re-verify it against a deployed/test database. |
| 20 | Real Android device QA | **NOT DONE** | No physical device available in this environment. Checklist remains in `docs/ROADMAP.md` §2.5. |
| 21 | CI/CD pipeline | **NOT DONE** | No pipeline configured. |
| 22 | Security and least privilege | **DONE (baseline)** | Zod validation, bcrypt cost 12, httpOnly/sameSite/secure cookies, JWT, RBAC middleware, rate limiting, CORS allowlist, tuned Helmet CSP (`script-src 'self'`, external theme bootstrap, OpenStreetMap tile `img-src`, conditional `upgrade-insecure-requests`), no header/cookie logging, `.env` ignore rules, client secret scan, and owner-or-admin farm mutations. |
| 23 | Data export and account deletion | **DONE** | `GET /api/me/data-export`, `DELETE /api/me`; `server/tests/me.test.ts`, `server/tests/intgtest.test.ts`. |
| 24 | Accessibility | **DONE (automated)** | Lighthouse accessibility 100 on landing, dashboard, advice, rotation, fertilizer, and admin. Manual screen-reader QA still listed in `docs/ROADMAP.md`. |
| 25 | PWA / offline behaviour | **DONE** | Service worker `agromind-shell-v4`; cached `/offline` shell; authenticated API data deliberately not cached (`client/public/sw.js`, `docs/DEPLOYMENT.md` §7). |
| 26 | Officer district scoping | **DONE** | `server/src/services/districtScope.ts` normalizes English case/whitespace and Bangla names; `GET /api/farms`, `/api/officer/farmers`, `/api/officer/area-risk`, `/api/officer/farm-risks`, and farm detail access use it. Regression coverage in `server/tests/officerDistrict.test.ts` and `server/tests/farm.test.ts`. See `docs/BUGS_FOUND.md` BUG-19. |
| 27 | Advice collaboration and private notes | **DONE** | Advice tab now has Officer Advice, Automated Analysis, and My Notes sub-tabs. `GET/POST /api/farms/:id/officer-notes` and `GET/POST/PATCH/DELETE /api/farms/:id/notes` enforce owner/officer/district/admin rules; officer writes are audit-logged. Coverage in `server/tests/notes.test.ts`; contract in `docs/API_CONTRACT.md` §15. |

---

## Final honesty sweep

Searched `client/src`, `server/src`, and `shared/src` for `lorem ipsum`, `fakeData`, `mock farmer`, `placeholder farmer`, `simulated (yield|outcome|result)`, `testimonial`, `John/Jane Doe`, and the words `mock`, `fake`, `dummy`, `lorem`, `placeholder`.

**Findings (all benign, none fabricated product data):**

- **Policy text only:** `PROJECT_RULES.md` and `README.md` contain the words "fake"/"testimonial" inside the prohibition rule itself.
- **UI placeholders:** HTML `placeholder` attributes on inputs (`login.tsx`, `register.tsx`, `farm-new.tsx`, `admin/knowledge.tsx`, `officer/dashboard.tsx`, `design.tsx`) and the i18n value `"placeholder": "—"` used for missing values / the landing preview. These are honest empty indicators, not sample data.
- **Config enum:** `server/src/config/env.ts` allows `LLM_PROVIDER=mock`, but no mock provider exists. `isLlmConfigured()` only enables a live Gemini key; otherwise the pipeline uses the verified `source_fallback`. No mock advice is generated.
- **Tests:** test files use mocks/fixtures, which is normal test infrastructure and never shipped as product data.

**Result:** no fabricated farmer profiles, testimonials, historical outcomes, yields, money, or water savings were found in product code.

---

## Honest summary

**DONE:** problem/users, AI/RAG pipeline, system flow, local demo, Bangla localization, KPIs, all six submission sections, team roles, zero-fabrication policy, data export/delete, PWA, accessibility (automated), officer district scoping, advice collaboration and private notes.

**PARTIAL:** public deployment (blocked), every mobile Lighthouse performance target, dependency audit, cold-wave deployed verification.

**NOT DONE:** public HTTPS URL, 3-minute pitch script (prepared outside the repo), real Android device QA, CI/CD.

These are the items that need your action or a different environment before submission.
