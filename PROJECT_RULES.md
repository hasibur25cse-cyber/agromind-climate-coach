# PROJECT_RULES.md

These 8 non-negotiable rules govern the design, development, deployment, and testing of **AgroMind Climate Coach**. Every engineer, agent, and reviewer must uphold them.

---

### Rule 0: Secret Hygiene
- **Never print, echo, log, screenshot, or write into any file or report the contents of `server/.env` or any other secret value** (`MONGODB_URI`, `JWT_SECRET`, `ADMIN_PASSWORD`, `LLM_API_KEY`, session tokens, cookies).
- When verifying that an environment variable is set, print **only its name and whether it is present/non-empty** (for example, `MONGODB_URI: present (non-empty)`), never its value.
- Do not paste secrets into terminal commands that echo arguments, into shell history, into test fixtures, or into generated artifacts such as Lighthouse reports, logs, and screenshots.
- Redact or remove any secret discovered in a tracked file immediately, and report the affected file and line number **without reproducing the value**.

---

### Rule 1: Zero Fabricated Data
- **NO fabricated data** under any circumstances.
- No hard-coded fake numbers, fake farmer profiles, fake testimonials, fake test scores, fake historical data, or simulated crop outcomes anywhere in code, seed scripts, user interface, or documentation.
- If real data is unavailable (e.g. pending weather satellite sync, missing sensor feeds, or uncalculated farm risks), the system must display an honest empty state or an explicit `"Data Unavailable"` message with explanatory context.

### Rule 2: Explicit Provenance and Confidence
- Every computed climate risk metric and every agronomic recommendation must carry:
  1. An explicit **data source citation** (e.g., NASA POWER, BMD, verified agronomic research document).
  2. A verified **calculation / retrieval timestamp**.
  3. A standardized **confidence label** (`low`, `moderate`, `high`) indicating model and data reliability.

### Rule 3: Verified Agronomic Knowledge Only
- Never invent agronomic thresholds, crop stress points, or advice.
- Agronomic advisory logic must draw strictly from curated, cited, and peer-reviewed sources (BARI, BRRI, DAE, FAO, CIMMYT, IRRI, BMD).
- Unverified chunks or rules are flagged with `status: "needs_verification"` and **never exposed to farmers**.

### Rule 4: Bangla-First Localization
- **Bangla (বাংলা)** is the primary, default language of the application UI and farmer-facing messaging.
- English is secondary.
- All user-facing text must be externalized into internationalization dictionaries (`i18n`) without hardcoded UI strings.

### Rule 5: Security & Least-Privilege by Default
- No hardcoded secrets, credentials, or encryption keys in source control.
- Enforce fail-fast environment validation on startup.
- Validate every incoming payload using strict Zod schemas.
- Role-based access control (`farmer`, `officer`, `admin`) strictly enforced at the middleware layer.
- Enforce secure cookie handling (`httpOnly`, `sameSite`, `secure` in production), rate limiting, CORS allowlisting, and MongoDB query sanitization.

### Rule 6: Farmer Data Sovereignty
- Farmers own all their data.
- Explicit informed consent (`dataProcessing: true`) is mandatory during registration and before processing geo-coordinates or farm details.
- Comprehensive data export (`GET /api/me/data-export`) and complete account deletion with cascade (`DELETE /api/me`) must be fully operational and accessible.

### Rule 7: Modular, Typed, Documented & Tested
- Maintain clean modular architecture across monorepo boundaries (`/client`, `/server`, `/shared`).
- Comprehensive TypeScript typing for domain entities, DTOs, and API contracts.
- Automated tests covering authentication, role authorization, domain operations, error conditions, and privacy rights.
