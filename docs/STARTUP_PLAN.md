# AgroMind Climate Coach — Startup Plan

> **Honest starting point.** AgroMind is a live, working product built as a
> final-year project. It has real features and real data pipelines (listed
> below), and it has **no paying customers, no revenue, and no measured
> traction** to report. This plan describes how it could become a company;
> every price, target, and timeline is a labelled proposal or estimate, not
> a result. The public summary lives in the app at `/docs`.

## What exists today (verified, live)

- Bangla-first PWA for farmers, officers, and admins (64 districts,
  503 upazilas).
- Weather risk from the NASA POWER pipeline (heat, heavy rain, drought,
  cold wave), 7-day Open-Meteo forecast with browser-direct fallback,
  MODIS NDVI farm chart.
- ML crop recommendation served as a district + season lookup from
  SPAS-Dataset-BD (the model memorises dataset profiles; it is never fed
  live weather — documented, tested behaviour).
- Dated DAM/TCB market-price snapshots with weekly human-approved refresh;
  BBS-based yield estimator; farm expense–income ledger; farm report PDF.
- AI assistant (LangGraph pipeline, contextual + corrective retrieval,
  grounding self-check, Gemini), photo disease ID constrained to a verified
  pest/disease list, community with verified officers, Web Push.
- MCP server with 13 read-only tools (6 main + 3 market + 4 officer) (`crop_recommendations`, `market_prices`,
  `weather_forecast`, `pest_risks`, `yield_estimate`) over Streamable HTTP
  and stdio; `GET /api/system/ai-status` reports the real runtime state.
- Runs on free tiers today: Vercel (client), Render (API), MongoDB Atlas,
  with Neon/pgvector, Upstash Redis, and Backblaze B2 backends env-gated
  by keys; `GET /api/system/ai-status` always shows which mode is live.

## Market

Bangladesh has roughly 20 million farmers, about 80% of them smallholders
(commonly cited sector figures; approximate, not a census claim). Most
advice still travels by phone call, dealer counter, and officer visit.
AgroMind's wedge is not another English dashboard: it is Bangla-first,
officer-connected, and strict about dated, sourced numbers.

## Go-to-market

1. **Officers first.** Recruit and verify DAE field officers district by
   district; each officer brings farmer groups and local credibility.
   Officer tooling (district view, pinned advice, push) already exists.
2. **Farmer groups through officers and cooperatives**, assisted onboarding
   for low digital literacy; dealers as onboarding points (proposed
   partnerships, none signed).
3. **Institutions second.** Once a district has active officers and
   farmers, sell the district dashboard/reporting to DAE offices, NGOs,
   and agri-input or MFI partners.
4. **API/MCP licensing in parallel** — the 13 read-only tools (6 + 3 + 4) are already built;
   sell keys to agri/fintech software teams.

## Pricing (proposed, labelled)

- **Farmer:** free core, forever. Optional Plus later at a proposed
  ৳49/month.
- **Officer / Institution:** proposed ৳1,500 per officer per month;
  institution packages by quote.
- **API / MCP:** proposed ৳5,000/month starter tier, usage-based above.
- **Dealer partnerships and aggregated market insights:** by agreement,
  clearly labelled, aggregate-only, consent-based.

Nobody has paid any of these prices yet. They are starting points to test
with the first institutional conversations.

## Costs

Free-tier infrastructure today (Vercel, Render, Atlas; Neon/Upstash/B2
env-gated). Paid scale-up estimates: Vercel Pro ~US$20/month, Render
always-on ~US$7–25/month, database ~US$9–57/month, Gemini usage as the main
variable cost. Full table in `docs/BUSINESS_MODEL_CANVAS.md`. People cost
is currently founder time only and must be budgeted explicitly in any
funding ask.

## 12-month roadmap (proposal)

| Quarter | Focus | Exit criteria (to measure, not yet met) |
| --- | --- | --- |
| Q1 | Officer pilot in 2–3 districts; assisted farmer onboarding; push keys live; weekly price refresh routine | Verified officers active weekly; farmers returning in-season |
| Q2 | Institution dashboard v1 (district aggregates); first paid pilot conversation; API keys + usage metering | One signed paid pilot, or a documented no with reasons |
| Q3 | Dealer/cooperative onboarding points; Farmer Plus test; Bangla voice input trial | Measured conversion, however small; support load understood |
| Q4 | Second-region expansion; annual institutional contracts; team hire #1 (support/onboarding) if revenue covers it | Revenue vs. infrastructure + support cost, reported honestly |

Targets are deliberately stated as things to measure. No user, revenue, or
growth number is claimed before it happens.

## Company formation in Bangladesh (generic outline)

> Generic public guidance only — **not legal advice**. Confirm current
> requirements, fees, and forms with the RJSC, your city corporation /
> municipality, the NBR, and a qualified lawyer or chartered accountant
> before acting.

1. **Choose the form.** Sole proprietorship (simplest, trade licence only)
   vs. private limited company (separate legal entity; better for
   institutional contracts, hiring, and investment). For selling to
   institutions, a private limited company is usually the practical route.
2. **Name clearance** with the Registrar of Joint Stock Companies and Firms
   (RJSC) for a company; check the name is available and not conflicting.
3. **Memorandum and Articles of Association**, then incorporation filing
   with RJSC and the certificate of incorporation.
4. **Trade licence** from the relevant city corporation / municipality /
   union parishad for the business address and category.
5. **Tax identity:** e-TIN for the company and directors from the National
   Board of Revenue (NBR); VAT (BIN) registration if turnover/activity
   crosses the applicable threshold; annual return and audit obligations
   for a company.
6. **Bank account** in the company name; keep personal and company money
   separate from day one.
7. **Ongoing compliance:** RJSC annual filings, trade-licence renewal, tax
   returns, and — once hiring — payroll, provident fund, and labour-law
   obligations. Budget for an accountant; do not improvise this.

## Risks and honest limits

- Market prices are dated snapshots, not a live feed — no official live
  price API exists. Disease ID is constrained and can say "unclear".
  Yield and income figures are labelled estimates.
- pgvector, Redis, and B2 backends are env-gated by keys; without them the
  honest defaults are keyword retrieval, in-memory cache, and MongoDB
  storage. `/api/system/ai-status` shows the real, current state.
- Officer adoption is the single biggest go-to-market risk; LLM cost and
  Bangla quality bound the assistant; free tiers bound scale until paid
  plans are switched on.

## What success looks like in year one

A few districts where officers genuinely use AgroMind with their farmers,
one institution paying for reporting because it saves them field time, and
API keys in the hands of at least one other software team — with every
number on the public `/docs` page still dated, sourced, and true.

## SMS / USSD / IVR channel (plan only — NOT implemented)

> Status, honestly: **none of this exists in the product today.** AgroMind
> is a web/PWA app with Web Push. This section is a phased plan for
> reaching farmers without smartphones or reliable data, to be costed and
> piloted before any claim is made.

Why: risk alerts and officer advice only help if they reach the farmer in
time. Feature-phone channels (SMS, USSD, IVR voice) are the standard way
to reach farmers who do not use apps — but each channel needs a telecom
aggregator/gateway contract, sender-ID/short-code approval, and per-message
or per-minute charges, so it is a budgeted partnership decision, not a
code-only feature.

Phased plan (proposal):

1. **Phase 1 — outbound SMS alerts (pilot).** Send the existing
   district risk alerts and officer-advice notices as Bangla SMS to
   opted-in farmers in one pilot district. Needs: an SMS aggregator
   account (e.g. a licensed Bangladeshi bulk-SMS provider), approved
   sender ID, opt-in/opt-out handling, and delivery-receipt logging.
   Reuses the existing alert content; no new advice logic.
2. **Phase 2 — USSD menu.** A dial-in menu (e.g. today's risk level,
   latest board price for a chosen crop, request an officer callback).
   Needs: a USSD short code via an aggregator/operator agreement and
   session handling on the existing API. Menu content must stay within
   the same honesty rules (dated prices, labelled estimates).
3. **Phase 3 — IVR voice.** Bangla voice prompts for farmers who cannot
   read SMS, starting with the same three items as USSD. Needs: IVR
   platform/aggregator, recorded or text-to-speech Bangla prompts
   quality-checked by a native speaker, and per-minute call costs.

Cost shape (to be quoted, not yet known): gateway/aggregator setup and
monthly platform fees, per-SMS charges that scale with the farmer list,
short-code rental for USSD, and per-minute IVR charges. No figure is
claimed here — written quotes from at least two aggregators and a
per-farmer-per-month cost ceiling are prerequisites, and the channel
launches only if an institutional partner or revenue line covers the
recurring cost. Success is measured (delivery rate, opt-outs, alert
response) in the pilot district before any wider rollout.
