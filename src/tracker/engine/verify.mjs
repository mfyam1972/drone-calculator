// Standalone verification: run the ported engine over the real seed data and
// compare every field/day against the spreadsheet's own cached values.
//
//   node src/tracker/engine/verify.mjs
//
// Exits non-zero on any mismatch so it can gate CI. This is the golden test
// that proves the JS engine reproduces the Excel Engine sheet exactly.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { computeSchedules } from "./engine.js";

const here = dirname(fileURLToPath(import.meta.url));
const seed = JSON.parse(readFileSync(join(here, "__fixtures__/seed_data.json"), "utf8"));
const golden = JSON.parse(readFileSync(join(here, "__fixtures__/golden.json"), "utf8"));

// Golden grid spans the full spreadsheet horizon.
const START = "2026-01-01";
const END = "2027-12-31";

const schedules = computeSchedules(seed, START, END);

let checked = 0;
let mismatches = 0;
const samples = [];

for (const [fieldName, rows] of Object.entries(golden)) {
  const cells = schedules.get(fieldName);
  if (!cells) {
    console.error(`✗ engine produced no schedule for "${fieldName}"`);
    mismatches++;
    continue;
  }
  const byDate = new Map(cells.map((c) => [c.date, c]));

  for (const [date, gInterval, gGood, gDuration] of rows) {
    const cell = byDate.get(date);
    if (!cell) {
      mismatches++;
      continue;
    }
    // Engine already reports null intervalDay / 0 goodDays when inactive, and
    // the anchor's duration regardless — exactly like the spreadsheet rows.
    const eInterval = cell.intervalDay;
    const eGood = cell.goodDays;
    const eDuration = cell.duration;

    checked++;
    if (eInterval !== gInterval || eGood !== gGood || eDuration !== gDuration) {
      mismatches++;
      if (samples.length < 25) {
        samples.push(
          `  ${fieldName} ${date}: interval ${eInterval}/${gInterval}  good ${eGood}/${gGood}  dur ${eDuration}/${gDuration}`
        );
      }
    }
  }
}

console.log(`Checked ${checked} field-days across ${Object.keys(golden).length} fields.`);
if (mismatches === 0) {
  console.log("✓ PASS — engine matches the spreadsheet exactly.");
  process.exit(0);
} else {
  console.error(`✗ FAIL — ${mismatches} mismatches (engine vs spreadsheet):`);
  console.error(samples.join("\n"));
  process.exit(1);
}
