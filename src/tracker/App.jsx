import { useMemo, useState } from "react";
import { useDataStore } from "./store.js";
import { buildSchedules } from "./derive.js";
import Auth from "./components/Auth.jsx";
import Dashboard from "./components/Dashboard.jsx";
import Gantt from "./components/Gantt.jsx";
import FieldsEditor from "./components/FieldsEditor.jsx";
import RoundPlanEditor from "./components/RoundPlanEditor.jsx";
import ClosuresEditor from "./components/ClosuresEditor.jsx";
import DisruptionsEditor from "./components/DisruptionsEditor.jsx";

const TABS = [
  { key: "dashboard", label: "What's Due" },
  { key: "gantt", label: "Gantt" },
  { key: "rounds", label: "Round Plan" },
  { key: "fields", label: "Fields" },
  { key: "closures", label: "Closures" },
  { key: "disruptions", label: "Disruptions" },
];

export default function App() {
  const store = useDataStore();
  const [tab, setTab] = useState("dashboard");

  const schedules = useMemo(() => buildSchedules(store.engineData), [store.engineData]);
  const today = new Date().toISOString().slice(0, 10);

  if (!store.ready) return <div className="app"><p className="muted" style={{ marginTop: 60 }}>Loading…</p></div>;
  if (store.mode === "supabase" && !store.session) return <Auth />;

  const canEditFields = store.role === "admin";
  const canEditOps = store.role === "admin" || store.role === "ops";

  return (
    <div className="app">
      <div className="topbar">
        <h1>BPE Interval Tracker</h1>
        <span className={`badge mode-${store.mode}`}>
          {store.mode === "local" ? "Local demo" : "Live"}
        </span>
        <span className="badge role">{store.role}</span>
        <div className="spacer" />
        {store.mode === "supabase" ? (
          <button className="btn" onClick={store.signOut}>Sign out</button>
        ) : (
          <button className="btn" onClick={store.actions.resetLocal}>Reset demo data</button>
        )}
      </div>

      {store.mode === "local" && (
        <div className="notice">
          Running in <b>local demo mode</b> — data lives in this browser, seeded with the real BPE dataset.
          Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to connect the multi-user backend.
        </div>
      )}

      <div className="tabs">
        {TABS.map((t) => (
          <button
            key={t.key}
            className={`tab ${tab === t.key ? "active" : ""}`}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "dashboard" && <Dashboard store={store} schedules={schedules} today={today} onOpenField={() => setTab("gantt")} />}
      {tab === "gantt" && <Gantt store={store} schedules={schedules} today={today} />}
      {tab === "rounds" && <RoundPlanEditor store={store} schedules={schedules} canEdit={canEditOps} />}
      {tab === "fields" && <FieldsEditor store={store} canEdit={canEditFields} />}
      {tab === "closures" && <ClosuresEditor store={store} canEdit={canEditOps} />}
      {tab === "disruptions" && <DisruptionsEditor store={store} canEdit={canEditOps} />}
    </div>
  );
}
