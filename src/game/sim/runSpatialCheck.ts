import { CITY_CONFIG } from '../data/cityConfig';
import { addDowntownPrototype } from '../data/downtownPrototype';
import { validateCitySpatialInvariants } from './spatialValidator';

const city = process.argv.includes('--exchange') ? addDowntownPrototype(CITY_CONFIG) : CITY_CONFIG;
const report = validateCitySpatialInvariants(city);

console.log("=== HARBOR HEAT '86 — TWO-ZONE SPATIAL VALIDATION REPORT ===");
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
  process.exit(1);
}

console.log('SPATIAL VALIDATION PASSED (0 errors).');
