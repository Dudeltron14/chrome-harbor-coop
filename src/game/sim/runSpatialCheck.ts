import { CITY_CONFIG } from '../data/cityConfig';
import { createNorthExchange } from '../data/northExchange';
import { validateCitySpatialInvariants } from './spatialValidator';

for (const city of [CITY_CONFIG, createNorthExchange()]) {
  const report = validateCitySpatialInvariants(city);

  console.log(`=== ${city.name} SPATIAL VALIDATION REPORT ===`);
  console.log(
    `Checked: ${report.checkedBuildings} buildings (${report.checkedInteriors} walkable hero interiors), ${report.checkedDecks} garage decks, ${report.checkedPillars} pillars, ${report.checkedRamps} ramps, ${report.checkedBridges} bridges, ${report.checkedGantries} gantries, ${report.checkedSpawns} spawns.`
  );

  if (report.issues.length > 0) {
    for (const issue of report.issues) {
      console.error(`[${issue.severity.toUpperCase()}] ${issue.code} (${issue.entityId}): ${issue.message}`);
    }
  }

  if (!report.passed) {
    console.error('SPATIAL VALIDATION FAILED.');
    process.exitCode = 1;
  } else {
    console.log('SPATIAL VALIDATION PASSED (0 errors).');
  }
}
