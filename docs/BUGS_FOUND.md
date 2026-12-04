# Bug Hunt Log

Living record of bugs found during the final QA pass. Every entry includes the
symptom, affected route/file, reproduction steps, severity, and fix status. When
a bug is fixed, the regression test that locks it down is listed.

**Environment:** local development, MongoDB Atlas, server `http://localhost:5000`,
client `http://localhost:5173`. Runtime checks used throwaway accounts that were
deleted through `DELETE /api/me` afterwards.

**Status legend:** `Not fixed` · `Fixed` (with test reference) · `Won't fix`
(with reason)

| ID | Severity | Area | Status |
| --- | --- | --- | --- |
| BUG-01 | High | Authorization | Fixed |
| BUG-02 | High | Authorization | Fixed |
| BUG-03 | Medium | Audit trail | Fixed |
| BUG-04 | Medium | Knowledge base | Fixed |
| BUG-05 | Medium | Data integrity | Fixed |
| BUG-06 | High | Production CSP | Fixed |
| BUG-07 | Medium | Admin UI | Fixed |
| BUG-08 | Low | Admin UI | Fixed |
| BUG-09 | Low | Rate limiting | Fixed |
| BUG-10 | Low | Query correctness | Fixed |
| BUG-11 | Medium | Admin login | Fixed |
| BUG-12 | High | Data integrity | Fixed |
| BUG-13 | Medium | Evidence integrity | Fixed |
| BUG-14 | Medium | NASA POWER boundary | Fixed |
| BUG-15 | Low | Provenance URL | Fixed |
| BUG-16 | High | Water coverage | Fixed |
| BUG-17 | Medium | Localization | Fixed |
| BUG-18 | High | Secret hygiene | Fixed |

---

## BUG-01 — Unapproved officer can read and mutate farm data

- **Severity:** High
- **Route:** `GET /api/farms`, `GET /api/farms/:id`, `PATCH /api/farms/:id`,
  `DELETE /api/farms/:id`
- **File:** `server/src/routes/farm.routes.ts`
- **Symptom:** A freshly registered officer (`officerApproved: false`) receives
  `200` from the farm list, farm detail, and farm update endpoints. Approval is
  only enforced on officer-specific routes and on risk/advice/backtest/impact
  routes (through `getAccessibleFarm`).
- **Reproduction:**
  1. Register an officer with `role: "officer"` (do not approve it).
  2. Create a farm as a farmer in the officer's district.
  3. Call `GET /api/farms` with the officer token → `200` (expected `403
     OFFICER_NOT_APPROVED`).
  4. Call `GET /api/farms/:id` with the officer token → `200`.
  5. Call `PATCH /api/farms/:id` with the officer token → `200`.
- **Impact:** An unapproved account can enumerate and modify farm records,
  bypassing the admin approval gate.
- **Fix:** Apply `roleGuard('farmer', 'officer', 'admin')` to all farm routes so
  unapproved officers are rejected before any handler runs.
- **Regression tests:** `server/tests/farm.test.ts` — "blocks an unapproved
  officer from listing farms", "blocks an unapproved officer from reading farm
  detail".

## BUG-02 — Officers can update and delete farms

- **Severity:** High
- **Route:** `PATCH /api/farms/:id`, `DELETE /api/farms/:id`
- **File:** `server/src/routes/farm.routes.ts`
- **Symptom:** Officers can modify or delete any farm in their district or any
  farm assigned to them. `docs/API_CONTRACT.md` §3.4/§3.5 restricts both actions
  to the **owner farmer or an admin**; officers are read-only.
- **Reproduction:**
  1. Approve an officer in district `Dhaka`.
  2. Create a farm owned by a different farmer in `Dhaka`.
  3. `PATCH /api/farms/:id` with the officer token → `200` (expected `403`).
  4. `DELETE /api/farms/:id` with the officer token → `200` (expected `403`).
- **Impact:** Least-privilege violation; an officer can destroy a farmer's data.
- **Fix:** Restrict `PATCH`/`DELETE` to the farm owner or an admin. Officers keep
  read access to district/assigned farms, matching the contract.
- **Regression tests:** `server/tests/farm.test.ts` — "blocks an approved officer
  from mutating a farm they do not own" (PATCH); the same owner-or-admin check
  guards DELETE.

## BUG-03 — Repeated officer approval writes duplicate audit events

- **Severity:** Medium
- **Route:** `PATCH /api/admin/users/:id/approve-officer`
- **File:** `server/src/routes/admin.routes.ts`
- **Symptom:** Approving the same officer twice returns `200` twice and creates
  two `officer_approve` audit records for a single state change.
- **Reproduction:**
  1. Register an officer.
  2. Call the approval endpoint twice with an admin token.
  3. Query `auditlogs` for `action: "officer_approve"` and the officer's email →
     two documents.
- **Impact:** Inflated audit trail; repeated admin clicks look like multiple
  approvals.
- **Fix:** Treat an already-approved officer as a no-op: return `200` with an
  "already approved" message and do not write another audit event.
- **Regression tests:** `server/tests/admin.test.ts` — "is idempotent when an
  officer is already approved".

## BUG-04 — Duplicate knowledge source URLs are accepted

- **Severity:** Medium
- **Route:** `POST /api/admin/knowledge` (`kind: "source"`)
- **Files:** `server/src/routes/admin.routes.ts`,
  `server/src/models/KnowledgeSource.ts`
- **Symptom:** Posting the same source URL twice returns `201` twice, creating
  duplicate sources and enabling duplicate chunks/citations.
- **Reproduction:**
  1. `POST /api/admin/knowledge` with `kind: "source"` and URL `https://example.org/x`.
  2. Repeat the identical request.
  3. Both responses are `201`.
- **Impact:** Breaks provenance hygiene (Rule 3) and the seed script's
  URL-based idempotency assumption.
- **Fix:** Add a unique index on `KnowledgeSource.url`, pre-check for an existing
  URL, and return `409 DUPLICATE_SOURCE`. The centralized duplicate-key handler
  remains as a race-condition backstop.
- **Regression tests:** `server/tests/admin.test.ts` — "rejects a duplicate
  knowledge source URL with 409".

## BUG-05 — Farm deletion leaves orphaned advice feedback

- **Severity:** Medium
- **Route:** `DELETE /api/farms/:id`
- **File:** `server/src/routes/farm.routes.ts`
- **Symptom:** Deleting a farm removes its `AdviceRecord` documents but not the
  `AdviceFeedback` documents that reference those advice records. Feedback rows
  are left pointing at deleted advice.
- **Reproduction:**
  1. Create a farm, generate advice, submit feedback.
  2. `DELETE /api/farms/:id`.
  3. `AdviceFeedback` still contains the feedback row for the deleted advice.
- **Impact:** Data integrity and data-sovereignty violation; the impact ledger
  and exports can include dangling references.
- **Fix:** Collect the farm's advice record IDs, delete their feedback first,
  then delete advice/risk/backtest records and the farm.
- **Regression tests:** `server/tests/farm.test.ts` — "deletes advice feedback
  for the farm's advice records".

## BUG-06 — Production CSP blocks the map and the theme bootstrap

- **Severity:** High
- **Route:** All production HTML responses (Helmet middleware)
- **Files:** `server/src/app.ts`, `client/index.html`
- **Symptom:** In production the SPA is served by Express with Helmet's default
  CSP. Default `script-src 'self'` blocks the inline theme bootstrap in
  `client/index.html`, and default `img-src 'self' data:` blocks OpenStreetMap
  tiles (`https://{s}.tile.openstreetmap.org`). The map renders blank/grey and
  the pre-paint theme choice fails.
- **Reproduction:**
  1. `npm run build`, then run the server with `NODE_ENV=production`.
  2. Open the officer dashboard map with DevTools console open.
  3. Observe CSP violations for the inline script and tile images.
- **Impact:** Core officer map is unusable in production; theme flashes/ignores
  the saved preference.
- **Fix:** Move the theme bootstrap to `client/public/theme-init.js` (external,
  same-origin) and extend Helmet CSP with
  `img-src 'self' data: https://*.tile.openstreetmap.org`. Keep
  `script-src 'self'`.
- **Verification:** Production-mode browser check (Puppeteer + Chrome against
  `NODE_ENV=production`): no CSP violations, `theme-init.js` served with `200`,
  and the CSP omits `upgrade-insecure-requests` while `CLIENT_URL` is HTTP so
  local production previews load assets normally.

## BUG-07 — Admin area has no overview; `/admin/users` renders the knowledge page

- **Severity:** Medium
- **Route:** `/admin`, `/admin/users`
- **Files:** `client/src/App.tsx`, `client/src/components/layout/AppShell.tsx`
- **Symptom:** `/admin` redirects straight to `/admin/knowledge`. `/admin/users`
  renders `AdminKnowledgePage` (a tab workaround). There is no admin landing page
  showing platform health, counts, or recent audit activity. Sidebar/logo links
  also point at the knowledge page.
- **Impact:** Admins cannot see platform state at a glance; routes are misleading
  and the mobile tab bar has no admin home.
- **Fix:** Add a real `/admin` dashboard, a dedicated `/admin/users` page, and an
  admin home nav item; update logo/header redirects to `/admin`.
- **Regression tests:** `client/tests/admin-dashboard.test.tsx` — renders stats,
  health, pending officers, and the audit feed; `/admin/users` verified in the
  production browser check and captured in `docs/screenshots/admin-users-1280.png`.

## BUG-08 — Admin user list silently truncates at 50 accounts

- **Severity:** Low
- **Route:** `/admin/users` (users tab)
- **File:** `client/src/pages/admin/knowledge.tsx`
- **Symptom:** `useAdminUsers(1, 50, role)` fetches only the first 50 users and
  renders no pagination controls, even though the API is paginated.
- **Impact:** Admins cannot find or approve officers beyond the first page.
- **Fix:** Dedicated users page with page controls, page-size selection, and role
  filter; reset to page 1 when the filter changes.
- **Regression tests:** Manual verification of the dedicated `/admin/users`
  page (role filter, page-size, pagination); production screenshot at
  `docs/screenshots/admin-users-1280.png`.

## BUG-09 — Auth rate limit differs from the documented contract

- **Severity:** Low
- **Route:** `POST /api/auth/register`, `POST /api/auth/login`
- **File:** `server/src/middleware/rateLimiter.ts`
- **Symptom:** The limiter allows 10 attempts per 15 minutes; `docs/API_CONTRACT.md`
  §2.1/§2.2 documents 5 requests per 15 minutes.
- **Impact:** Contract drift; brute-force protection is weaker than documented.
- **Fix:** Set `max: 5` (test mode still bypasses) and keep the shared limiter.
- **Verification:** Limiter configuration review; existing `server/tests/auth.test.ts`
  logs in/registers through the same middleware (test mode bypasses the limit).

## BUG-10 — Officer farm filter uses an undefined district and dead variable

- **Severity:** Low
- **Route:** `GET /api/farms`
- **File:** `server/src/routes/farm.routes.ts`
- **Symptom:** The officer branch builds `officerFilter` but never uses it, then
  sets `$or: [{ district: req.user.district }, ...]`. When an officer has no
  district, the first clause becomes `{ district: undefined }`, which can match
  farms with a missing district. The dead variable also obscures intent.
- **Impact:** Incorrect scope for officers without a district; confusing code.
- **Fix:** Build `$or` from defined clauses only; remove the unused filter.
- **Regression tests:** `server/tests/farm.test.ts` — "scopes an officer without
  a district to assigned farms only".

## BUG-11 — Admin login lands on the farmer dashboard

- **Severity:** Medium
- **Route:** `/login` (post-submit redirect)
- **Files:** `client/src/App.tsx`, `client/src/pages/login.tsx`,
  `client/src/components/layout/PublicLayout.tsx`
- **Symptom:** After an admin logs in, the URL briefly becomes `/admin` but the
  `login` route's authenticated branch immediately navigates to `/app`, so the
  admin ends up on the farmer dashboard. The new admin dashboard was unreachable
  through the primary login flow.
- **Reproduction:**
  1. Log out and open `/login`.
  2. Sign in with an admin account.
  3. Observe the farmer dashboard instead of `/admin`.
- **Impact:** Admins cannot reach the admin area from login; the mobile tab bar
  and sidebar highlight the farmer dashboard.
- **Fix:** Derive a role-aware `home` path (`/admin`, `/officer`, `/app`) in the
  router and use it for the authenticated `/login` and `/register` redirects.
  Public-layout and login-page redirects already used the same role mapping.
- **Verification:** Production browser check (Puppeteer) confirms admin login
  lands on `/admin`.

## BUG-12 — Missing monthly climate data was silently converted to zero

- **Severity:** High
- **Route:** `POST /api/farms/:id/rotation/:planId/evaluate`
- **File:** `server/src/risk/rotationEngine.ts`
- **Symptom:** If a growing month had no rainfall or temperature observations,
  `buildWaterBudget` used `0` for rainfall, ETo and water need. The evaluation
  then displayed a complete-looking water budget and could lower water coverage
  using fabricated zeros.
- **Reproduction:** Evaluate a plan whose growing window includes a month with
  `yearsWithData: 0` and no temperature observations.
- **Impact:** Violates the rule that fill/missing values are never treated as
  zero; can make a safe rotation look water-stressed for the wrong reason.
- **Fix:** Track `temperatureDays` per month and throw
  `422 MONTHLY_CLIMATOLOGY_MISSING` when any growing month lacks rainfall or
  temperature data. No partial or zero-filled budget is returned.
- **Regression tests:** `server/tests/rotationEngine.test.ts` — "refuses to
  fabricate a budget when a growing month has no climate data".

## BUG-13 — Clients could attach unverified knowledge or override the Kc source

- **Severity:** Medium
- **Route:** `POST /api/farms/:id/rotation`
- **File:** `server/src/routes/rotation.routes.ts`
- **Symptom:** The optional `knowledgeChunk` was stored without checking
  `status: "verified"`, and a client-supplied `waterNeedSource` could replace
  the verified FAO-56 source name in the saved plan.
- **Reproduction:** Create a plan with any existing chunk id, or send
  `sequence[0].waterNeedSource: "Unverified claim"`.
- **Impact:** Evidence/provenance integrity; exported plans could carry
  unverified or misleading source labels.
- **Fix:** Reject an unverified/unknown `knowledgeChunk` with
  `422 KNOWLEDGE_CHUNK_NOT_VERIFIED`, and always persist the source name from
  the verified water-need chunk. Client input cannot override it.
- **Regression tests:** `server/tests/rotationRoutes.test.ts` — "rejects an
  unverified knowledge chunk attachment", "always stores the verified
  water-need source, not a client override".

## BUG-14 — NASA POWER requests before 1981 and the earliest back-test warm-up

- **Severity:** Medium
- **Routes:** `GET /api/farms/:id/rotation/:planId/evaluate`,
  `POST /api/farms/:id/backtest`
- **Files:** `server/src/services/nasaPower.ts`,
  `server/src/routes/backtest.routes.ts`
- **Symptom:** History helpers did not reject dates before the verified
  NASA POWER start (`1981-01-01`), so an upstream `422` could leak through. A
  back-test starting on `1981-01-01` also requested 30 warm-up days from
  `1980-12-02`, before the dataset begins.
- **Reproduction:** Call `getDailyHistory`/`getWeatherChunked` with a 1979 or
  December 1980 start; run a back-test with `periodStart: "1981-01-01"`.
- **Impact:** Avoidable upstream failures and confusing error codes at the
  earliest valid date.
- **Fix:** Return `400 DATE_BEFORE_NASA_POWER_START` locally and clamp the
  back-test warm-up to `1981-01-01`.
- **Regression tests:** `server/tests/nasaPower.test.ts` (pre-1981 guards),
  `server/tests/backtest.test.ts` (warm-up clamp).

## BUG-15 — Chunked history evidence pointed only at the first request

- **Severity:** Low
- **Routes:** Rotation evaluation and back-test data-source URLs
- **File:** `server/src/services/nasaPower.ts`
- **Symptom:** A multi-chunk history dataset reported only the first chunk URL
  (for example 1981–1991) as its `sourceUrl`, even though the evaluation used
  the full 1981–present range.
- **Impact:** Provenance URL did not represent the full dataset.
- **Fix:** Report the full requested range URL for chunked datasets. The URL is
  still a real NASA POWER endpoint; the fetch remains chunked internally.
- **Verification:** `server/tests/nasaPower.test.ts` and the existing
  rotation/back-test data-source assertions.

## BUG-16 — Rotation water coverage hid a dry-season crop deficit

- **Severity:** High
- **Route:** `POST /api/farms/:id/rotation/:planId/evaluate`
- **File:** `server/src/risk/rotationEngine.ts`
- **Symptom:** `waterCoverage` was computed from total rainfall divided by
  total crop water need. A monsoon rice crop with a large rainfall surplus
  masked a lentil crop with only 21% coverage, so the evaluation reported
  `waterCoverage: 1` and a 30% reliability contribution while the lentil gap
  was 245 mm.
- **Reproduction:** Evaluate a rice–lentil–mungbean plan at a Bangladesh
  location; rice and mungbean coverage clamp to 1, lentil coverage is ~0.21,
  but the rotation-level value is 1.
- **Impact:** Overstates water security and inflates reliability, contrary to
  the conservative "do not hide a deficit" rule.
- **Fix:** `waterCoverage` is now the minimum per-crop `coverageRatio`; the
  evidence card explicitly says "worst-crop water coverage".
- **Regression tests:** `server/tests/rotationEngine.test.ts` — "reports the
  worst crop water coverage, not a rainfall surplus from another crop".

## BUG-17 — Rotation evaluation and export toasts show raw translation keys

- **Severity:** Medium
- **Route:** Farm detail → Rotation tab
- **Files:** `client/src/pages/app/tabs/RotationTab.tsx`,
  `client/src/i18n/bn.json`, `client/src/i18n/en.json`
- **Symptom:** `rotation.evaluateSuccess`, `rotation.evaluateError`, and
  `rotation.exportError` are referenced by the evaluation and export handlers but
  were missing from both translation files. A successful evaluation, a failed
  evaluation, or a failed export displayed the raw key text instead of a message.
- **Reproduction:**
  1. Open a farm with a saved rotation plan.
  2. Evaluate the plan → success toast shows `rotation.evaluateSuccess`.
  3. Force an evaluation failure → toast shows `rotation.evaluateError`.
  4. Force an export failure → toast shows `rotation.exportError`.
- **Impact:** Bengali and English users see developer-facing keys in
  user-visible feedback, which undermines the bilingual UI.
- **Fix:** Added all three keys to `bn.json` and `en.json`.
- **Regression test:** `client/tests/i18n-keys.test.ts` — asserts that every
  `rotation.*` key used by the client exists in both languages and that the two
  translation files have identical key sets.
- **Verification:** Browser pass confirmed the evaluation success toast and a
  forced export failure toast show translated messages, not raw keys.

## BUG-18 — Lighthouse reports embedded the temporary preview auth cookie

- **Severity:** High
- **Area:** Secret hygiene (Rule 0)
- **Files:** `docs/lighthouse-{admin,advice,dashboard,fertilizer,rotation}-mobile.report.{json,html}`
- **Symptom:** Lighthouse records the run settings it was given, and the
  authenticated mobile runs were launched with `--extra-headers` carrying
  `Cookie: token=<signed JWT>`. The signed session cookie for the throwaway
  `preview@example.invalid` account was therefore written verbatim into each
  tracked JSON/HTML report.
- **Reproduction:** search the report files for the `token=` cookie prefix
  `eyJ`; only the five authenticated mobile reports match (the public landing
  report has no cookie).
- **Impact:** A session token was committed to documentation artifacts, violating
  Rule 0 ("never write session tokens or cookies into generated artifacts such
  as Lighthouse reports"). The JWT payload only contains a deleted preview
  user id, the `farmer`/`admin` role, `preview@example.invalid`, and issue/expiry
  timestamps; `JWT_SECRET` and `MONGODB_URI` values were never exposed.
- **Fix:** Replaced `token=<JWT>` with `token=REDACTED` in all ten affected
  report files, re-validated that every report JSON still parses, and confirmed
  no signed-cookie value remains anywhere in the repository or the temporary
  Lighthouse output.
- **Residual action:** the preview accounts were already deleted. `JWT_SECRET`
  was rotated on 2026-11-17, so any retained copy of the old token is invalid
  and all pre-rotation sessions/cookies are rejected.

---

## BUG-19 - Officer dashboards showed no farms when the stored district spelling differed

- **Severity:** High
- **Area:** Extension officer scoping (`/api/farms`, `/api/officer/*`) and farm detail access
- **Files:** `server/src/routes/officer.routes.ts`, `server/src/routes/farm.routes.ts`,
  `server/src/routes/auth.routes.ts`, `server/src/services/districtScope.ts`,
  `client/src/pages/officer/dashboard.tsx`
- **Symptom:** An approved officer assigned to Khulna saw an empty farmer list,
  zero area-risk totals, and no farm risks. The officer dashboard district
  dropdown also did not identify the officer's own district.
- **Reproduction:** Register an officer with a district typed in a different case
  or script (`khulna` or `খুলনা`), approve the account, create a farm whose
  district is the canonical `Khulna`, then open `/officer`. The officer queries
  compared `district` by exact string equality, so neither `khulna` nor `খুলনা`
  matched `Khulna`. The dashboard additionally initialized its dropdown with the
  raw registration value, which did not match any canonical option value.
- **Impact:** Officers could not see the farms they were responsible for, which
  undermines the extension-officer workflow and could hide climate risks from the
  person expected to act on them.
- **Fix:** Added `server/src/services/districtScope.ts` with case/whitespace/
  Bangla-aware resolution and escaped anchored regex clauses. Registration now
  stores a canonical district. `GET /api/farms`, `/api/officer/farmers`,
  `/api/officer/area-risk`, `/api/officer/farm-risks`, and farm detail access
  now use the shared normalization. Officers remain limited to their own
  district; a genuinely different requested district returns
  `403 FORBIDDEN`. The officer dashboard canonicalizes its initial selection and
  only offers the officer's own district.
- **Regression tests:** `server/tests/officerDistrict.test.ts` (real
  `mongodb-memory-server` data: lowercase and Bangla officer districts see
  canonical `Khulna` farms, while a different district is rejected) and an
  added case-insensitive assertion in `server/tests/farm.test.ts`.

---

## Checked and confirmed healthy

These were investigated during the hunt and did **not** need a fix:

- `GET /api/me/data-export` matches the contract's documented top-level shape
  (`success`, `user`, `farms`, `riskSnapshots`, `adviceRecords`, `feedback`,
  `backtests`); no `data` wrapper is required there.
- `roleGuard` correctly returns `403 OFFICER_NOT_APPROVED` for officer-only
  routes; `getAccessibleFarm` enforces the same rule for risk, advice, backtest,
  and impact routes.
- Advice generation and back-test buttons use the shared `Button` `loading`
  prop, which disables the control while the mutation is pending.
- Service worker caches only same-origin static assets and explicitly skips
  `/api/`, so authenticated API data is never cached.
- Deleting an account (`DELETE /api/me`) already cascades feedback, advice,
  risk, backtest, farms, and the user.
