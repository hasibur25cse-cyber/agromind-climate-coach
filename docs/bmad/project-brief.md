# Project Brief — AgroMind Climate Coach

*BMAD role: **Analyst**. Last updated: 2026-12-13.*

## Problem

Bangladeshi smallholder farmers make planting, input, pest, weather-risk
and selling decisions with fragmented information: daily board prices on
government portals (DAM, TCB), weather from BMD, agronomic advice from
extension officers, and their own crop records on paper. Nothing joins
these up in Bangla, on a low-end phone, over a slow rural connection.

AgroMind brings crop records, cultivation planning, AI advice,
weather-risk warnings, market prices and farm management into one
Bangla-first platform. It is also the team's final-year project, so
correctness and honest claims matter as much as features.

## Users

| Role | Who | Core needs |
|---|---|---|
| `farmer` | Smallholder farmers (Bangla-first, mobile) | Crop records, timely risk warnings, trustworthy advice, fair-price awareness |
| `officer` | Agriculture extension officers | See farmers in their district, answer questions, post verified advice |
| `admin` | Platform administrator (super-admin via `SUPER_ADMIN_EMAIL`) | Approve officers, moderate community, manage users/support |

## Data reality (analyst findings — these shape everything)

- **Market prices:** DAM publishes daily Dhaka retail/wholesale board
  prices and TCB a daily retail list, but **no official live price API
  exists**. The honest design is a verified, dated snapshot with source,
  date, unit and market level on every figure — never presented as live.
  Milled-rice retail per kg and paddy farm-gate per quintal are different
  things and are never mixed.
- **Weather:** BMD has no stable API or deep link. Risk surfaces run on
  the NASA POWER pipeline; the 7-day forecast uses Open-Meteo (with a
  browser-direct fallback, because the hosting provider's egress can be
  blocked); BMD is a homepage link plus a manually updated warning
  banner (empty = hidden).
- **Crop recommendation ML:** a RandomForest trained on the public
  SPAS-Dataset-BD (64 districts, 73 crops, Kharif 1 / Kharif 2 / Rabi)
  scores 99.88% exact-match because it memorises dataset profiles.
  Verified behaviour: averaged/hand-made weather inputs return zero crops,
  so the model is served as a **district + season lookup of recorded
  crops** and must never be fed live weather. Within a season the crop
  list is essentially the same for all 64 districts — season, not
  district, determines the list; the UI says so.
- **Yields:** BBS Yearbook of Agricultural Statistics 2025, Table 2.1.1
  (2024-25 kg/acre, 14 crops). Paddy is excluded — no verified milling
  ratio. Income is shown only where a dated board price exists for the
  same form.
- **Local LLMs:** small quantized models (Qwen 2.5 3B, Gemma 2 2B, and
  since 2026-12-13 also Llama 3.2 3B and Phi-3-mini) were genuinely run
  and benchmarked on Bangla agriculture questions
  ([`../local-llm-benchmark.md`](../local-llm-benchmark.md)).
  Free-running Bangla quality is poor; they are only usable inside the
  grounded, source-citing, validated path. Production stays on Gemini.

## Success criteria

1. A farmer can store crops, plan cultivation, get AI advice, receive
   weather-risk warnings and manage the farm in one Bangla-first app.
2. Every figure carries source, date, unit and confidence; unavailable
   data shows an honest empty state — **no fabricated data, ever**.
3. AI answers are grounded in verified, cited knowledge chunks;
   ungrounded output is rejected in favour of a source-only fallback.
4. Capability claims match implementation exactly (e.g. agentic routing +
   contextual/corrective retrieval + grounding self-check are real;
   Graph RAG and fine-tuning are **not** implemented and never claimed).
5. Changes ship additively with build + tests green and the remote tree
   independently verified before anything is declared done.

## Constraints

- Free-tier hosting: Vercel (client only, PWA) + Render (Express API) +
  MongoDB. Optional backends (pgvector/Neon, Backblaze B2, Upstash
  Redis) are env-gated and must degrade honestly when unconfigured.
- Bangla is the default language; full bn/en i18n parity, no hardcoded
  UI strings, no English/mixed text in Bangla fields.
- Design: agriculture-green theme, light compact page banners,
  documentary Bangladeshi farming imagery (licence-verified, credited),
  no AI-gradient/glow look; design changes are previewed and approved
  before going live, for farmer, officer and admin pages alike.
