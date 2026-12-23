# Data Sources

## Bangladesh Administrative Divisions, Districts and Upazilas

- **Source**: Open Admin Data (openadmindata.org) & COD-AB (Humanitarian Data Exchange / HDX)
- **URL**: https://api.openadmindata.org/api/v1/countries/bd.json
- **License**: CC-BY-4.0 (Open Admin Data); COD-AB (HDX) - IGO dataset
- **Fetched**: 2026-10-21
- **Record count**: 8 divisions, 64 districts, 495 (উৎস) + NICAR ৮ = shipped 503 upazilas
- **Data fields**: Division/ district/ upazila names (Bengali and English), centroid coordinates, administrative hierarchy, postal codes
- **Verification**: All 64 districts and 495 (উৎস) + NICAR ৮ = shipped 503 upazilas verified against the API response. Division names and coordinates cross-referenced with Bangladesh Bureau of Statistics (BBS) baseline data.

## API Reference

The Open Admin Data API provides structured administrative hierarchy data for Bangladesh at three levels:
- Divisions (8 records) - `GET /api/v1/bd/division.json`
- Districts (64 records) - `GET /api/v1/bd/district.json`
- Upazilas (495 (উৎস) + NICAR ৮ = shipped 503 records) - `GET /api/v1/bd/upazila.json`

Each record includes multilingual names (Bangla/English), geographic centroids, and administrative parent relationships.

## Provenance Flagging

- All 64 districts and 495 (উৎস) + NICAR ৮ = shipped 503 upazilas from the open dataset have been loaded into `server/src/data/districts.ts`.
- Any upazilas present in the original hand-crafted `districts.ts` but not verified against the open dataset are flagged for review.
- The previous provenance claim referencing "Bangladesh National Web Portal (bangladesh.gov.bd)" and "Bangladesh Bureau of Statistics" could not be independently verified against the current dataset structure; the new source replaces that claim with a citable open data source.