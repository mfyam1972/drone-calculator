// Derived views over the engine output: cell colours and the "What's Due"
// dashboard summary per field.

import { computeSchedules } from "./engine/engine.js";
import { toDayIndex, addDays } from "./engine/dates.js";

export const HORIZON_START = "2026-01-01";
export const HORIZON_END = "2027-12-31";

export function buildSchedules(engineData) {
  return computeSchedules(engineData, HORIZON_START, HORIZON_END);
}

/** Colour class for a Gantt cell, in precedence order. */
export function cellClass(cell) {
  if (!cell || !cell.active) {
    if (cell && cell.isWeekend) return "cell cell-peach cell-inactive";
    return "cell cell-empty";
  }
  const classes = ["cell"];
  if (cell.isClosure) classes.push("cell-red");
  else if (cell.isDisrupted) classes.push("cell-grey");
  else if (cell.countsTowardDuration) classes.push("cell-green");
  else if (cell.isWeekend) classes.push("cell-peach");
  if (cell.isDeadlineDay) classes.push("cell-deadline");
  return classes.join(" ");
}

/**
 * Summarise a field's status as of `todayIso` for the dashboard.
 * Returns null for fields that never became active.
 */
export function fieldSummary(field, cells, todayIso) {
  const todayIdx = toDayIndex(todayIso);
  const byIdx = new Map(cells.map((c) => [c.dayIndex, c]));
  const today = byIdx.get(todayIdx);

  // Has the field started at all / already finished its program?
  const firstActive = cells.find((c) => c.active);
  if (!firstActive) {
    return { field: field.name, state: "inactive", label: "Not started", severity: 0 };
  }
  const programEnded =
    field.program_end_date && todayIdx > toDayIndex(field.program_end_date);
  if (programEnded) {
    return {
      field: field.name,
      state: "complete",
      label: `Program complete (${field.program_end_date})`,
      severity: 0,
    };
  }
  if (!today || !today.active) {
    // Between horizon edges or not yet begun on this exact day.
    const upcoming = cells.find((c) => c.active && c.dayIndex >= todayIdx);
    if (upcoming) {
      return {
        field: field.name,
        state: "upcoming",
        label: `Starts ${upcoming.date}`,
        severity: 0,
      };
    }
    return { field: field.name, state: "inactive", label: "Not active", severity: 0 };
  }

  const interval = field.interval_length;
  const { round, intervalDay, duration, goodDays } = today;
  const daysToDeadline = interval - intervalDay; // calendar days
  const deadlineDate = addDays(today.date, daysToDeadline);
  const workRemaining = Math.max(0, duration - goodDays);

  // Operational days still available in this interval, from tomorrow to the
  // deadline day inclusive (today already counted in goodDays if operational).
  let opDaysAvailable = 0;
  for (const c of cells) {
    if (
      c.active &&
      c.round === round &&
      c.dayIndex > todayIdx &&
      c.intervalDay <= interval &&
      c.isOperational
    ) {
      opDaysAvailable++;
    }
  }

  let state = "ok";
  let severity = 1;
  let label = `Interval day ${intervalDay}/${interval}`;

  if (intervalDay >= interval) {
    state = "deadline";
    severity = 4;
    label = "Deadline TODAY";
  } else if (workRemaining > opDaysAvailable) {
    state = "at-risk";
    severity = 3;
    label = `At risk — ${workRemaining} op-day(s) left to do, only ${opDaysAvailable} before deadline`;
  } else if (daysToDeadline <= 3) {
    state = "due-soon";
    severity = 2;
    label = `Deadline in ${daysToDeadline} day(s) (${deadlineDate})`;
  }

  return {
    field: field.name,
    state,
    severity,
    label,
    round,
    intervalDay,
    interval,
    duration,
    goodDays,
    workRemaining,
    daysToDeadline,
    deadlineDate,
  };
}

export function allSummaries(fields, schedules, todayIso) {
  return fields
    .filter((f) => f.name)
    .map((f) => fieldSummary(f, schedules.get(f.name) || [], todayIso))
    .filter(Boolean)
    .sort((a, b) => b.severity - a.severity);
}
