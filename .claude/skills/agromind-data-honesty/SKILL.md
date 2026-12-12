---
name: agromind-data-honesty
description: AgroMind data-honesty rules — no fabricated data, explicit provenance (source, date, unit, confidence), honest empty states, and honest AI-capability claims. Use whenever adding or changing data, prices, agronomic advice, ML behaviour, or feature claims in AgroMind Climate Coach.
---

# AgroMind data honesty

The binding rules are in `PROJECT_RULES.md` (Rules 1–3). This skill is the
working checklist. AgroMind serves farmers making real decisions; an
invented number is worse than no number.

## The rules

1. **Zero fabricated data.** No invented prices, yields, thresholds,
   profiles, testimonials, history, or statistics — in code, seed scripts,
   UI, documentation, or submission forms. If real data is unavailable,
   show an honest empty state or "Data Unavailable" with context.
2. **Provenance on every figure.** Every price, risk metric, and
   recommendation carries its source (e.g. DAM, TCB, BBS, NASA POWER,
   MODIS, BMD), the date printed by the source, the unit, and a confidence
   label (`low` / `moderate` / `high`) where applicable.
3. **Verified agronomic knowledge only.** Advice draws from curated, cited
   sources (BARI, BRRI, DAE, FAO, CIMMYT, IRRI, BMD). Unverified material
   is flagged `needs_verification` and never exposed to farmers.
4. **Never mix measurement forms.** DAM/TCB prices are milled-rice
   retail/wholesale per kg; farmers sell paddy farm-gate per quintal.
   Processed forms (atta for wheat, mustard oil for mustard) are labelled
   as related entries, never as the crop's own price. Crops absent from
   the boards have `latestPrice: null` — no price is invented for them.
5. **Estimates are labelled estimates.** Seasonal price bands are flagged
   `isEstimate: true` with a method note and confidence; My Crops AI
   recommendations carry "এটি আনুমানিক হিসাব — বাস্তব পূর্বাভাস নয়".
   Estimates are never presented as measured forecasts.
6. **Gaps stay gaps.** NDVI/MODIS observations with missing periods are
   shown as gaps, not interpolated into fake continuity. Price history
   contains only real dated board points, appended via approved weekly
   refreshes.
7. **ML honesty.** The SPAS-Dataset-BD crop model memorises dataset
   profiles; it is served as a district + season lookup of recorded crops
   and must never be fed live weather. Within a season the crop list is
   largely the same across districts — say so; do not imply district-level
   precision the data does not have. Guard against dataset defects (the
   `#REF!` spreadsheet error once appeared as a crop name; build scripts
   skip names starting with `#`, with a regression test).
8. **AI-capability honesty.** Implemented: Gemini assistant with agentic
   intent routing, contextual + corrective retrieval over a curated
   knowledge base, grounding self-check, photo diagnosis constrained to
   the verified pest list. **Not implemented — never claim:** Graph RAG,
   vector database, embeddings, fine-tuning, local LLMs, MCP servers,
   workflow automation, IoT/scraping/synthetic data.
9. **Outliers are disclosed, not hidden.** A board figure far outside the
   other boards is excluded from served entries and the exclusion is
   disclosed in the data notes (precedent: DAM ticker green-chilli
   outlier, 2026-12-07).
10. **Count the data, not the label.** Before claiming a dataset is
    complete, count entries and check for duplicates, misgrouping, and
    language purity in the actual data (precedent: districts rebuild to
    64 districts + 495 upazilas with a regression test).
