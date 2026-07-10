import { useState } from "react";

export default function DisruptionsEditor({ store, canEdit }) {
  const fields = store.fields.filter((f) => f.name);
  const [fieldId, setFieldId] = useState(fields[0]?.id || "");
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("No ops on sat");

  const add = async () => {
    if (!fieldId || !date) return;
    await store.actions.addDisruption(fieldId, date, reason);
    setDate("");
  };

  const rows = [...store.disruptions].sort((a, b) =>
    a.date === b.date ? (a.field_name || "").localeCompare(b.field_name || "") : a.date.localeCompare(b.date)
  );

  return (
    <div className="panel">
      <h2>Disruptions</h2>
      <p className="sub">Field-specific ad-hoc missed days (e.g. "No ops on sat"). Excluded from that one field's duration count. {canEdit ? "" : "Read-only for your role."}</p>

      <table className="data">
        <thead><tr><th>Field</th><th>Date</th><th>Reason</th><th></th></tr></thead>
        <tbody>
          {rows.map((d) => (
            <tr key={d.id}>
              <td>{d.field_name}</td>
              <td>{d.date}</td>
              <td>{d.reason}</td>
              <td className="right">{canEdit && <button className="btn danger" onClick={() => store.actions.deleteDisruption(d.id)}>Delete</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {canEdit && (
        <div className="row" style={{ marginTop: 16 }}>
          <label className="field">Field
            <select value={fieldId} onChange={(e) => setFieldId(e.target.value)}>
              {fields.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </label>
          <label className="field">Date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className="field">Reason<input value={reason} onChange={(e) => setReason(e.target.value)} style={{ width: 220 }} /></label>
          <button className="btn primary" onClick={add}>Add disruption</button>
        </div>
      )}
    </div>
  );
}
