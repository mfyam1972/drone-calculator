import { useMemo, useState } from "react";
import { resolveRounds } from "../engine/engine.js";
import { toDayIndex } from "../engine/dates.js";
import { HORIZON_END } from "../derive.js";

// Editor for a single field's rounds. Effective start dates and durations are
// computed live by the engine; typing an override re-cascades everything below.
export default function RoundPlanEditor({ store, canEdit }) {
  const fields = store.fields.filter((f) => f.name);
  const [fieldName, setFieldName] = useState(fields[0]?.name || "");
  const field = fields.find((f) => f.name === fieldName);

  const overridesByNum = useMemo(() => {
    const m = new Map();
    for (const r of store.rounds.filter((r) => r.field_name === fieldName)) m.set(r.round_number, r);
    return m;
  }, [store.rounds, fieldName]);

  const resolved = useMemo(() => {
    const f = store.fields.find((x) => x.name === fieldName);
    if (!f) return [];
    const engineField = {
      interval_length: f.interval_length,
      default_duration: f.default_duration,
      program_end_date: f.program_end_date || null,
    };
    const overrides = store.rounds
      .filter((r) => r.field_name === fieldName)
      .map((r) => ({ round: r.round_number, start_override: r.start_override, duration_override: r.duration_override }));
    return resolveRounds(engineField, overrides, toDayIndex(HORIZON_END));
  }, [store.fields, store.rounds, fieldName]);

  const save = (roundNumber, key, raw) => {
    const value = key === "duration_override" ? (raw === "" ? null : Number(raw)) : (raw || null);
    store.actions.upsertRound(field.id, roundNumber, { [key]: value });
  };

  if (!field) return <div className="panel"><p className="muted">No fields yet — add one under Fields.</p></div>;

  const hasRound1Start = overridesByNum.get(1)?.start_override;

  return (
    <div className="panel">
      <h2>Round Plan</h2>
      <p className="sub">
        Type Round 1's start to activate a field. Later rounds auto-cascade by the interval unless you set a Start Override;
        a Duration Override carries forward until you change it again. {canEdit ? "" : "Read-only for your role."}
      </p>

      <div className="row" style={{ marginBottom: 14 }}>
        <label className="field">Field
          <select value={fieldName} onChange={(e) => setFieldName(e.target.value)}>
            {fields.map((f) => <option key={f.id} value={f.name}>{f.name}</option>)}
          </select>
        </label>
      </div>

      {!hasRound1Start && (
        <div className="notice">This field is inactive — set Round 1's Start Override below to begin its schedule.</div>
      )}

      <div className="gantt-scroll">
        <table className="data" style={{ minWidth: 720 }}>
          <thead>
            <tr>
              <th>Round</th>
              <th>Effective start</th>
              <th>Start override</th>
              <th>Effective duration</th>
              <th>Duration override</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            {resolved.map((r) => {
              const ov = overridesByNum.get(r.round);
              return (
                <tr key={r.round}>
                  <td>{r.round}</td>
                  <td className="muted">{r.start}</td>
                  <td>
                    <input type="date" defaultValue={ov?.start_override || ""} disabled={!canEdit}
                      key={`s-${r.round}-${ov?.start_override || ""}`}
                      onBlur={(e) => save(r.round, "start_override", e.target.value)} />
                  </td>
                  <td className="muted">{r.duration}</td>
                  <td>
                    <input type="number" min="0" style={{ width: 70 }} defaultValue={ov?.duration_override ?? ""} disabled={!canEdit}
                      key={`d-${r.round}-${ov?.duration_override ?? ""}`}
                      onBlur={(e) => save(r.round, "duration_override", e.target.value)} />
                  </td>
                  <td>
                    <input type="text" defaultValue={ov?.note || ""} disabled={!canEdit} style={{ width: 220 }}
                      key={`n-${r.round}-${ov?.note || ""}`}
                      onBlur={(e) => save(r.round, "note", e.target.value)} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
