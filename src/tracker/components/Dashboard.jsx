import { useMemo } from "react";
import { allSummaries } from "../derive.js";
import { toDayIndex } from "../engine/dates.js";

export default function Dashboard({ store, schedules, today }) {
  const summaries = useMemo(
    () => allSummaries(store.fields, schedules, today),
    [store.fields, schedules, today]
  );

  const attention = summaries.filter((s) => s.severity >= 2);

  // Upcoming closures within the next 30 days.
  const todayIdx = toDayIndex(today);
  const upcomingClosures = store.closures
    .filter((c) => {
      const d = toDayIndex(c.date) - todayIdx;
      return d >= 0 && d <= 30;
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  return (
    <>
      <div className="panel">
        <h2>What's due</h2>
        <p className="sub">As of {today}. Fields needing attention are highlighted; the rest are on track.</p>
        {attention.length === 0 ? (
          <p className="muted">Nothing at risk — all active fields are comfortably within their intervals.</p>
        ) : (
          <div className="cards">
            {attention.map((s) => (
              <SummaryCard key={s.field} s={s} />
            ))}
          </div>
        )}
      </div>

      <div className="panel">
        <h2>All fields</h2>
        <p className="sub">Current interval status for every field.</p>
        <div className="cards">
          {summaries.map((s) => (
            <SummaryCard key={s.field} s={s} />
          ))}
        </div>
      </div>

      <div className="panel">
        <h2>Upcoming closures (next 30 days)</h2>
        {upcomingClosures.length === 0 ? (
          <p className="muted">None.</p>
        ) : (
          <table className="data">
            <thead><tr><th>Date</th><th>Reason</th></tr></thead>
            <tbody>
              {upcomingClosures.map((c) => (
                <tr key={c.id}><td>{c.date}</td><td>{c.reason}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

function SummaryCard({ s }) {
  return (
    <div className={`card sev-${s.severity}`}>
      <div className="name">{s.field}</div>
      <div className="state">{s.label}</div>
      {s.state !== "inactive" && s.state !== "complete" && s.state !== "upcoming" && (
        <div className="metrics">
          <div><b>{s.round ?? "—"}</b>round</div>
          <div><b>{s.goodDays}/{s.duration}</b>op days</div>
          <div><b>{s.daysToDeadline}</b>days to deadline</div>
        </div>
      )}
    </div>
  );
}
