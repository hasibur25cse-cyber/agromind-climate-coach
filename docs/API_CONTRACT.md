# API_CONTRACT.md - AgroMind Climate Coach

This document defines the formal API contract for AgroMind Climate Coach.
All endpoints use JSON payloads and responses.
All sample responses below use **placeholder types** (e.g. `<string:objectid>`, `<number:0-100>`), **NOT** fabricated values.

---

## 1. Standard Response & Error Formats

### 1.1 Success Response Wrapper
```json
{
  "success": true,
  "data": "<T>",
  "message": "<string:optional-localized-message>"
}
```

### 1.2 Paginated Success Response Wrapper
```json
{
  "success": true,
  "data": [
    "<T>"
  ],
  "pagination": {
    "total": "<number:integer>",
    "page": "<number:integer>",
    "limit": "<number:integer>",
    "totalPages": "<number:integer>",
    "hasMore": "<boolean>"
  }
}
```

### 1.3 Standard Error Format
```json
{
  "success": false,
  "error": {
    "code": "<string:UPPERCASE_ERROR_CODE>",
    "message": "<string:human-readable-english-or-bangla>",
    "details": [
      {
        "field": "<string:optional-path>",
        "message": "<string:issue-description>"
      }
    ],
    "requestId": "<string:uuid>"
  }
}
```
Standard HTTP Status Codes:
- `200 OK`: Successful retrieval / operation.
- `201 Created`: Resource successfully created.
- `400 Bad Request`: Validation failure or missing consent.
- `401 Unauthorized`: Missing or invalid JWT token.
- `403 Forbidden`: Insufficient role or access rights.
- `404 Not Found`: Target entity not found.
- `409 Conflict`: Unique constraint violation (e.g., duplicate email).
- `429 Too Many Requests`: Rate limit exceeded.
- `500 Internal Server Error`: Unhandled exception.
- `501 Not Implemented`: Planned endpoint stubbed for future integration.

---

## 2. Authentication & Identity (`/api/auth`)

### 2.1 Register
- **Endpoint:** `POST /api/auth/register`
- **Access:** Public (Rate-limited: 5 requests / 15 minutes)
- **Request Body:**
```json
{
  "name": "<string:min-2-chars>",
  "email": "<string:valid-email>",
  "password": "<string:min-8-chars>",
  "role": "<string:'farmer'|'officer'|'admin'>",
  "language": "<string:'bn'|'en'>",
  "phone": "<string:optional-bangladesh-phone>",
  "district": "<string:optional-district-name>",
  "consent": {
    "dataProcessing": "<boolean:must-be-true>"
  }
}
```
- **Response `201 Created`:**
```json
{
  "success": true,
  "data": {
    "user": {
      "id": "<string:objectid>",
      "name": "<string>",
      "email": "<string:email>",
      "role": "<string:'farmer'|'officer'|'admin'>",
      "language": "<string:'bn'|'en'>",
      "phone": "<string|null>",
      "district": "<string|null>",
      "consent": {
        "dataProcessing": "<boolean:true>",
        "acceptedAt": "<string:iso8601-timestamp>"
      },
      "createdAt": "<string:iso8601-timestamp>"
    }
  },
  "message": "<string:registration-success-message>"
}
```
*Note: Sets httpOnly cookie `token` on response.*

### 2.2 Login
- **Endpoint:** `POST /api/auth/login`
- **Access:** Public (Rate-limited: 5 requests / 15 minutes)
- **Request Body:**
```json
{
  "email": "<string:valid-email>",
  "password": "<string>"
}
```
- **Response `200 OK`:**
```json
{
  "success": true,
  "data": {
    "user": {
      "id": "<string:objectid>",
      "name": "<string>",
      "email": "<string:email>",
      "role": "<string:'farmer'|'officer'|'admin'>",
      "language": "<string:'bn'|'en'>"
    },
    "token": "<string:jwt-bearer-token>"
  }
}
```

### 2.3 Logout
- **Endpoint:** `POST /api/auth/logout`
- **Access:** Authenticated
- **Response `200 OK`:** Clears `token` cookie.
```json
{
  "success": true,
  "message": "<string:logged-out-message>"
}
```

### 2.4 Current User
- **Endpoint:** `GET /api/auth/me`
- **Access:** Authenticated
- **Response `200 OK`:**
```json
{
  "success": true,
  "data": {
    "user": {
      "id": "<string:objectid>",
      "name": "<string>",
      "email": "<string:email>",
      "role": "<string:'farmer'|'officer'|'admin'>",
      "language": "<string:'bn'|'en'>",
      "phone": "<string|null>",
      "district": "<string|null>",
      "consent": {
        "dataProcessing": "<boolean>",
        "acceptedAt": "<string:iso8601-timestamp>"
      },
      "createdAt": "<string:iso8601-timestamp>"
    }
  }
}
```

---

## 3. Farm Management (`/api/farms`)

### 3.1 List Farms
- **Endpoint:** `GET /api/farms`
- **Access:** Authenticated (Farmers view own; approved Officers view assigned/district; Admins view all). Unapproved officers receive `403 OFFICER_NOT_APPROVED`.
- **Query Params:** `?page=<number:int>&limit=<number:int>&district=<string>`
- **Response `200 OK`:**
```json
{
  "success": true,
  "data": [
    {
      "id": "<string:objectid>",
      "owner": "<string:objectid>",
      "name": "<string>",
      "location": {
        "type": "Point",
        "coordinates": ["<number:longitude>", "<number:latitude>"]
      },
      "district": "<string>",
      "upazila": "<string>",
      "sizeInDecimal": "<number:optional-decimal-land-units>",
      "crop": {
        "name": "<string>",
        "variety": "<string|null>",
        "plantingDate": "<string:iso8601-date|null>",
        "stage": "<string:'sowing'|'vegetative'|'flowering'|'ripening'|'harvest'|null>"
      },
      "soilType": "<string|null>",
      "soilTest": {
        "ph": "<number:0-14|optional>",
        "organicMatterPercent": "<number:0-100|optional>",
        "nitrogenPpm": "<number:>=0|optional>",
        "phosphorusPpm": "<number:>=0|optional>",
        "potassiumPpm": "<number:>=0|optional>",
        "testedAt": "<string:iso8601-date|optional>"
      },
      "waterSource": "<string|null>",
      "notes": "<string|null>",
      "assignedOfficer": "<string:objectid|null>",
      "createdAt": "<string:iso8601-timestamp>",
      "updatedAt": "<string:iso8601-timestamp>"
    }
  ],
  "pagination": {
    "total": "<number:int>",
    "page": "<number:int>",
    "limit": "<number:int>",
    "totalPages": "<number:int>",
    "hasMore": "<boolean>"
  }
}
```

### 3.2 Create Farm
- **Endpoint:** `POST /api/farms`
- **Access:** Farmer or Admin
- **Request Body:**
```json
{
  "name": "<string:min-1-char>",
  "location": {
    "type": "Point",
    "coordinates": ["<number:longitude-88.0-to-92.7>", "<number:latitude-20.5-to-26.7>"]
  },
  "district": "<string:valid-district-name>",
  "upazila": "<string:valid-upazila-name>",
  "sizeInDecimal": "<number:positive-float-optional>",
  "crop": {
    "name": "<string:crop-name>",
    "variety": "<string:optional>",
    "plantingDate": "<string:iso8601-date-optional>",
    "stage": "<string:'sowing'|'vegetative'|'flowering'|'ripening'|'harvest'|optional>"
  },
  "soilType": "<string:optional>",
  "soilTest": {
    "ph": "<number:0-14|optional>",
    "organicMatterPercent": "<number:0-100|optional>",
    "nitrogenPpm": "<number:>=0|optional>",
    "phosphorusPpm": "<number:>=0|optional>",
    "potassiumPpm": "<number:>=0|optional>",
    "testedAt": "<string:iso8601-date|optional>"
  },
  "waterSource": "<string:optional>",
  "notes": "<string:optional>"
}
```
- **Response `201 Created`:** Farm object.
- `soilTest` is optional and additive. Existing farms without it continue to work; the app stores reported values and never converts them into a fertilizer dose.

### 3.3 Get Farm by ID
- **Endpoint:** `GET /api/farms/:id`
- **Access:** Owner Farmer, approved Officer (district/assignment), or Admin. Unapproved officers receive `403 OFFICER_NOT_APPROVED`.
- **Response `200 OK`:** Farm object.

### 3.4 Update Farm
- **Endpoint:** `PATCH /api/farms/:id`
- **Access:** Owner Farmer or Admin. Officers are read-only and receive `403 FORBIDDEN`.
- **Request Body:** Partial farm fields.
- **Response `200 OK`:** Updated Farm object.

### 3.5 Delete Farm
- **Endpoint:** `DELETE /api/farms/:id`
- **Access:** Owner Farmer or Admin. Officers receive `403 FORBIDDEN`.
- **Cascade:** Deletes the farm's advice feedback, advice records, risk snapshots, and back-tests.
- **Response `200 OK`:**
```json
{
  "success": true,
  "message": "<string:farm-deleted-confirmation>"
}
```

---

## 4. Climate Risk Engine (`/api/farms/:id/risk`)

### 4.1 Get Latest Risk
- **Endpoint:** `GET /api/farms/:id/risk`
- **Access:** Owner Farmer, Assigned Officer, Admin
- **Response `200 OK`:**
```json
{
  "success": true,
  "data": {
    "farmId": "<string:objectid>",
    "computedAt": "<string:iso8601-timestamp>",
    "risks": [
      {
        "riskType": "<string:'heat'|'heavy_rain'|'drought'|'cold_wave'>",
        "level": "<string:'low'|'moderate'|'high'|'unknown'>",
        "score": "<number:0-100|null>",
        "explanation": "<string:bangla-plain-language-explanation>",
        "inputs": {
          "dataThrough": "<string:'YYYY-MM-DD'|null>",
          "stage": "<string|crop-stage|null>",
          "windowStart": "<string:'YYYY-MM-DD'|null>",
          "windowEnd": "<string:'YYYY-MM-DD'|null>",
          "observedValue": "<number|null>",
          "threshold": "<number|null>",
          "unit": "<string|null>",
          "tmax": "<number:celsius|null>",
          "tmin": "<number:celsius|null>",
          "precipitation": "<number:millimeter|null>",
          "rainfall7dMm": "<number:millimeter|null>",
          "consecutiveDryDays": "<number:integer|null>",
          "dataCompletenessPct": "<number:0-100>"
        },
        "ruleVersion": "<string:semver>",
        "ruleId": "<string:verified-rule-id|omitted>",
        "confidence": "<string:'low'|'moderate'|'high'>",
        "dataSources": [
          {
            "name": "<string>",
            "type": "<string:'weather'|'rule'>",
            "url": "<string:url|omitted>",
            "retrievedAt": "<string:iso8601-timestamp>",
            "locationKey": "<string:lat-lng-key|omitted>"
          }
        ]
      }
    ],
    "missingRiskTypes": ["<string:risk-type-without-a-snapshot>"]
  }
}
```

`level` is `unknown` with `score: null` whenever no verified rule applies, the window is incomplete, or the data is insufficient. Never treat `unknown` as `low`. `computedAt` is `null` only when no snapshots exist. `missingRiskTypes` lists risk types that have never been computed for this farm.

### 4.2 Refresh Risk
- **Endpoint:** `POST /api/farms/:id/risk/refresh`
- **Access:** Owner Farmer, Assigned Officer, Admin
- **Response `200 OK`:**
```json
{
  "success": true,
  "data": {
    "farmId": "<string:objectid>",
    "computedAt": "<string:iso8601-timestamp>",
    "dataThrough": "<string:'YYYY-MM-DD'|''>",
    "cacheStatus": "<string:'fresh'|'stale'|'miss'>",
    "completeness": "<number:0-1>",
    "source": "<string:'NASA POWER'>",
    "sourceUrl": "<string:url>",
    "retrievedAt": "<string:iso8601-timestamp>",
    "risks": ["<RiskSnapshot>"]
  }
}
```
Refresh fetches the last 45 days from NASA POWER, evaluates the latest complete day, stores one snapshot per risk type, and records real audit events (`risk_refresh`, plus `risk_alert` for moderate/high). Stale cached weather is reused only when labelled `cacheStatus: "stale"`.

### 4.3 Farm Weather
- **Endpoint:** `GET /api/farms/:id/weather`
- **Access:** Owner Farmer, Assigned Officer, Admin
- **Query Params:** `?start=YYYY-MM-DD&end=YYYY-MM-DD` (optional; both or neither; maximum 90 days; defaults to the last 30 days)
- **Response `200 OK`:**
```json
{
  "success": true,
  "data": {
    "farmId": "<string:objectid>",
    "startDate": "<string:'YYYY-MM-DD'>",
    "endDate": "<string:'YYYY-MM-DD'>",
    "locationKey": "<string:lat-lng-key>",
    "coordinates": { "latitude": "<number>", "longitude": "<number>" },
    "days": [
      {
        "date": "<string:'YYYY-MM-DD'>",
        "tmax": "<number:celsius|null>",
        "tmin": "<number:celsius|null>",
        "precipitation": "<number:millimeter|null>",
        "humidity": "<number:percent|null>",
        "complete": "<boolean>"
      }
    ],
    "units": { "temperature": "°C", "precipitation": "mm", "humidity": "%" },
    "source": "<string:'NASA POWER'>",
    "sourceUrl": "<string:url>",
    "retrievedAt": "<string:iso8601-timestamp>",
    "cacheStatus": "<string:'fresh'|'stale'|'miss'>",
    "completeness": "<number:0-1>",
    "missingDays": ["<string:'YYYY-MM-DD'>"],
    "firstValidDate": "<string:'YYYY-MM-DD'|null>",
    "lastValidDate": "<string:'YYYY-MM-DD'|null>"
  }
}
```
Errors: `400 INVALID_DATE`, `400 INVALID_DATE_RANGE`, `400 WEATHER_RANGE_TOO_LONG`, `502/503 WEATHER_*` when NASA POWER cannot be reached and no real cache exists. Fill values (`-999`) become `null`, never zero.

---

## 5. Agronomic Advisory Engine (`/api/farms/:id/advice` & `/api/advice/:id/feedback`)

### 5.1 Generate Grounded Advice
- **Endpoint:** `POST /api/farms/:id/advice`
- **Access:** Owner Farmer, Assigned Officer, Admin
- **Request Body:**
```json
{
  "language": "<string:'bn'|'en'>"
}
```
- **Response `201 Created`:**
```json
{
  "success": true,
  "data": {
    "id": "<string:objectid>",
    "farmId": "<string:objectid>",
    "riskSnapshotId": "<string:objectid>",
    "language": "<string:'bn'|'en'>",
    "actions": [
      {
        "text": "<string:actionable-grounded-advice-in-bangla>",
        "sourceChunk": "<string:objectid>",
        "sourceUrl": "<string:url-to-scientific-publication>"
      }
    ],
    "whyThisAdvice": "<string:grounded-explanation-linking-weather-and-source>",
    "confidence": "<string:'low'|'moderate'|'high'>",
    "escalatedToOfficer": "<boolean>",
    "createdAt": "<string:iso8601-timestamp>"
  }
}
```

### 5.2 List Advice History
- **Endpoint:** `GET /api/farms/:id/advice`
- **Access:** Owner Farmer, Assigned Officer, Admin
- **Query Params:** `?page=<number:int>&limit=<number:int>`
- **Response `200 OK`:** Paginated array of Advice records.

### 5.3 Submit Advice Feedback
- **Endpoint:** `POST /api/advice/:id/feedback`
- **Access:** Farmer
- **Request Body:**
```json
{
  "followed": "<string:'yes'|'no'|'partly'>",
  "note": "<string:optional-farmer-feedback-text>"
}
```
- **Response `201 Created`:**
```json
{
  "success": true,
  "data": {
    "id": "<string:objectid>",
    "adviceRecord": "<string:objectid>",
    "farmer": "<string:objectid>",
    "followed": "<string:'yes'|'no'|'partly'>",
    "note": "<string|null>",
    "createdAt": "<string:iso8601-timestamp>"
  }
}
```

---

## 6. Proof Engine: Back-testing & Impact Ledger

### 6.1 Run Historical Back-test
- **Endpoint:** `POST /api/farms/:id/backtest`
- **Access:** Owner Farmer, Assigned Officer, Admin
- **Request Body:**
```json
{
  "periodStart": "<string:iso8601-date>",
  "periodEnd": "<string:iso8601-date>"
}
```
- **Response `201 Created`:**
```json
{
  "success": true,
  "data": {
    "runId": "<string:objectid>",
    "farmId": "<string:objectid>",
    "periodStart": "<string:iso8601-date>",
    "periodEnd": "<string:iso8601-date>",
    "alertsCount": "<number:integer>",
    "alerts": [
      {
        "date": "<string:'YYYY-MM-DD'>",
        "riskType": "<string:'heat'|'heavy_rain'|'drought'|'cold_wave'>",
        "level": "<string:'moderate'|'high'>",
        "ruleId": "<string:verified-rule-id>"
      }
    ],
    "dataSource": "<string:'NASA POWER'>",
    "dataSourceUrl": "<string:url>",
    "ruleVersion": "<string:semver>",
    "retrospective": true,
    "daysEvaluated": "<number:integer>",
    "daysMissing": "<number:integer>",
    "createdAt": "<string:iso8601-timestamp>"
  }
}
```
Validation: dates use `YYYY-MM-DD`; `periodEnd` must be before today; period is at most 366 days; NASA POWER starts `1981-01-01`; a 30-day warm-up is fetched but not evaluated. Only verified rules can produce alerts.

### 6.2 Get Back-test Result
- **Endpoint:** `GET /api/farms/:id/backtest/:runId`
- **Access:** Owner Farmer, Assigned Officer, Admin
- **Response `200 OK`:** Single `BacktestRun` object.

### 6.3 Farm Impact Ledger
- **Endpoint:** `GET /api/farms/:id/impact`
- **Access:** Owner Farmer, Assigned Officer, Admin
- **Response `200 OK`:**
```json
{
  "success": true,
  "data": {
    "farmId": "<string:objectid>",
    "totalAlertsSent": "<number:integer>",
    "adviceGivenCount": "<number:integer>",
    "feedbackRecordedCount": "<number:integer>",
    "actionsFollowedSummary": {
      "yes": "<number:integer>",
      "partly": "<number:integer>",
      "no": "<number:integer>"
    },
    "recentAuditEvents": [
      {
        "action": "<string>",
        "at": "<string:iso8601-timestamp>",
        "meta": "<object|null>"
      }
    ],
    "evaluatedAt": "<string:iso8601-timestamp>"
  }
}
```
`totalAlertsSent` counts real `AuditLog` events with action `risk_alert`. `adviceGivenCount` and feedback counts come from stored records only; no money, yield or water savings are estimated.

---

## 7. Extension Officer Portal (`/api/officer`)

District filters are normalized against the canonical district list (`Khulna`) and match English case/whitespace variants and the Bangla name (`খুলনা`). Officers are always limited to their own district; requesting a different district returns `403 FORBIDDEN`. Admins may request any district.

### 7.1 List Assigned Farmers & Farms
- **Endpoint:** `GET /api/officer/farmers`
- **Access:** Officer, Admin
- **Query Params:** `?page=<number:int>&limit=<number:int>&district=<string>`
- **Response `200 OK`:** Paginated list of farmers with farm counts, `highestRiskLevel` and `farmsWithActiveAlerts` computed from real latest snapshots. Officers are scoped to their district or explicit assignments; unapproved officers receive `403 OFFICER_NOT_APPROVED`.

### 7.2 Get Area Risk Overview
- **Endpoint:** `GET /api/officer/area-risk`
- **Access:** Officer, Admin
- **Query Params:** `?district=<string>&upazila=<string>` (admins need a district or upazila)
- **Response `200 OK`:**
```json
{
  "success": true,
  "data": {
    "district": "<string|null>",
    "upazila": "<string|null>",
    "totalFarms": "<number:integer>",
    "farmsWithoutRiskData": "<number:integer>",
    "evaluatedAt": "<string:iso8601-timestamp>",
    "farmsAtRisk": {
      "high": "<number:integer>",
      "moderate": "<number:integer>",
      "low": "<number:integer>",
      "unknown": "<number:integer>"
    },
    "dominantRisks": [
      {
        "riskType": "<string>",
        "count": "<number:integer>"
      }
    ],
    "riskTypes": ["<string:risk-type>"]
  }
}
```
Farms without any snapshot count as `unknown`; they are never counted as low risk.

### 7.3 Get Farm Risks for Map/Table
- **Endpoint:** `GET /api/officer/farm-risks`
- **Access:** Officer, Admin
- **Query Params:** `?district=<string>&upazila=<string>`
- **Response `200 OK`:**
```json
{
  "success": true,
  "data": [
    {
      "farmId": "<string:objectid>",
      "name": "<string>",
      "district": "<string>",
      "upazila": "<string>",
      "coordinates": { "longitude": "<number>", "latitude": "<number>" },
      "crop": "<object>",
      "highestRiskLevel": "<string:'low'|'moderate'|'high'|'unknown'>",
      "levels": {
        "<risk-type>": {
          "level": "<string:'low'|'moderate'|'high'|'unknown'>",
          "score": "<number:0-100|null>",
          "computedAt": "<string:iso8601-timestamp>",
          "ruleId": "<string|omitted>"
        }
      }
    }
  ],
  "meta": { "count": "<number:integer>", "limit": 1000, "evaluatedAt": "<string:iso8601-timestamp>" }
}
```

---

## 8. Admin & Knowledge Base Management (`/api/admin`)

### 8.1 Knowledge Sources & Chunks
- **Endpoints:**
  - `GET /api/admin/knowledge` (List sources & chunks)
  - `POST /api/admin/knowledge` (Create source or chunk)
  - `PATCH /api/admin/knowledge/:id` (Update chunk status / verification)
  - `DELETE /api/admin/knowledge/:id` (Remove source or chunk)
- **Access:** Admin only
- **Create Body (source):**
```json
{
  "kind": "source",
  "title": "<string>",
  "publisher": "<string>",
  "url": "<string:valid-url>",
  "retrievedAt": "<string:iso8601-date:optional>",
  "license": "<string:optional>",
  "language": "<string:'bn'|'en'>",
  "status": "<string:'verified'|'needs_verification'>"
}
```
- **Create Body (chunk):**
```json
{
  "kind": "chunk",
  "source": "<string:objectid>",
  "text": "<string>",
  "language": "<string:'bn'|'en'>",
  "crop": "<string>",
  "topic": "<string>",
  "riskTypes": ["<string:risk-type>"],
  "cropStage": "<string:crop-stage:optional>",
  "status": "<string:'verified'|'needs_verification'>",
  "tags": ["<string>"]
}
```
- **Response `200 OK` / `201 Created`:** Matching KnowledgeSource or KnowledgeChunk schema. Deleting a source cascades to its chunks. `kind` is required; the legacy `type` field is rejected. Duplicate source URLs return `409 DUPLICATE_SOURCE`.

### 8.2 User Management
- **Endpoint:** `GET /api/admin/users`
- **Access:** Admin only
- **Query Params:** `?page=<number:int>&limit=<number:int>&role=<string>`
- **Response `200 OK`:** Paginated User entities including `officerApproved` (passwords omitted).

### 8.3 Approve Officer
- **Endpoint:** `PATCH /api/admin/users/:id/approve-officer`
- **Access:** Admin only
- **Response `200 OK`:** `{ "user": "<User>" }` and an `officer_approve` audit event. Only `role: "officer"` accounts can be approved (`400 INVALID_ROLE` otherwise); unapproved officers are blocked from officer endpoints with `403 OFFICER_NOT_APPROVED`.
- **Idempotency:** Approving an already-approved officer returns `200` with `message: "Officer is already approved"` and writes no additional audit event.

### 8.4 Dashboard Stats
- **Endpoint:** `GET /api/admin/stats`
- **Access:** Admin only
- **Response `200 OK`:** Aggregated platform counters:
```json
{
  "success": true,
  "data": {
    "generatedAt": "<string:iso8601-timestamp>",
    "users": { "total": 0, "farmers": 0, "officers": 0, "admins": 0, "pendingOfficers": 0, "newLast7Days": 0 },
    "farms": { "total": 0, "districtsCovered": 0, "withRiskData": 0, "withoutRiskData": 0 },
    "risks": { "latestByLevel": { "high": 0, "moderate": 0, "low": 0, "unknown": 0 }, "farmsWithActiveAlerts": 0 },
    "advice": { "total": 0, "last7Days": 0, "escalated": 0 },
    "feedback": { "total": 0, "followed": { "yes": 0, "partly": 0, "no": 0 }, "positiveRatePercent": null },
    "knowledge": { "sources": 0, "verifiedSources": 0, "chunks": 0, "verifiedChunks": 0, "chunkVerificationPercent": null },
    "backtests": { "total": 0 },
    "weatherCache": { "entries": 0, "staleEntries": 0, "newestFetchedAt": null }
  }
}
```
Counts are derived only from stored records; unknown/absent risk snapshots are never reported as low risk.

### 8.5 Audit Log
- **Endpoint:** `GET /api/admin/audit-log`
- **Access:** Admin only
- **Query Params:** `?page=<number:int>&limit=<number:int>&action=<string>&entity=<string>&actor=<string>`
- **Response `200 OK`:** Paginated audit entries, newest first, enriched with `actorName` and `actorRole` when the actor is a known user (`"system"` is labelled `System`).

### 8.6 System Health
- **Endpoint:** `GET /api/admin/system-health`
- **Access:** Admin only
- **Response `200 OK`:** `status` (`ok` / `degraded`), database readiness, uptime, version, LLM configuration (provider/model, never the API key), knowledge verification counts, and weather-cache freshness.

---

## 9. Geographic Reference (`/api/geo/districts`)

### 9.1 List Administrative Districts & Upazilas
- **Endpoint:** `GET /api/geo/districts`
- **Access:** Public
- **Provenance / Source:** Open Admin Data (openadmindata.org) - CC-BY-4.0
- **Retrieved At:** 2026-10-21 (see SOURCES.md for full citation)
- **Response `200 OK`:**
```json
{
  "success": true,
  "source": "<string:official-data-source-citation>",
  "retrievedAt": "<string:iso8601-timestamp>",
  "data": [
    {
      "division": "<string:division-name>",
      "district": "<string:district-name>",
      "districtBn": "<string:bangla-district-name>",
      "coordinates": {
        "latitude": "<number:float>",
        "longitude": "<number:float>"
      },
      "upazilas": [
        {
          "name": "<string:upazila-name>",
          "nameBn": "<string:bangla-upazila-name>"
        }
      ]
    }
  ]
}
```

### 9.2 List Verified Crops
- **Endpoint:** `GET /api/geo/crops`
- **Access:** Public
- **Behavior:** Returns only crops that are verified for rotation or fertilizer-dose use. `betel` is fertilizer-alias-only and is not part of the rotation catalog.
- **Provenance / Source:** FAO-56 Table 12, `https://www.fao.org/3/x0490e/x0490e0b.htm`, retrieved 2026-11-10.
- **Response `200 OK`:**
```json
{
  "success": true,
  "source": {
    "name": "FAO-56 Table 12",
    "url": "https://www.fao.org/3/x0490e/x0490e0b.htm",
    "retrievedAt": "2026-11-10T00:00:00.000Z"
  },
  "data": {
    "crops": [
      {
        "key": "<string:crop-key>",
        "nameEn": "<string:crop-name>",
        "nameBn": "<string:bangla-crop-name>",
        "aliases": ["<string:alias>"],
        "kcInitial": "<number:optional>",
        "kcMid": "<number:optional>",
        "kcEnd": "<number:optional>",
        "rotationAvailable": "<boolean>",
        "fertilizerDoseAvailable": "<boolean>"
      }
    ]
  }
}
```

---

## 10. Farmer Data Sovereignty (`/api/me`)

### 10.1 Export All Personal Data
- **Endpoint:** `GET /api/me/data-export`
- **Access:** Authenticated (Farmer / Officer / Admin)
- **Response `200 OK`:** Complete JSON archive of profile, farms, risk history, advice records, and feedback.
```json
{
  "success": true,
  "exportTimestamp": "<string:iso8601-timestamp>",
  "user": "<User>",
  "farms": ["<Farm>"],
  "riskSnapshots": ["<RiskSnapshot>"],
  "adviceRecords": ["<AdviceRecord>"],
  "feedback": ["<AdviceFeedback>"],
  "backtests": ["<BacktestRun>"]
}
```

### 10.2 Delete Account & Cascade Data
- **Endpoint:** `DELETE /api/me`
- **Access:** Authenticated
- **Response `200 OK`:**
```json
{
  "success": true,
  "message": "<string:account-and-associated-data-deleted-confirmation>",
  "deletedCounts": {
    "user": 1,
    "farms": "<number:integer>",
    "risks": "<number:integer>",
    "advice": "<number:integer>",
    "feedback": "<number:integer>",
    "backtests": "<number:integer>"
  }
}
```

---

## 11. System Health (`/api/health`)

### 11.1 System & DB Health
- **Endpoint:** `GET /api/health`
- **Access:** Public
- **Response `200 OK` (when healthy) or `503 Service Unavailable`:**
```json
{
  "status": "<string:'ok'|'degraded'|'error'>",
  "timestamp": "<string:iso8601-timestamp>",
  "database": {
    "status": "<string:'connected'|'disconnected'|'connecting'>",
    "ready": "<boolean>"
  },
  "uptimeSeconds": "<number:float>",
  "version": "<string:semver>"
}
```

---

## 12. Crop Rotation Intelligence (`/api/farms/:id/rotation`)

All rotation routes require authentication and access to the farm (owner, assigned officer, an approved officer in the same district, or admin). Evaluation and export use real NASA POWER history, MODIS NDVI when available, and verified FAO-56 Kc coefficients. See `docs/ROTATION_INTELLIGENCE.md` for the algorithms, data gaps, and limitations.

### 12.1 Suggest Verified Rotations
- **Endpoint:** `POST /api/farms/:id/rotation/suggest`
- **Access:** Authenticated with farm access
- **Body:**
```json
{
  "priority": "max_yield | save_water | improve_soil | reduce_cost",
  "irrigationAccess": "full | limited | rainfed",
  "machinery": "available | not_available"
}
```
All body fields are optional; `priority` defaults to `max_yield`.
- **Response `200 OK`:**
```json
{
  "success": true,
  "data": {
    "baseline": {
      "id": "rotation-rice-fallow-rice",
      "name": "Boro rice - Fallow - T. Aman rice",
      "nameBn": "বোরো ধান - পতিত - আমন ধান",
      "sequence": [
        { "cropName": "Boro rice", "cropKey": "rice", "startMonth": 1, "endMonth": 4 }
      ],
      "baseline": true,
      "cropsPerYear": 2,
      "waterDemandScore": 1,
      "soilBenefit": 0,
      "irrigationDependence": 1,
      "rationaleEn": "<string>",
      "rationaleBn": "<string>",
      "evidence": ["<RotationEvidenceCard>"],
      "dataGaps": ["<string>"]
    },
    "alternatives": ["<RotationSuggestion>"],
    "needsVerification": [
      { "cropKey": "mustard", "cropName": "Mustard", "reason": "NO_MUSTARD_KC" }
    ],
    "rankingBasis": "max_yield",
    "constraints": { "irrigationAccess": "<string|null>", "machinery": "<string|null>" },
    "noteEn": "<string>",
    "noteBn": "<string>"
  }
}
```
The baseline is always returned. At most two alternatives are returned. Ranking heuristics are labelled `assumption` evidence cards.
- **Audit:** `rotation_suggest`
- **Errors:** `404 NOT_FOUND` for an inaccessible farm; `500` if no verified rotation options are seeded.

### 12.2 Create Rotation Plan
- **Endpoint:** `POST /api/farms/:id/rotation`
- **Access:** Authenticated with farm access
- **Body:**
```json
{
  "name": "<string:1-120>",
  "sequence": [
    {
      "cropName": "<string:1-120>",
      "cropKey": "rice | wheat | lentil | mungbean | potato | mustard",
      "variety": "<string:max-120>",
      "startMonth": "<integer:1-12>",
      "endMonth": "<integer:1-12>",
      "waterNeedSource": "<string:max-300>"
    }
  ],
  "priority": "max_yield | save_water | improve_soil | reduce_cost",
  "constraints": {
    "irrigationAccess": "full | limited | rainfed",
    "machinery": "available | not_available"
  },
  "origin": "farmer | suggested",
  "knowledgeChunk": "<24-char-object-id>"
}
```
`sequence` requires 1–6 items. `cropKey` may be omitted when `cropName` is resolvable (`rice`, `paddy`, `boro`, `aman`, `aus`, `ধান`, `wheat`, `গম`, `lentil`, `masur`, `মসুর`, `mungbean`, `mung`, `moong`, `মুগ`, `potato`, `alu`, `আলু`, `mustard`, `sarisha`, `সরিষা`).
`waterNeedSource` is ignored if supplied by the client. The server always stores the source name from the verified FAO-56 water-need chunk. If `knowledgeChunk` is supplied, it must reference a chunk with `status: "verified"`; otherwise the request is rejected.
- **Response `201 Created`:** `{ "success": true, "data": "<RotationPlan>" }`
- **Audit:** `rotation_plan_create`
- **Errors:**
  - `422 CROP_KEY_UNRESOLVED`: one or more crops could not be mapped to a verified key.
  - `422 WATER_NEED_NOT_VERIFIED`: a crop has no verified FAO-56 Kc (for example, mustard).
  - `422 KNOWLEDGE_CHUNK_NOT_VERIFIED`: the attached knowledge chunk is missing, unknown, or not verified.
  - `404 NOT_FOUND`: farm not accessible.

### 12.3 List Rotation Plans
- **Endpoint:** `GET /api/farms/:id/rotation`
- **Access:** Authenticated with farm access
- **Response `200 OK`:** `{ "success": true, "data": ["<RotationPlanWithLatestEvaluation>"] }`, newest first. Each item includes `latestEvaluation` with `evaluatedAt`, `reliability`, `reliabilityScore`, `confidence`, `yearsEvaluated`, `yearsHeld`, `yearsAtRisk`, `yearsFailed`, or `null`.

### 12.4 Get One Rotation Plan
- **Endpoint:** `GET /api/farms/:id/rotation/:planId`
- **Access:** Authenticated with farm access
- **Response `200 OK`:**
```json
{
  "success": true,
  "data": {
    "plan": "<RotationPlan>",
    "evaluation": "<RotationEvaluation|null>"
  }
}
```
- **Errors:** `404 NOT_FOUND` for an unknown plan or a plan belonging to another farm.

### 12.5 List Evaluations
- **Endpoint:** `GET /api/farms/:id/rotation/:planId/evaluations`
- **Access:** Authenticated with farm access
- **Response `200 OK`:** `{ "success": true, "data": ["<RotationEvaluation>"] }`, newest first, maximum 20.

### 12.6 Get Latest Evaluation
- **Endpoint:** `GET /api/farms/:id/rotation/:planId/evaluation`
- **Access:** Authenticated with farm access
- **Response `200 OK`:** `{ "success": true, "data": "<RotationEvaluation>" }`
- **Errors:** `404 NOT_FOUND` when the plan does not exist or has no evaluation.

### 12.7 Evaluate Rotation Plan
- **Endpoint:** `POST /api/farms/:id/rotation/:planId/evaluate`
- **Access:** Authenticated with farm access
- **Body:** none
- **Behavior:** Fetches NASA POWER daily history (1981 to yesterday) and MODIS NDVI (last three years, optional), builds monthly climatology and water budgets, replays the verified risk rules over every complete crop-year, then stores a new `RotationEvaluation`.
- **Response `201 Created`:** `{ "success": true, "data": "<RotationEvaluation>" }`
- **Audit:** `rotation_evaluate`
- **Errors:**
  - `422 CROP_KEY_UNRESOLVED`
  - `422 WATER_NEED_NOT_VERIFIED`
  - `422 EMPTY_SEQUENCE`
  - `422 MONTHLY_CLIMATOLOGY_MISSING`: a growing month has no rainfall or temperature observations; no zero-filled budget is returned.
  - `400 DATE_BEFORE_NASA_POWER_START`: the requested history predates the verified NASA POWER start (`1981-01-01`).
  - `404 NOT_FOUND`
  - NASA POWER upstream errors are forwarded with their upstream status and code.

### 12.8 Export Rotation Plan
- **Endpoint:** `GET /api/farms/:id/rotation/:planId/export`
- **Access:** Authenticated with farm access
- **Behavior:** Requires an existing evaluation. Returns a downloadable JSON file named `rotation-<planId>-<YYYY-MM-DD>.json`.
- **Response `200 OK` (`application/json`):**
```json
{
  "exportedAt": "<string:iso8601-timestamp>",
  "farm": { "id": "<string>", "name": "<string>", "district": "<string>", "upazila": "<string>" },
  "plan": "<RotationPlan>",
  "evaluation": "<RotationEvaluation>",
  "disclaimer": {
    "en": "This is a supporting tool. It does not replace your own judgement or local extension advice.",
    "bn": "এটি একটি সহায়ক টুল। আপনার নিজের বিচার ও স্থানীয় কৃষি কর্মকর্তার পরামর্শের বিকল্প নয়।"
  }
}
```
- **Audit:** `rotation_export`
- **Errors:** `400 EVALUATION_REQUIRED` when the plan has not been evaluated; `404 NOT_FOUND` when the plan does not exist.

### 12.9 Rotation Climate Scenario (Hypothetical)
- **Endpoint:** `POST /api/farms/:id/rotation/:planId/scenario`
- **Access:** Authenticated with farm access
- **Request Body:**
```json
{
  "rainfallChangePercent": "<number:-50-to-50>",
  "temperatureChangeC": "<number:-5-to-5>"
}
```
- **Behavior:** Rebuilds the same evaluation against the farm's real history with the requested deltas applied. It is labelled `Hypothetical scenario — not a forecast` / `কাল্পনিক দৃশ্যকল্প — পূর্বাভাস নয়`.
- **Persistence:** None. No `RotationEvaluation` document is written, and the result never changes saved risk, advice, or impact records.
- **Response `200 OK`:** `{ "success": true, "data": { "hypothetical": true, "labelEn": "...", "labelBn": "...", "scenario": {...}, "evaluation": "<RotationEvaluation>" } }`
- **Audit:** `rotation_scenario` with the requested deltas and `persisted: false`.
- **Edge case:** `{ "rainfallChangePercent": 0, "temperatureChangeC": 0 }` returns the same numeric evaluation as the current baseline. The UI still shows the hypothetical label because the result is not a saved forecast.
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `400 VALIDATION_ERROR` for out-of-range deltas.

### 12.10 Rotation Evaluation Fields
`RotationEvaluation` includes:

- `reliability`: `high | medium | low`
- `reliabilityScore`: `0.7 × heldRatio + 0.3 × waterCoverage`
- `confidence`: `high | medium | low`
- `confidenceReason`: `CONFIDENCE_HIGH | CONFIDENCE_MODERATE | CONFIDENCE_LOW | INSUFFICIENT_HISTORY`
- `yearsEvaluated`, `yearsHeld`, `yearsAtRisk`, `yearsFailed` (crop-years, not calendar years)
- `cropStress[]`: per-crop stress history with `years[]`, each having `outcome`, `evaluated`, `alertCount`, representative `alerts`, and optional `reason`
- `waterBudget[]`: per-crop monthly water budget, including `monthlyBreakdown`, `rainfallMm`, `etoMm`, `waterNeedMm`, `gapMm`, `coverageRatio`, and Kc source
- `waterCoverage`: the minimum per-crop `coverageRatio` (worst crop), not an aggregate rainfall/need ratio. A monsoon crop cannot mask a dry-season deficit.
- `gapPeriods[]`
- `ndvi`: `available`, `composites`, `meanNdvi`, `trend`, dates, source, and `observations[]` (`date`, `ndvi`). The observation series is a 250 m MODIS pixel average, not a field measurement.
- `scorecard`: four axes (`water_resilience`, `yield_stability`, `soil_fertility`, `cost_labor`), each with `status` (`derived | source_backed | insufficient | assumption`), a numeric value or `null`, bilingual display/detail, and an optional source
- `evidenceCards[]`: each labelled `NASA observation | NASA-derived model | research/extension source | farmer-provided | assumption`; every card also carries a bilingual `localVerificationRisk` reminder
- `dataGaps[]`: machine-readable limitation codes (see `docs/ROTATION_INTELLIGENCE.md`)
- `sensitivityNote`: `code`, `params`, `textEn`, `textBn`
- `dataSources[]`
- `ruleVersion`
- `retrospective: true`

Assumptions never increase confidence. An unknown or unavailable input is reported as a data gap, not silently filled.

---

## 13. Fertilizer Compatibility

See `docs/FERTILIZER_SAFETY.md` for verified sources, betel-leaf verification details, the admin-visibility decision, and limitations. Rule version: `1.1.0`.

### 13.1 List Fertilizer Products
- **Endpoint:** `GET /api/farms/:id/fertilizer/products`
- **Access:** Authenticated with farm access
- **Response `200 OK`:**
```json
{
  "success": true,
  "data": {
    "products": [
      {
        "id": "urea",
        "name": "Urea",
        "nameBn": "ইউরিয়া",
        "formula": "CO(NH₂)₂",
        "category": "nitrogen",
        "selectable": true
      }
    ],
    "cropGuidance": [
      {
        "cropKey": "betel",
        "cropName": "Betel leaf",
        "cropNameBn": "পান",
        "status": "caution",
        "ruleId": "betel-organic-manure-decomposed",
        "titleEn": "Use well-decomposed organic manure for betel leaf",
        "titleBn": "পান চাষে জৈব সার ভালোভাবে পচিয়ে ব্যবহার করুন",
        "explanationEn": "...",
        "explanationBn": "...",
        "quote": "জৈব সার ভালোভাবে পচানো।",
        "source": {
          "id": "bamis-betel-leaf",
          "title": "পান (অর্থকরী ফসল) - কৃষি আবহাওয়া তথ্য সেবা",
          "publisher": "Bangladesh Agricultural Weather Information Service (BAMIS), DAE",
          "url": "https://www.bamis.gov.bd/crops/view/11",
          "retrievedAt": "2026-11-11T00:00:00.000Z",
          "status": "verified"
        }
      }
    ],
    "disclaimer": { "en": "...", "bn": "..." },
    "ruleVersion": "1.1.0"
  }
}
```
- `products` contains only selectable products. Ammonium nitrate is present in the internal catalogue but is never returned here.
- `cropGuidance` is `[]` unless the farm crop resolves to a crop with verified guidance (currently betel leaf: `betel`, `betel leaf`, `pan`, `paan`, `পান`, `পানপাতা`, `পান পাতা`).

### 13.2 Check Fertilizer Compatibility
- **Endpoint:** `POST /api/farms/:id/fertilizer/compatibility`
- **Access:** Authenticated with farm access
- **Body:**
```json
{
  "productIds": ["urea"],
  "customProductNames": ["local mystery blend"],
  "fieldCondition": "rain_expected",
  "applicationMethod": "broadcast"
}
```
- `productIds` accepts 1-4 unique selectable IDs.
- `customProductNames` accepts up to 3 free-text names. The combined count of `productIds` plus `customProductNames` must be at least 2.
- Every free-text product is treated as `unknown`; it is never assumed compatible or safe.
- `fieldCondition` is optional: `dry | standing_water | rain_expected`.
- `applicationMethod` is optional: `broadcast | banded | starter`; it is returned as context and does not currently change a rule.
- **Response `200 OK`:** `{ "success": true, "data": "<FertilizerCompatibilityResult>" }` with `status`, `pairs[]`, `applicationCautions[]`, `cropGuidance[]`, `unknownPairs`, `sources[]`, `disclaimer`, `ruleVersion`, `evaluatedAt`, and `input`.
- **Status:** `compatible | caution | incompatible | unknown`. The overall status is the worst status across pairs, application cautions and crop guidance. A pair with no verified rule is `unknown`, never `compatible`.
- **Audit:** `fertilizer_compatibility_check` with product IDs, status, field condition, application method and rule version.
- **Errors:**
  - `422 UNKNOWN_FERTILIZER`: an ID is not in the catalogue.
  - `422 DUPLICATE_FERTILIZER`: the same ID appears twice.
  - `422 FERTILIZER_NOT_SELECTABLE`: the product exists but is not selectable (ammonium nitrate).
  - `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOT_FOUND`: standard access errors.
- **No dose:** the endpoint never returns a fertilizer quantity or application rate.

### 13.3 Interpret a Leaf Colour Chart Reading
- **Endpoint:** `POST /api/farms/:id/fertilizer/lcc`
- **Access:** Authenticated with farm access
- **Body:**
```json
{
  "averageReading": "<number:1-to-5>",
  "establishment": "transplanted",
  "growthStage": "tillering"
}
```
- `establishment`: `transplanted | direct_seeded`.
- **Behavior:** Interprets a manual reading from a printed LCC card against the BRRI Knowledge Bank statement that panels 3–4 are the critical range for most transplanted rice. Direct-seeded rice is `not_applicable` and the response asks for local calibration instead of applying the transplanted threshold.
- **No photo analysis:** camera images are not colour-calibrated and the API accepts no image. A photo can be kept only as a field record.
- **No dose:** the response always has `notDoseRecommendation: true` and never returns a nitrogen quantity.
- **Response `200 OK`:** `{ "success": true, "data": "<LccReadingResult>" }` with `status`, `averageReading`, `criticalRange`, bilingual title/guidance, source, retrieval date, and bilingual disclaimer.
- **Source:** `https://knowledgebank-brri.org/how-to-use-lcc.php` (retrieved 2026-11-15).
- **Audit:** `fertilizer_lcc_check` with reading, establishment, stage, status, and `persisted: false`.
- **Errors:** `400 VALIDATION_ERROR` for a reading outside 1–5; standard `401`, `403`, `404` access errors.

### 13.4 Get FRG 2024 Fertilizer Dose
- **Endpoint:** `GET /api/farms/:id/fertilizer/dosage`
- **Access:** Authenticated with farm access
- **Query:** `soilLevel` (`optimum | medium | low | very_low`, required), `season` (`boro | aus | aman`, optional; required for rice).
- **Behavior:** Resolves the farm crop and returns the verified BARC FRG 2024 nutrient range for the selected soil-test level, plus arithmetic urea/TSP/MOP product equivalents. Values are kg per hectare only; no bigha conversion is performed.
- **Source:** BARC Fertilizer Recommendation Guide 2024, `https://apps.barc.gov.bd/fertilizer_recommendation/FRG%20English%2030.10.2024.pdf`, retrieved 2026-11-10.
- **Response `200 OK`:** `{ "success": true, "data": "<FertilizerDoseResponse>" }` with `available`, `cropKey`, `season`, `soilLevel`, `yieldGoalEn/Bn`, `nutrientTargets`, `productEquivalents[]`, `stages[]`, `source`, bilingual `disclaimer`, and `ruleVersion`.
- **Unavailable:** `available: false` with `reason` when the crop has no verified FRG table (`CROP_DOSE_NOT_AVAILABLE`), the soil level is missing, or a rice season is unresolved.
- **No bigha output:** the endpoint never converts kg/ha to bigha.
- **Audit:** `fertilizer_dosage_lookup` with crop, season, soil level, and `persisted: false`.
- **Errors:** `400 VALIDATION_ERROR` for invalid query values; standard `401`, `403`, `404` access errors.

---

## 14. Retrieval-Constrained Agriculture Q&A (`/api/advisor`)

Answers are limited to verified knowledge chunks. Pesticide, insecticide, fungicide, herbicide, and chemical-dose questions are escalated to local agriculture officer advice and never receive a dose.

### 14.1 Ask an Agriculture Question
- **Endpoint:** `POST /api/advisor/ask`
- **Access:** Authenticated
- **Rate limit:** 20 requests per 15 minutes per authenticated user.
- **Body:**
```json
{
  "question": "<string:3-500-characters>",
  "language": "bn",
  "cropKey": "<string:optional-crop-key>"
}
```
- `language` defaults to `bn`; allowed values are `bn | en`.
- **Response `200 OK`:** `{ "success": true, "data": "<AdvisorAskResult>" }` with `answer`, `language`, `grounded`, `escalated`, optional `escalationReason`, `sources[]`, `dataGaps[]`, and bilingual `disclaimer`.
- **No verified match:** `grounded: false`, `sources: []`, and `dataGaps` includes `NO_VERIFIED_SOURCES`; the answer asks the farmer to consult a local agriculture officer.
- **Chemical dose:** `escalated: true`, `escalationReason: "CHEMICAL_DOSE_ESCALATED"`, and `dataGaps` includes `CHEMICAL_DOSE_NOT_PROVIDED`.
- **Audit:** `advisor_question` with language, crop key, question length, grounded/escalated status, source chunk IDs, and data gaps.
- **Errors:** `400 VALIDATION_ERROR`; `401 UNAUTHORIZED`; `429` when rate-limited.

---

## 15. Farm Notes (`/api/farms/:id/officer-notes` & `/api/farms/:id/notes`)

Two private note streams are attached to a farm: officer advice visible to the farmer, and farmer-only private notes. Neither endpoint calls an LLM. Officer writes are audit-logged. Bodies are trimmed and limited to 2,000 characters.

### 15.1 List Officer Notes
- **Endpoint:** `GET /api/farms/:id/officer-notes`
- **Access:** Farm owner, an approved officer assigned to the farm or to the same district (case/whitespace/Bangla-aware), or an admin.
- **Response `200 OK`:** `{ "success": true, "data": "<OfficerNote[]>" }` sorted oldest first. Each item has `id`, `farm`, `author`, `authorName`, `authorDistrict`, `body`, and `createdAt`.
- **Errors:** `401 UNAUTHORIZED`; `403 FORBIDDEN`; `404 NOT_FOUND`.

### 15.2 Create Officer Note
- **Endpoint:** `POST /api/farms/:id/officer-notes`
- **Access:** Approved officer assigned to the farm or sharing its district. Farmers and admins cannot write.
- **Body:** `{ "body": "<string:1-2000-characters>" }`
- **Response `201 Created`:** `{ "success": true, "data": "<OfficerNote>" }`
- **Audit:** `officer_note_create` on entity `farm` with `noteId`, `authorDistrict`, and `bodyLength` (never the note text).
- **Errors:** `400 VALIDATION_ERROR`; `401 UNAUTHORIZED`; `403 FORBIDDEN` or `403 OFFICER_NOT_APPROVED`; `404 NOT_FOUND`.

### 15.3 List Farmer Notes
- **Endpoint:** `GET /api/farms/:id/notes`
- **Access:** Farm owner only.
- **Response `200 OK`:** `{ "success": true, "data": "<FarmerNote[]>" }` sorted newest first. Each item has `id`, `farm`, `author`, `body`, `createdAt`, and `updatedAt`.
- **Errors:** `401 UNAUTHORIZED`; `403 FORBIDDEN`; `404 NOT_FOUND`.

### 15.4 Create Farmer Note
- **Endpoint:** `POST /api/farms/:id/notes`
- **Access:** Farm owner only.
- **Body:** `{ "body": "<string:1-2000-characters>" }`
- **Response `201 Created`:** `{ "success": true, "data": "<FarmerNote>" }`
- **Errors:** `400 VALIDATION_ERROR`; `401 UNAUTHORIZED`; `403 FORBIDDEN`; `404 NOT_FOUND`.

### 15.5 Update Farmer Note
- **Endpoint:** `PATCH /api/farms/:id/notes/:noteId`
- **Access:** Farm owner and note author only.
- **Body:** `{ "body": "<string:1-2000-characters>" }`
- **Response `200 OK`:** `{ "success": true, "data": "<FarmerNote>" }` with an updated `updatedAt`.
- **Errors:** `400 VALIDATION_ERROR` / `400 INVALID_ID`; `401 UNAUTHORIZED`; `403 FORBIDDEN`; `404 NOT_FOUND`.

### 15.6 Delete Farmer Note
- **Endpoint:** `DELETE /api/farms/:id/notes/:noteId`
- **Access:** Farm owner and note author only.
- **Response `200 OK`:** `{ "success": true, "message": "Note deleted" }`
- **Errors:** `400 INVALID_ID`; `401 UNAUTHORIZED`; `403 FORBIDDEN`; `404 NOT_FOUND`.

## 16. Marketplace (`/api/marketplace`)

Dealer listings, "বিক্রির জন্য" crop-sale listings and equipment-rental
listings behind one API (Round 4, track C; single `/app/marketplace` page).
Listings are **only ever user-created** — nothing is seeded — and every
price/rate is user-entered, never a verified or government-board price.
New and edited listings start `pending`; an admin approves (`approved`,
publicly listed) or hides (`hidden`) them. Requests are plain message
records (order / buyer interest / booking) — **no payment flow**. A new
request notifies the listing owner over the SSE stream
(`marketplace.request.created`, user-scoped) and fires signed webhook
dispatch for the same event type (env-gated by `WEBHOOKS_ENABLED`).
Photos reuse the community media flow (B2 object key + presigned read URL
when configured, else base64, ≤2 MB). The approved public list is cached
for 60s (Redis/memory) and invalidated on every listing mutation. Writes
are rate-limited (30 / 15 min per IP).

- `GET /api/marketplace/listings?type=dealer|sale|equipment&district=&mine=1&all=1`
  — authenticated. Default: approved listings only. `mine=1`: caller's own
  in any status. `all=1`: admin only, everything (moderation).
- `POST /api/marketplace/listings` — authenticated (farmer/officer/admin).
  Body: `{ type, title, district, phone?, description?, products?:
  [{ name, priceTk?, unit? }] (dealer, ≥1, phone required), crop?,
  quantity?, quantityUnit?, expectedPriceTk? (sale), dailyRateTk?
  (equipment), media?: { type: "photo", dataUrl } }`. `201`, status
  `pending`.
- `PATCH /api/marketplace/listings/:id` — owner only; edited listing
  returns to `pending`.
- `DELETE /api/marketplace/listings/:id` — owner or admin; its requests
  are deleted too.
- `PATCH /api/marketplace/listings/:id/moderation` — admin only.
  Body: `{ status: "approved" | "hidden" }`.
- `POST /api/marketplace/listings/:id/requests` — authenticated, not the
  owner, listing must be `approved`. Body: `{ message, contactPhone? }`.
  Kind is derived from the listing type. `201`.
- `GET /api/marketplace/requests?box=inbox|sent` — requests received on
  the caller's listings, or sent by the caller.
- `PATCH /api/marketplace/requests/:id` — recipient only.
  Body: `{ status: "new" | "done" }`.

Errors: `400 VALIDATION_ERROR` / `400 INVALID_MEDIA` / `400 OWN_LISTING`;
`401 UNAUTHORIZED`; `403 FORBIDDEN`; `404 NOT_FOUND`;
`409 LISTING_NOT_OPEN`; `429 TOO_MANY_REQUESTS`.
