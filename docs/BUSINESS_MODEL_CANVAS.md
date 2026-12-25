# AgroMind Climate Coach — Business Model Canvas

> **Status: proposal, not a trading business.** AgroMind is a live product
> (final-year project) with no paying customers, no revenue, and no traction
> figures to report. Everything below is a *proposed* model built only on
> verified product facts and clearly-labelled estimates. Prices are proposed
> starting points for discussion, not prices anyone has paid. The public,
> Bangla/English version of this canvas is live in the app at `/docs`.

## The product in one line

A Bangla-first climate and farm-management platform for Bangladeshi farmers:
NASA POWER weather-risk warnings, MODIS NDVI, ML crop recommendation
(SPAS-Dataset-BD), dated DAM/TCB market prices, an AI agriculture assistant
(LangGraph + retrieval + Gemini), photo disease identification, a farm
expense–income ledger, community with verified officers, Web Push alerts,
and three MCP servers exposing 13 read-only farm-data tools (6 + 3 + 4) to other software.

## 1. Customer segments

| Segment | Who | Why they matter |
| --- | --- | --- |
| Smallholder farmers (primary, free) | Bangladesh has roughly 20 million farmers; about 80% are smallholders (commonly cited sector figures — treat as approximate, not a census claim) | The people the product exists for; free forever at the core tier |
| DAE extension officers | Department of Agricultural Extension field officers (Sub-Assistant Agriculture Officers and above) | Trusted local advisers; already a first-class role in the product (officer portal, verified badge, pinned advice) |
| Institutions | DAE offices, NGOs, agri-input companies, cooperatives, banks/MFIs with agri portfolios | Payers for dashboards, district reporting, and bulk advisory |
| Software partners | Other agri/fintech apps and AI agents | Payers for MCP/API access to crop, market, weather, pest, and yield tools |

## 2. Value propositions

- **For farmers:** one Bangla app that joins up crop records, weather risk,
  market prices, and advice — with every number dated and sourced, and
  estimates labelled as estimates. No English needed, no fee for the core.
- **For officers:** a district view of farms and questions, verified identity
  in the community, and push reach to farmers in their area — less repeated
  phone advice, more targeted field visits.
- **For institutions:** district-level, consented, aggregated farm and risk
  reporting instead of anecdote; an advisory channel that already speaks
  Bangla.
- **For software partners:** 13 ready MCP tools across three servers (6 + 3 + 4; `crop_recommendations`,
  `market_prices`, `weather_forecast`, `pest_risks`, `yield_estimate`) over
  Streamable HTTP and stdio, backed by dated, sourced Bangladeshi data.

## 3. Channels

1. **DAE officers first.** Officers are the channel farmers already trust.
   An officer who answers in the community and pins district advice brings
   their farmer groups with them. This is the primary go-to-market motion.
2. **Farmer community and word of mouth** — district-scoped community posts,
   shareable farm reports (print-to-PDF), share-preview links.
3. **Input dealers and cooperatives** (proposed partnerships, none signed):
   seed/fertilizer dealers as assisted-onboarding points for farmers with
   low digital literacy.
4. **Direct web/PWA** — installable PWA, no app-store gate; works on the
   low-end Android phones farmers actually carry.
5. **MCP/API directories and developer outreach** for the licensing tier.

## 4. Customer relationships

- Farmers: self-service, free, Bangla-first; help content and officer
  community instead of a call centre.
- Officers: assisted onboarding and verification (admin-approved), named
  identity, moderation tools.
- Institutions/partners: named contact, written agreement, quarterly
  reporting. (Proposed — no such relationships exist yet.)

## 5. Revenue streams (all proposed; current revenue is zero)

Main three streams: officer/institution SaaS, MCP/API licensing, and AgroMind Advisory. The table also lists later/secondary options.

| Stream | Model | Proposed price (labelled estimate) |
| --- | --- | --- |
| Farmer core | Free forever | ৳0 |
| Farmer Plus (optional, later) | Extra history, reports, priority alerts | ৳49/month proposed |
| Officer / Institution SaaS | Per-officer seat + district dashboard | ৳1,500/officer/month proposed; institution packages by quote |
| Dealer partnerships | Sponsored, clearly-labelled dealer presence + assisted onboarding | By agreement, proposed |
| MCP / API licensing | Per-key usage tiers for the 13 read-only tools (6 + 3 + 4) | ৳5,000/month starter proposed |
| Market insights | Aggregated, consented, anonymised district reports | By agreement, proposed |
| AgroMind Advisory | Consultancy + customised features (e.g. special dashboard for large farms) | By agreement, proposed |

No stream above has a single paying customer today. Farmer data is never
sold at individual level; insights are aggregate-only and consent-based.

## 6. Key resources

- The live codebase and data pipelines (NASA POWER, MODIS, SPAS-Dataset-BD
  lookup, DAM/TCB dated snapshots, BBS yield tables, curated knowledge base).
- The honesty rules as a brand asset: dated, sourced numbers; estimates
  labelled; no fabricated data — in a market full of vague agri apps, this
  is the differentiator.
- Officer trust network (to be built), Bangla content, and the MCP toolset.

## 7. Key activities

- Daily verified market-price board check (DAM/TCB boards, human-approved
  before publishing — already the operating routine).
- Knowledge-base curation and advisor grounding checks.
- Officer onboarding/verification and community moderation.
- Reliability: builds, tests, deployment verification on every change.

## 8. Key partners (needed, not yet signed)

- DAE / BAMIS (extension channel and agromet bulletins), BMD (warnings —
  currently homepage link + manual banner; no stable API exists).
- DAM and TCB (price boards), BBS (statistics), NASA POWER / MODIS and
  Open-Meteo (open data).
- Input dealers, cooperatives, NGOs, and MFI/bank agri desks for
  distribution and institutional sales.

No partnership above should be read as existing unless it is a public
open-data source already in use.

## 9. Cost structure

Today the product runs on free tiers — this is real, not a projection:

| Item | Today | Paid scale-up (labelled estimate) |
| --- | --- | --- |
| Client hosting (Vercel) | Free tier | ~US$20/month Pro when limits bite |
| API hosting (Render) | Free tier | ~US$7–25/month for an always-on instance |
| Database (MongoDB Atlas; Neon Postgres/pgvector code env-gated) | Free tier | ~US$9–57/month by size |
| Cache (Upstash Redis, env-gated) | Free tier / in-memory default | Pay-as-you-go, small at this scale |
| Object storage (Backblaze B2, env-gated) | Free allowance | Fractions of a cent per GB-month |
| LLM (Gemini API) | Usage-based; the main variable cost | Scales with assistant/diagnose calls; cache + retrieval keep prompts small |
| Domain, email, misc | Minimal | ~৳1,500–3,000/year domain (estimate) |

People cost is currently the founder's own time. Any salary, support, or
field-onboarding cost in a funding plan must be added explicitly — it is
not hidden in the numbers above.

## Unit economics (illustrative estimates only)

These are arithmetic illustrations with assumed inputs, **not** measured
results: if an institution paid the proposed ৳1,500/officer/month for 20
officers, that is ৳30,000/month against free-tier-plus-small-paid
infrastructure — i.e. infrastructure is not the constraint; officer
adoption and support time are. Farmer Plus at a proposed ৳49/month would
need roughly 600 paying farmers to match that one institutional contract,
which is why institutions and API licensing come first in the roadmap and
farmers stay free. No conversion rate is claimed; none has been measured.

## Risks

- **Trust and accuracy:** one wrong price or confident wrong diagnosis
  costs more than any feature gains. Mitigation already in product: dated
  snapshots, constrained disease ID, labelled estimates.
- **Officer adoption:** the channel strategy fails if officers do not come.
  Mitigation: officer-first onboarding, verification, visible credit.
- **Free-tier limits and egress blocks** (already seen: Open-Meteo blocking
  the API host; browser-direct fallback shipped). Paid tiers are budgeted
  above.
- **LLM cost and Bangla quality:** Gemini is the production model; local
  models tested so far are weaker in Bangla and are not claimed otherwise.
- **Seasonality:** usage and willingness to pay follow crop seasons; annual
  institutional contracts smooth this better than monthly farmer fees.

See `docs/STARTUP_PLAN.md` for the 12-month roadmap and company-formation
outline.

## SMS / USSD / IVR channel (plan only — NOT implemented)

> Honest status: AgroMind today is a web/PWA product with Web Push.
> SMS, USSD and IVR are a **plan**, not a feature, and must not be
> claimed as built. See `docs/STARTUP_PLAN.md` for the phased plan.

- **Value if built:** reaches feature-phone farmers with the existing
  district risk alerts, officer advice and dated market prices — the
  farmers the app alone cannot reach.
- **Partners needed:** a licensed Bangladeshi SMS/USSD/IVR aggregator
  (gateway, sender ID, short code), plus operator approvals. None is
  contracted today.
- **Cost structure (to be quoted):** aggregator setup/platform fees,
  per-SMS charges, USSD short-code rental, per-minute IVR charges.
  These are recurring, usage-scaled costs unlike today's free-tier
  hosting, so the channel needs a paying institutional partner or a
  revenue line before launch — it cannot run on goodwill.
- **Revenue logic:** bundle the channel into the institutional offer
  (district alerts as a service) rather than charging farmers per
  message; farmer-facing alerts stay free at the point of use.
- **Phasing:** SMS pilot in one district → USSD menu → IVR voice, each
  gated on measured delivery/response and a written cost quote.
