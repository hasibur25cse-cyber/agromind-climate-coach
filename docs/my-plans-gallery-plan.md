# আমার পরিকল্পনা (My Plans) — admin gallery plan

Requested 2026-12-16. Plan first, then implementation in the same round.

## Goal
An admin-only tab, **আমার পরিকল্পনা**, where the admin keeps a private
gallery of plans: write a plan, attach a photo, a PDF link and a video
link, see everything as a list/gallery, and mark each plan complete.

## Design (additive, main features unharmed)
- **Route (client):** `/admin/my-plans`, inside the existing admin
  `RequireRole` guard; one new nav item for `admin` only.
- **API (server):** `GET/POST /api/admin/my-plans`,
  `PATCH/DELETE /api/admin/my-plans/:id` — every route
  `authenticate` + `roleGuard('admin')`, and every query scoped to the
  signed-in admin (`owner`), so one admin never sees another's plans.
- **Model:** `AdminPlan` — owner, title (≤200), body (≤10000),
  status `planned | in_progress | completed`, `completedAt` (set when
  status becomes completed, cleared otherwise), optional photo,
  optional `pdfUrl`, optional `videoUrl`, `progressPercent` (0–100,
  completed ⇒ 100 and 100 ⇒ completed), optional `deadline`,
  `assignee`, `tags[]`, optional `costAmount` (BDT), and
  `researchLinks[]` (label + http/https URL, max 10), timestamps.
- **Photo:** reuse the community photo pipeline — browser downscale to
  ≤2 MB (`photoToDataUrl`), server magic-byte verification, B2 private
  bucket when configured with presigned read URLs, base64 fallback.
  No new storage, no paid service.
- **PDF / video:** external links only (http/https validated), opened
  in a new tab with `rel="noreferrer"`. Binaries are never stored —
  same rule as community video.
- **UI:** create form (title, body, status, photo picker with preview,
  PDF link, video link), gallery grid of cards (photo, title, status
  badge, body, PDF/video links), status filter, inline status change
  (including "complete"), delete with confirmation. Bangla-first i18n
  with full bn/en parity.
- **Honesty:** only the admin's own entered content is shown; empty
  state is honest; no sample plans are seeded.

## Verification
- Server tests: admin can create/list/update-complete/delete own plan;
  farmer/officer get 403; another admin cannot see or modify it;
  invalid PDF/video URL and spoofed photo bytes are rejected.
- Client tests: page renders form + gallery, complete status shows.
- Build + full client/server suites before any push; push list named
  file by file; live signed-in check remains the user's smoke test.
