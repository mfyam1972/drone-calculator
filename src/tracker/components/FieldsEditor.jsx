import { useState } from "react";

export default function FieldsEditor({ store, canEdit }) {
  const [draft, setDraft] = useState({ name: "", interval_length: 14, default_duration: 4, program_end_date: "" });

  const add = async () => {
    if (!draft.name.trim()) return;
    await store.actions.addField({
      name: draft.name.trim(),
      interval_length: Number(draft.interval_length),
      default_duration: Number(draft.default_duration),
      program_end_date: draft.program_end_date || null,
    });
    setDraft({ name: "", interval_length: 14, default_duration: 4, program_end_date: "" });
  };

  const patch = (id, key, value) => store.actions.updateField(id, { [key]: value });

  return (
    <div className="panel">
      <h2>Fields</h2>
      <p className="sub">The field registry — interval length, default duration and optional program end date. {canEdit ? "" : "Admin only; you have read-only access."}</p>

      <table className="data">
        <thead>
          <tr><th>Name</th><th>Interval (days)</th><th>Default duration</th><th>Program end date</th><th></th></tr>
        </thead>
        <tbody>
          {store.fields.filter((f) => f.name).map((f) => (
            <tr key={f.id}>
              <td>{f.name}</td>
              <td>
                <input type="number" min="1" style={{ width: 70 }} defaultValue={f.interval_length}
                  disabled={!canEdit} onBlur={(e) => patch(f.id, "interval_length", Number(e.target.value))} />
              </td>
              <td>
                <input type="number" min="0" style={{ width: 70 }} defaultValue={f.default_duration}
                  disabled={!canEdit} onBlur={(e) => patch(f.id, "default_duration", Number(e.target.value))} />
              </td>
              <td>
                <input type="date" defaultValue={f.program_end_date || ""}
                  disabled={!canEdit} onBlur={(e) => patch(f.id, "program_end_date", e.target.value || null)} />
              </td>
              <td className="right">
                {canEdit && <button className="btn danger" onClick={() => store.actions.deleteField(f.id)}>Delete</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {canEdit && (
        <div className="row" style={{ marginTop: 16 }}>
          <label className="field">Name
            <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="BPE 2025C" />
          </label>
          <label className="field">Interval
            <input type="number" min="1" style={{ width: 80 }} value={draft.interval_length} onChange={(e) => setDraft({ ...draft, interval_length: e.target.value })} />
          </label>
          <label className="field">Default duration
            <input type="number" min="0" style={{ width: 80 }} value={draft.default_duration} onChange={(e) => setDraft({ ...draft, default_duration: e.target.value })} />
          </label>
          <label className="field">Program end (optional)
            <input type="date" value={draft.program_end_date} onChange={(e) => setDraft({ ...draft, program_end_date: e.target.value })} />
          </label>
          <button className="btn primary" onClick={add}>Add field</button>
        </div>
      )}
    </div>
  );
}
