import { useState } from "react";

export default function ClosuresEditor({ store, canEdit }) {
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");

  const add = async () => {
    if (!date) return;
    await store.actions.addClosure(date, reason);
    setDate(""); setReason("");
  };

  const rows = [...store.closures].sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="panel">
      <h2>Closures</h2>
      <p className="sub">Company-wide non-operational dates (public holidays). Excluded from every field's duration count. {canEdit ? "" : "Read-only for your role."}</p>

      <table className="data">
        <thead><tr><th>Date</th><th>Reason</th><th></th></tr></thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id}>
              <td>{c.date}</td>
              <td>
                <input defaultValue={c.reason || ""} disabled={!canEdit} style={{ width: 320 }}
                  onBlur={(e) => store.actions.updateClosure(c.id, { reason: e.target.value })} />
              </td>
              <td className="right">{canEdit && <button className="btn danger" onClick={() => store.actions.deleteClosure(c.id)}>Delete</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {canEdit && (
        <div className="row" style={{ marginTop: 16 }}>
          <label className="field">Date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className="field">Reason<input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Public holiday" style={{ width: 260 }} /></label>
          <button className="btn primary" onClick={add}>Add closure</button>
        </div>
      )}
    </div>
  );
}
