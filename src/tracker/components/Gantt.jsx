import { useMemo, useState } from "react";
import { cellClass, HORIZON_START, HORIZON_END } from "../derive.js";
import { toDayIndex, dayOfWeek } from "../engine/dates.js";

const MONTH_NAMES = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const DOW = ["S", "M", "T", "W", "T", "F", "S"];

function monthList() {
  const out = [];
  const start = new Date(HORIZON_START);
  const end = new Date(HORIZON_END);
  for (let y = start.getUTCFullYear(); y <= end.getUTCFullYear(); y++) {
    for (let m = 0; m < 12; m++) out.push({ y, m });
  }
  return out;
}

export default function Gantt({ store, schedules, today }) {
  const months = useMemo(() => monthList(), []);
  const todayMonthKey = today.slice(0, 7);
  const initial = months.findIndex((x) => `${x.y}-${String(x.m + 1).padStart(2, "0")}` === todayMonthKey);
  const [mi, setMi] = useState(initial >= 0 ? initial : 0);
  const { y, m } = months[mi];

  const fields = store.fields.filter((f) => f.name);
  const daysInMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const days = Array.from({ length: daysInMonth }, (_, i) => {
    const iso = `${y}-${String(m + 1).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`;
    return { iso, idx: toDayIndex(iso), dow: dayOfWeek(toDayIndex(iso)) };
  });
  const todayIdx = toDayIndex(today);

  const cellByField = useMemo(() => {
    const map = new Map();
    for (const f of fields) {
      const byIdx = new Map((schedules.get(f.name) || []).map((c) => [c.dayIndex, c]));
      map.set(f.name, byIdx);
    }
    return map;
  }, [fields, schedules]);

  return (
    <div className="panel">
      <div className="gantt-controls">
        <button className="btn" onClick={() => setMi((v) => Math.max(0, v - 1))} disabled={mi === 0}>‹ Prev</button>
        <select value={mi} onChange={(e) => setMi(Number(e.target.value))}>
          {months.map((x, i) => (
            <option key={i} value={i}>{MONTH_NAMES[x.m]} {x.y}</option>
          ))}
        </select>
        <button className="btn" onClick={() => setMi((v) => Math.min(months.length - 1, v + 1))} disabled={mi === months.length - 1}>Next ›</button>
        {initial >= 0 && <button className="btn" onClick={() => setMi(initial)}>Today</button>}
      </div>

      <div className="gantt-scroll">
        <table className="gantt">
          <thead>
            <tr>
              <th className="rowhead">Field \ Day</th>
              {days.map((d) => (
                <th key={d.iso} className={`daynum ${d.idx === todayIdx ? "col-today" : ""}`}>{d.iso.slice(8)}</th>
              ))}
            </tr>
            <tr>
              <th className="rowhead"></th>
              {days.map((d) => (
                <th key={d.iso} className={`dow ${d.dow === 0 || d.dow === 6 ? "we" : ""}`}>{DOW[d.dow]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {fields.map((f) => {
              const byIdx = cellByField.get(f.name);
              return (
                <tr key={f.id}>
                  <td className="rowhead">{f.name}</td>
                  {days.map((d) => {
                    const cell = byIdx.get(d.idx);
                    const cls = cellClass(cell) + (d.idx === todayIdx ? " col-today" : "");
                    const val = cell && cell.active ? cell.intervalDay : "";
                    const title = cell && cell.active
                      ? `${f.name} — ${d.iso}\nRound ${cell.round}, interval day ${cell.intervalDay}/${f.interval_length}\ngood days ${cell.goodDays}/${cell.duration}` +
                        (cell.isClosure ? "\nCLOSURE" : "") +
                        (cell.isDisrupted ? "\nDISRUPTION" : "") +
                        (cell.isDeadlineDay ? "\nDEADLINE DAY" : "")
                      : d.iso;
                    return <td key={d.iso} className={cls} title={title}>{val}</td>;
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="legend">
        <span className="sw"><span className="box" style={{ background: "var(--green)" }} /> counts toward duration</span>
        <span className="sw"><span className="box" style={{ background: "var(--red)" }} /> closure</span>
        <span className="sw"><span className="box" style={{ background: "var(--grey)" }} /> disruption</span>
        <span className="sw"><span className="box" style={{ background: "var(--peach)" }} /> Sat/Sun</span>
        <span className="sw"><span className="box" style={{ border: "2px solid #222" }} /> deadline day</span>
      </div>
    </div>
  );
}
