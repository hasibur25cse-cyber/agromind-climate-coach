---
name: verify-then-push
description: Ship AgroMind code or data changes only after local build/tests pass, then independently verify the fetched remote tree, deployment scope, and live behaviour before declaring done. Use for every push to main in the AgroMind Climate Coach repository.
---

# Verify-then-push (AgroMind)

AgroMind is a final project: correctness is never traded for speed. A push
is not "done" when it is uploaded — it is done when the **remote** tree and
the **live** deployment have been independently checked.

## Procedure

### 1. Stage exact file versions
- Work on a branch/worktree; know the exact list of files that will change.
- Cross-check each file before pushing (no stray edits, no leftover debug,
  no secrets — report secret presence by name only, never values).
- Confirm i18n parity: `client/src/i18n/bn.json` and `en.json` key counts
  must match.

### 2. Verify locally
- `npm run build` (all workspaces) must pass.
- Client tests: `npm run test --workspace=client`.
- Server tests on this VM need a writable temp dir and longer timeout:
  `TMPDIR=~/workspace/.tmp-mongo npx vitest run --testTimeout=60000` in
  `server/`.
- **If a server dependency was added or changed:** boot the built server
  once (`node dist/src/server.js`) and hit a route. Mocked tests cannot
  catch import-shape crashes (e.g. web-push v4 has no default export —
  this once crashed production at startup while tests stayed green).
- For data changes, count and inspect the underlying data itself; never
  trust a header comment or summary (the districts file once claimed
  completeness while holding 45 entries for 43 districts).

### 3. Push
- Push the exact staged files. If one step is blocked on approval, park
  that step and keep other work moving; never stall the whole pipeline.

### 4. Verify the remote tree (never trust the push report)
- Fetch `origin/main`; note the new HEAD.
- Diff the fetched remote tree against the verified local tree — it must be
  identical except for known noise (e.g. `package-lock.json` metadata).
- Build and run the full test suites against the **fetched remote tree**
  (e.g. a fresh worktree), not the local one.

### 5. Verify deployment scope
- Vercel deploys the **client only**: client commits get Vercel statuses;
  server-only commits get none — that is expected, not a failure.
- Check HEAD's Vercel status via the GitHub status API. Beware: the
  unauthenticated GitHub API is rate-limited (60/hr, shared IP); a
  "0 statuses" reading may be a rate-limit error — inspect the raw response.
- Verify server changes against the live Render API
  (https://agromind-api-ngj2.onrender.com): health, the changed routes, and
  regression routes (e.g. crop-recommendations, market, community 401 for
  unauthenticated requests).
- Verify the live client (https://agromind-climate-coach.vercel.app)
  returns 200 and the served bundle contains the new strings/assets. Note
  the PWA caches old versions on phones.

### 6. Report honestly
- State HEAD, what was verified, test counts, and any limitation or
  pending manual step (e.g. environment variables the owner must set on
  Render). Disclose mistakes and duplicates plainly.
- Reset the local clone to `origin/main` and clean up worktrees/branches.
