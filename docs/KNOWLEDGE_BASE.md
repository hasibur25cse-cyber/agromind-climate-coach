# Knowledge Base

The advisory engine only uses rows marked `status: "verified"` whose parent source is also verified and has a resolvable URL. If nothing matches the farm's crop, risk type and stage, the API returns `409 NO_VERIFIED_KNOWLEDGE` instead of generating advice.

## Seeded inventory

- Seed date: `2026-10-24` (rotation and BARC dose sources/chunks added later in the same seed file)
- Sources: **18 verified** (the original 10 advisory sources, 7 rotation/water-need sources, and the BARC FRG 2024 source)
- Chunks: **48 total** — **46 verified** and **2 needs_verification** (mustard water-need and mustard rotation option)
- Advisory chunks are written in Bangla, `crop: "rice"`, tagged `seed:v1`; rotation water-need chunks are English and use explicit crop keys.
- Seed command: `npm run seed:knowledge --workspace server`
- The script is idempotent: sources are matched by URL and chunks by `(source, text)`.
- The script calls `KnowledgeChunk.syncIndexes()` because MongoDB's default text-index `language_override` is the field `language`, and these chunks legitimately store `language: "bn"`. The text index uses `language_override: "searchLanguage"` and `default_language: "none"`.

## Verified sources

| Key | Publisher | Title | URL | Language |
| --- | --- | --- | --- | --- |
| `irri-drought` | IRRI | Drought - IRRI Rice Knowledge Bank | http://www.knowledgebank.irri.org/decision-tools/rice-doctor/rice-doctor-fact-sheets/item/drought | en |
| `irri-flooding` | IRRI | Flooding or submergence - IRRI Rice Knowledge Bank | http://www.knowledgebank.irri.org/decision-tools/rice-doctor/rice-doctor-fact-sheets/item/flooding-or-submergence | en |
| `irri-water` | IRRI | How to manage water - IRRI Rice Knowledge Bank | http://www.knowledgebank.irri.org/step-by-step-production/growth/water-management | en |
| `irri-harvesting` | IRRI | Harvesting - IRRI Rice Knowledge Bank | http://www.knowledgebank.irri.org/step-by-step-production/postharvest/harvesting | en |
| `bamis-boro` | BAMIS / DAE | Package & Practices of Cultivation - Boro Paddy | https://www.bamis.gov.bd/en/croppnp/1/all/75/ | en |
| `bamis-bulletin-2025-07-09` | BAMIS / DAE | জাতীয় কৃষি আবহাওয়া বুলেটিন - ০৯ জুলাই ২০২৫ | https://www.bamis.gov.bd/bulletin/view/40899 | bn |
| `ais-khulna-rain` | AIS Khulna | অতিবৃষ্টিজনিত পরিস্থিতি মোকাবিলায় করণীয় | https://ais.khulna.gov.bd/pages/news/6a54a0d477b05242699979a2 | bn |
| `fao-awd` | FAO | Rice farming: saving water through Alternate Wetting Drying (AWD) method | https://sti-portal.fao.org/innovations/rice-farming-saving-water-through-alternate-wetting-drying-awd-method | en |
| `irri-rice-today-heat` | IRRI | Rice feels the heat - Rice Today | https://ricetoday.irri.org/rice-feels-the-heat/ | en |
| `wang-2018-heat-review` | Rice Science (Elsevier) | Research Progress on Heat Stress of Rice at Flowering Stage | https://doi.org/10.1016/j.rsci.2018.06.009 | en |

Licenses are stored on each source row (`CC BY-NC-SA 3.0`, `CC BY-NC-SA 3.0 IGO`, `Government of Bangladesh`, or empty when the publisher page did not state one).

### Rotation and water-need sources

| Key | Publisher | Title | URL |
| --- | --- | --- | --- |
| `fao-56` | FAO | Crop evapotranspiration (FAO Irrigation and Drainage Paper 56) | https://www.fao.org/3/x0490e/x0490e00.htm |
| `fao-56-table-12` | FAO | FAO-56 Chapter 6, Table 12: Single (Kc) crop coefficients | https://www.fao.org/3/x0490e/x0490e0b.htm |
| `bari-annual-2014-15` | BARI | BARI Annual Report 2014-15 | https://objectstorage.ap-dcc-gazipur-1.oraclecloud15.com/n/axvjbnqprylg/b/V2Ministry/o/office-bari/2024/12/804c3d6357cb49c9a81fca252fca2eda.pdf |
| `bjar-mustard-2025` | BJAR | Cropping pattern and varietal evaluation of T. Aman rice-mustard-Boro rice | https://doi.org/10.3329/bjar.v50i4.92406 |
| `sja-crop-sequences` | SJA | Crop sequences and productivity in the southern region of Bangladesh | https://www.banglajol.info/index.php/SJA/article/download/24187/16510 |
| `baj-lentil-mungbean` | BAJ | Productivity and soil fertility of lentil-mungbean-T. Aus-T. Aman cropping pattern | https://doi.org/10.3329/baj.v21i1.39367 |
| `irri-four-crop` | IRRI Rice Today | Modification of nutrient requirements for a four-crop based cropping system | https://ricetoday.irri.org/modification-of-nutrient-requirements-for-a-four-crop-based-cropping-system-to-increase-system-productivity-maintain-soil-fertility-and-achieve-sustainable-intensification/ |

| `barc-frg-2024` | BARC | Fertilizer Recommendation Guide 2024 | https://apps.barc.gov.bd/fertilizer_recommendation/FRG%20English%2030.10.2024.pdf |

The rotation module also uses NASA POWER and MODIS MOD13Q1 NDVI at runtime; those are external observations, not seeded knowledge chunks. See `docs/ROTATION_INTELLIGENCE.md`.

### Rotation chunk metadata

- Water-need chunks: `topic: "water-need"`, `metadata.cropKey`, `metadata.kcInitial`, `metadata.kcMid`, `metadata.kcEnd`, `metadata.kcSource`, `metadata.selectable`.
- Rotation-option chunks: `topic: "rotation-option"`, `metadata.rotationId`, `metadata.sequence`, `metadata.baseline`, `metadata.selectable`, `metadata.sourceQuote`, optional `metadata.dataGaps`.
- Mustard water-need and mustard rotation chunks are `status: "needs_verification"` with `selectable: false`; they are returned only in `needsVerification`, never as suggestions or evaluation inputs.

## Chunk coverage

| Risk | Chunks | Stage coverage |
| --- | --- | --- |
| `heat` | 5 | `flowering` only (matches the rule, which is only active at flowering) |
| `heavy_rain` | 9 | `general` (2), `sowing` (3), `flowering` (2), `harvest` (2) |
| `drought` | 8 | `general` (1), `sowing` (1), `vegetative` (2), `flowering` (4) |
| `cold_wave` | 8 | `general` (1), `sowing` (4), `vegetative` (1), `flowering` (2) |

Retrieval rules: verified chunk + verified source + matching risk type + crop matches `/rice|paddy|ধান/i`; stage-specific chunks are ordered before general chunks; at most 6 chunks are sent to the language model.

Cold-wave general coverage: a stage-independent passage was added from the BAMIS Boro paddy package. It states that cold weather hinders rice growth and that protection and stage-appropriate water management are needed. It does not invent a numeric threshold; stage-specific water depths and temperature effects remain in the existing `sowing`, `vegetative` and `flowering` chunks. This closes the previous gap where a cold-wave farm with unset `crop.stage` retrieved nothing.

## Rejected or unverifiable candidates

These were checked and deliberately **not** seeded:

- BAMIS `/page/315`: the page returns navigation markup only; its heat advisory content is loaded client-side.
- BRRI portal (`brri.portal.gov.bd`): domain unavailable during verification.
- BRRI water-management PDF and JIRCAS PDF: fetched as binary, so the text could not be verified.
- TBS, The Daily Star, Amarsangbad and JagoNews articles: news reporting without a primary agronomic source.
- Rashid & Yasmeen 2018: abstract not retrievable, so claims could not be traced.
- PubMed EMF breeding paper: breeding-oriented, not farm-level advice.
- Jagadish et al. 2007 (`https://doi.org/10.1093/jxb/erm003`): used only as the citation for the heat risk rule; the abstract was not available for a knowledge chunk.

## Adding knowledge

1. Add the source and chunk to `server/src/data/knowledgeSeed.ts`, with the real publisher URL, retrieval date and license.
2. Keep `status` at `needs_verification` until a human reviews the text against the source.
3. Verify it, then run the seed command. Admins can also create and verify rows through `/api/admin/knowledge`.
4. Never add pesticide doses, variety names or numeric claims that are not stated on the cited page. The LLM prompt forbids adding them, and draft validation rejects uncited actions.

## Retrieval-constrained Q&A

`POST /api/advisor/ask` uses `server/src/services/qaRetrieval.ts`, not the rice-only risk-advice retrieval filter.

- Only `KnowledgeChunk.status === "verified"` rows whose populated source is also `verified` and has a URL are eligible.
- The question is tokenized with Unicode letter/number splitting, lowercased, de-duplicated, and filtered through English and Bangla stopwords.
- Terms are scored against chunk text, topic, tags and crop. A matching `cropKey` contributes extra weight via the verified crop catalog and aliases.
- The top 5 scored chunks are used. Zero-score chunks are excluded.
- With no matching chunk, the answer is an explicit refusal (`grounded: false`, `dataGaps: ["NO_VERIFIED_SOURCES"]`), never a guessed agronomy answer.
- Pesticide, insecticide, fungicide, herbicide and chemical-dose questions are escalated before any answer is generated; no dose is provided.
- When an LLM is configured, it receives only the retrieved excerpts and must return source indexes. If validation fails, the service falls back to the verified excerpts. When no LLM is configured, the excerpt fallback is used directly.
- The response cites the source title, publisher, URL, retrieval date and exact chunk text for every source used.
