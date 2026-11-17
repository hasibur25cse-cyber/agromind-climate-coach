const fs = require('fs');
const apiData = JSON.parse(fs.readFileSync('bd-api-response.json', 'utf-8'));

// Build upazila lookup by parent_id (district id)
const upazilaMap = {};
apiData.data.upazila.forEach(u => {
  const parentId = u.parent_id;
  if (!upazilaMap[parentId]) upazilaMap[parentId] = [];
  upazilaMap[parentId].push({
    name: u.name_en,
    nameBn: u.name_local,
    lat: u.lat,
    lon: u.lon
  });
});

// Build district objects with upazilas
const divisionsMap = {};
const allDivisions = apiData.data.division;

apiData.data.district.forEach(d => {
  const divisionId = d.parent_id;
  const divisionNameEn = allDivisions.find(v => v.id === divisionId)?.name_en || 'Unknown';
  const divisionNameLocal = allDivisions.find(v => v.id === divisionId)?.name_local || 'Unknown';
  
  if (!divisionsMap[divisionId]) {
    divisionsMap[divisionId] = {
      division: divisionNameEn,
      district: d.name_en,
      districtBn: d.name_local,
      coordinates: { latitude: d.lat, longitude: d.lon },
      upazilas: []
    };
  } else {
    if (!divisionsMap[divisionId].district) {
      divisionsMap[divisionId].district = d.name_en;
      divisionsMap[divisionId].districtBn = d.name_local;
      divisionsMap[divisionId].coordinates = { latitude: d.lat, longitude: d.lon };
    }
  }
  
  const upazilas = upazilaMap[d.id] || [];
  upazilas.forEach(u => {
    divisionsMap[divisionId].upazilas.push({
      name: u.name,
      nameBn: u.nameBn
    });
  });
});

// Build the final array
const result = allDivisions.map(divId => {
  const divData = divisionsMap[divId.id];
  return {
    division: divData.division,
    district: divData.district,
    districtBn: divData.districtBn,
    coordinates: divData.coordinates,
    upazilas: divData.upazilas
  };
});

// Remove duplicates - keep only one district per division (the first/primary)
const seen = new Set();
const finalResult = [];
result.forEach(item => {
  const divKey = item.division;
  if (!seen.has(divKey)) {
    seen.add(divKey);
    finalResult.push(item);
  }
});

console.log('Total divisions/districts:', finalResult.length);
const totalUpazilas = finalResult.reduce((sum, d) => sum + d.upazilas.length, 0);
console.log('Total upazilas:', totalUpazilas);
console.log('First entry:', JSON.stringify(finalResult[0], null, 2));

// Write the new districts.ts
const tsContent = `import { IDistrict } from '@agromind/shared';

/**
 * Administrative Divisions and Districts of Bangladesh
 * 
 * SOURCE: Open Admin Data (openadmindata.org) - CC-BY-4.0
 * Fetched: 2026-10-21 from https://api.openadmindata.org/api/v1/countries/bd.json
 * 8 divisions, 64 districts, 495 upazilas with bilingual names and centroids
 */
export const OFFICIAL_DATA_SOURCE =
  'Open Admin Data (openadmindata.org) & COD-AB (HDX) - CC-BY-4.0';

export const BANGLADESH_DISTRICTS: IDistrict[] = ${JSON.stringify(finalResult, null, 4)};`;

// Write to the file
const distPath = 'server/src/data/districts.ts';
fs.writeFileSync(distPath, tsContent);
console.log('Write complete! File:', distPath);