// ─────────────────────────────────────────────────────────────────────────────
// BPE Interval Tracker — calculation engine
//
// A pure, dependency-free port of the hidden "Engine" sheet from the original
// spreadsheet. Given the four source tables (fields, rounds, closures,
// disruptions) it derives, for every field and every calendar day, the
// interval-day number, the running count of operational ("good") days, and the
// colour classification used by the Gantt. Nothing here touches the network,
// the DOM, or the clock — feed it data, get a schedule back. That makes it
// trivially testable against the spreadsheet's own cached values.
//
// Rules reproduced (see the READ ME sheet):
//   • Effective start date  = round's Start Override, else previous round's
//     effective start + Interval Length (auto-cascade).
//   • Effective duration    = round's Duration Override, else carried forward
//     from the most recent override (Round 1 falls back to Default Duration).
//   • anchor                = the latest round whose effective start ≤ the day.
//   • Interval Day          = day − anchor start + 1 (counts EVERY calendar day).
//   • good days so far       = operational days since the anchor, resetting on
//     Interval Day 1, skipping Sundays, Closures and this field's Disruptions.
//   • A day "counts toward Duration" (GREEN) when it is operational AND its
//     good-day index ≤ the round's Duration.
//   • Deadline day (BOLD+BOX) when Interval Day === Interval Length.
//   • A field stops generating numbers the day after its Program End Date.
// ─────────────────────────────────────────────────────────────────────────────

import { toDayIndex, fromDayIndex, dayOfWeek, addDays } from "./dates.js";

/**
 * Resolve the concrete rounds for a single field, cascading start dates and
 * carrying duration overrides forward, up to (and one past) endDayIndex.
 *
 * @param {{interval_length:number, default_duration:number}} field
 * @param {Array<{round:number, start_override?:string|null, duration_override?:number|null}>} overrides
 * @param {number} endDayIndex  generate rounds until a round starts after this
 * @returns {Array<{round:number, start:string, startIdx:number, duration:number}>}
 */
export function resolveRounds(field, overrides, endDayIndex) {
  const byNum = new Map();
  for (const o of overrides) byNum.set(o.round, o);

  const first = byNum.get(1);
  // A field is inactive until Round 1 has a Start Date — matches the sheet,
  // where the whole field block stays blank until you type Round 1's date.
  if (!first || !first.start_override) return [];

  const interval = field.interval_length;
  const rounds = [];
  let prevStart = null;
  let prevDuration = null;

  for (let n = 1; n <= 5000; n++) {
    const ov = byNum.get(n);

    let start;
    if (ov && ov.start_override) start = ov.start_override;
    else if (n === 1) start = first.start_override;
    else start = addDays(prevStart, interval);

    let duration;
    if (ov && ov.duration_override != null) duration = ov.duration_override;
    else if (n === 1) duration = field.default_duration;
    else duration = prevDuration;

    rounds.push({ round: n, start, startIdx: toDayIndex(start), duration });
    prevStart = start;
    prevDuration = duration;

    if (toDayIndex(start) > endDayIndex) break;
  }
  return rounds;
}

/**
 * Find the anchor round for a given day-index: the round with the greatest
 * effective start that is still ≤ the day. Rounds are assumed ascending by
 * startIdx (the cascade produces that), but we scan defensively so a manually
 * back-dated override still resolves correctly.
 */
function anchorRoundFor(rounds, dayIdx) {
  let anchor = null;
  for (const r of rounds) {
    if (r.startIdx <= dayIdx && (anchor === null || r.startIdx > anchor.startIdx)) {
      anchor = r;
    }
  }
  return anchor;
}

/**
 * Compute the full day-by-day schedule for one field.
 *
 * @returns {Array<DayCell>} one entry per day in [startIso, endIso]
 * @typedef {Object} DayCell
 * @property {string}  date
 * @property {boolean} active           field is running on this day
 * @property {number|null} round        round number in effect
 * @property {number|null} intervalDay  1-based day within the interval
 * @property {number}  duration         round's effective duration
 * @property {number}  goodDays         running operational-day count
 * @property {boolean} isSunday
 * @property {boolean} isWeekend        Saturday or Sunday
 * @property {boolean} isClosure
 * @property {boolean} isDisrupted
 * @property {boolean} isOperational    a day the field can actually work
 * @property {boolean} countsTowardDuration  GREEN: operational & goodDays ≤ duration
 * @property {boolean} isDeadlineDay    intervalDay === interval length
 */
export function computeFieldSchedule(field, overrides, closureSet, disruptionSet, startIso, endIso) {
  const startIdx = toDayIndex(startIso);
  const endIdx = toDayIndex(endIso);
  const rounds = resolveRounds(field, overrides, endIdx);
  const programEndIdx = field.program_end_date ? toDayIndex(field.program_end_date) : null;
  const interval = field.interval_length;

  const cells = [];
  let goodDays = 0;

  for (let idx = startIdx; idx <= endIdx; idx++) {
    const date = fromDayIndex(idx);
    const anchor = rounds.length ? anchorRoundFor(rounds, idx) : null;

    // Inactive: before Round 1 (no anchor yet), or after the Program End Date.
    // Past program end an anchor still exists, and — matching the spreadsheet —
    // its Duration keeps being reported even though the Interval Day blanks out.
    const pastProgramEnd = programEndIdx !== null && idx > programEndIdx;
    if (!anchor || pastProgramEnd) {
      goodDays = 0;
      cells.push(inactiveCell(date, idx, anchor ? anchor.duration : 0));
      continue;
    }

    const intervalDay = idx - anchor.startIdx + 1;
    const dow = dayOfWeek(idx);
    const isSunday = dow === 0;
    const isWeekend = dow === 0 || dow === 6;
    const isClosure = closureSet.has(idx);
    const isDisrupted = disruptionSet.has(idx);
    const isOperational = !isSunday && !isClosure && !isDisrupted;

    // Running good-day count, reset at the start of each interval.
    if (intervalDay === 1) goodDays = isOperational ? 1 : 0;
    else goodDays = goodDays + (isOperational ? 1 : 0);

    cells.push({
      date,
      dayIndex: idx,
      active: true,
      round: anchor.round,
      intervalDay,
      duration: anchor.duration,
      goodDays,
      isSunday,
      isWeekend,
      isClosure,
      isDisrupted,
      isOperational,
      countsTowardDuration: isOperational && goodDays <= anchor.duration,
      isDeadlineDay: intervalDay === interval,
    });
  }
  return cells;
}

function inactiveCell(date, idx, duration = 0) {
  const dow = dayOfWeek(idx);
  return {
    date,
    dayIndex: idx,
    active: false,
    round: null,
    intervalDay: null,
    duration,
    goodDays: 0,
    isSunday: dow === 0,
    isWeekend: dow === 0 || dow === 6,
    isClosure: false,
    isDisrupted: false,
    isOperational: false,
    countsTowardDuration: false,
    isDeadlineDay: false,
  };
}

/**
 * Compute schedules for every field.
 *
 * @param {Object} data
 * @param {Array}  data.fields       [{name, interval_length, default_duration, program_end_date}]
 * @param {Array}  data.rounds       [{field, round, start_override, duration_override}]
 * @param {Array}  data.closures     [{date, reason}]
 * @param {Array}  data.disruptions  [{field, date, reason}]
 * @param {string} startIso
 * @param {string} endIso
 * @returns {Map<string, DayCell[]>} field name -> day cells
 */
export function computeSchedules(data, startIso, endIso) {
  const closureSet = new Set(data.closures.map((c) => toDayIndex(c.date)));

  const roundsByField = new Map();
  for (const r of data.rounds) {
    if (!roundsByField.has(r.field)) roundsByField.set(r.field, []);
    roundsByField.get(r.field).push(r);
  }

  const disruptionsByField = new Map();
  for (const d of data.disruptions) {
    if (!disruptionsByField.has(d.field)) disruptionsByField.set(d.field, new Set());
    disruptionsByField.get(d.field).add(toDayIndex(d.date));
  }

  const result = new Map();
  for (const field of data.fields) {
    if (!field.name) continue;
    const overrides = roundsByField.get(field.name) || [];
    const disruptionSet = disruptionsByField.get(field.name) || new Set();
    result.set(
      field.name,
      computeFieldSchedule(field, overrides, closureSet, disruptionSet, startIso, endIso)
    );
  }
  return result;
}
