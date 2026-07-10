// ─────────────────────────────────────────────────────────────────────────────
// Data store — one hook, two backends.
//
//   • Supabase configured  → live Postgres with auth, RLS and realtime sync.
//   • Not configured       → local demo mode: the real BPE dataset lives in the
//     browser (localStorage), everyone is treated as admin, and edits persist
//     locally. Lets you try the whole app with zero backend setup.
//
// Both expose the same shape so the UI never branches on backend:
//   { ready, mode, role, session, fields, rounds, closures, disruptions,
//     engineData, actions, signOut }
// ─────────────────────────────────────────────────────────────────────────────

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase, isSupabaseConfigured } from "./supabase.js";
import seed from "./engine/__fixtures__/seed_data.json";

const LOCAL_KEY = "bpe-tracker-local-v1";

// ── Normalisation ────────────────────────────────────────────────────────────
// The engine wants field *names*; the DB stores field_ids. Build the engine's
// input shape from whichever backend's rows.
function toEngineData({ fields, rounds, closures, disruptions }) {
  return {
    fields: fields.map((f) => ({
      name: f.name,
      interval_length: f.interval_length,
      default_duration: f.default_duration,
      program_end_date: f.program_end_date || null,
    })),
    rounds: rounds.map((r) => ({
      field: r.field_name,
      round: r.round_number,
      start_override: r.start_override || null,
      duration_override: r.duration_override ?? null,
    })),
    closures: closures.map((c) => ({ date: c.date, reason: c.reason })),
    disruptions: disruptions.map((d) => ({
      field: d.field_name,
      date: d.date,
      reason: d.reason,
    })),
  };
}

// ── Local demo seed ──────────────────────────────────────────────────────────
function buildLocalSeed() {
  const uid = () => crypto.randomUUID();
  const fields = seed.fields.map((f, i) => ({
    id: uid(),
    name: f.name,
    interval_length: f.interval_length,
    default_duration: f.default_duration,
    program_end_date: f.program_end_date || null,
    notes: null,
    sort_order: i,
  }));
  const byName = new Map(fields.map((f) => [f.name, f.id]));
  const rounds = seed.rounds.map((r) => ({
    id: uid(),
    field_id: byName.get(r.field),
    field_name: r.field,
    round_number: r.round,
    start_override: r.start_override || null,
    duration_override: r.duration_override ?? null,
    note: r.note || null,
  }));
  const closures = seed.closures.map((c) => ({ id: uid(), date: c.date, reason: c.reason }));
  const disruptions = seed.disruptions.map((d) => ({
    id: uid(),
    field_id: byName.get(d.field),
    field_name: d.field,
    date: d.date,
    reason: d.reason,
  }));
  return { fields, rounds, closures, disruptions };
}

function loadLocal() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* fall through to fresh seed */
  }
  const fresh = buildLocalSeed();
  localStorage.setItem(LOCAL_KEY, JSON.stringify(fresh));
  return fresh;
}

function saveLocal(state) {
  localStorage.setItem(
    LOCAL_KEY,
    JSON.stringify({
      fields: state.fields,
      rounds: state.rounds,
      closures: state.closures,
      disruptions: state.disruptions,
    })
  );
}

// ── The hook ─────────────────────────────────────────────────────────────────
export function useDataStore() {
  const mode = isSupabaseConfigured ? "supabase" : "local";
  // Local mode is ready immediately with seeded data; Supabase mode boots async.
  const [ready, setReady] = useState(mode === "local");
  const [session, setSession] = useState(null);
  const [role, setRole] = useState(mode === "local" ? "admin" : "viewer");
  const [tables, setTables] = useState(() =>
    mode === "local" ? loadLocal() : { fields: [], rounds: [], closures: [], disruptions: [] }
  );

  // Persist local-mode edits whenever the data changes (never for Supabase).
  useEffect(() => {
    if (mode === "local" && ready) saveLocal(tables);
  }, [mode, ready, tables]);

  // ── Supabase: fetch everything (small dataset) and join field names ────────
  const fetchAll = useCallback(async () => {
    const [f, r, c, d] = await Promise.all([
      supabase.from("fields").select("*").order("sort_order"),
      supabase.from("rounds").select("*").order("round_number"),
      supabase.from("closures").select("*").order("date"),
      supabase.from("disruptions").select("*").order("date"),
    ]);
    const nameById = new Map((f.data || []).map((x) => [x.id, x.name]));
    setTables({
      fields: f.data || [],
      rounds: (r.data || []).map((x) => ({ ...x, field_name: nameById.get(x.field_id) })),
      closures: c.data || [],
      disruptions: (d.data || []).map((x) => ({ ...x, field_name: nameById.get(x.field_id) })),
    });
  }, []);

  // ── Boot ───────────────────────────────────────────────────────────────────
  useEffect(() => {
    let unsub = () => {};
    // Local mode is already seeded via lazy state init — nothing to boot.
    if (mode === "local") return unsub;

    // Supabase: track auth, load data + role, subscribe to realtime.
    const init = async () => {
      const { data } = await supabase.auth.getSession();
      setSession(data.session);
      if (data.session) {
        await loadRoleAndData();
      }
      setReady(true);
    };

    const loadRoleAndData = async () => {
      const { data: prof } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", (await supabase.auth.getUser()).data.user?.id)
        .maybeSingle();
      setRole(prof?.role || "viewer");
      await fetchAll();
    };

    const { data: authSub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      if (s) loadRoleAndData();
      else setRole("viewer");
    });

    // Realtime: any change to a source table re-pulls the (small) dataset.
    const channel = supabase
      .channel("bpe-tracker")
      .on("postgres_changes", { event: "*", schema: "public" }, () => {
        fetchAll();
      })
      .subscribe();

    init();
    unsub = () => {
      authSub.subscription.unsubscribe();
      supabase.removeChannel(channel);
    };
    return unsub;
  }, [mode, fetchAll]);

  // ── Mutations ────────────────────────────────────────────────────────────────
  // Local mode mutates in-memory state; Supabase mode writes then relies on the
  // realtime subscription (plus an immediate refetch) to refresh.
  const localMutate = useCallback((fn) => {
    setTables((prev) => {
      const next = fn(structuredCloneSafe(prev));
      // keep field_name joins fresh
      const nameById = new Map(next.fields.map((f) => [f.id, f.name]));
      next.rounds = next.rounds.map((r) => ({ ...r, field_name: nameById.get(r.field_id) }));
      next.disruptions = next.disruptions.map((d) => ({ ...d, field_name: nameById.get(d.field_id) }));
      return next;
    });
  }, []);

  const actions = useMemo(
    () => makeActions({ mode, localMutate, fetchAll }),
    [mode, localMutate, fetchAll]
  );

  const signOut = useCallback(async () => {
    if (mode === "supabase") await supabase.auth.signOut();
  }, [mode]);

  const engineData = useMemo(() => toEngineData(tables), [tables]);

  return {
    ready,
    mode,
    role,
    session,
    fields: tables.fields,
    rounds: tables.rounds,
    closures: tables.closures,
    disruptions: tables.disruptions,
    engineData,
    actions,
    signOut,
    refresh: mode === "supabase" ? fetchAll : () => {},
  };
}

function structuredCloneSafe(obj) {
  return {
    fields: obj.fields.map((x) => ({ ...x })),
    rounds: obj.rounds.map((x) => ({ ...x })),
    closures: obj.closures.map((x) => ({ ...x })),
    disruptions: obj.disruptions.map((x) => ({ ...x })),
  };
}

// ── Action factory ───────────────────────────────────────────────────────────
function makeActions({ mode, localMutate, fetchAll }) {
  const sb = mode === "supabase";
  const uid = () => crypto.randomUUID();

  const after = async (promise) => {
    const { error } = await promise;
    if (error) throw error;
    await fetchAll();
  };

  return {
    // Fields
    async addField(f) {
      if (sb) return after(supabase.from("fields").insert(f));
      localMutate((s) => {
        s.fields.push({ id: uid(), sort_order: s.fields.length, notes: null, ...f });
        return s;
      });
    },
    async updateField(id, patch) {
      if (sb) return after(supabase.from("fields").update(patch).eq("id", id));
      localMutate((s) => {
        s.fields = s.fields.map((f) => (f.id === id ? { ...f, ...patch } : f));
        return s;
      });
    },
    async deleteField(id) {
      if (sb) return after(supabase.from("fields").delete().eq("id", id));
      localMutate((s) => {
        s.fields = s.fields.filter((f) => f.id !== id);
        s.rounds = s.rounds.filter((r) => r.field_id !== id);
        s.disruptions = s.disruptions.filter((d) => d.field_id !== id);
        return s;
      });
    },

    // Rounds (upsert by field_id + round_number)
    async upsertRound(field_id, round_number, patch) {
      if (sb) {
        return after(
          supabase
            .from("rounds")
            .upsert({ field_id, round_number, ...patch }, { onConflict: "field_id,round_number" })
        );
      }
      localMutate((s) => {
        const existing = s.rounds.find(
          (r) => r.field_id === field_id && r.round_number === round_number
        );
        if (existing) {
          s.rounds = s.rounds.map((r) => (r === existing ? { ...r, ...patch } : r));
        } else {
          s.rounds.push({ id: uid(), field_id, round_number, start_override: null, duration_override: null, note: null, ...patch });
        }
        return s;
      });
    },
    async deleteRound(id) {
      if (sb) return after(supabase.from("rounds").delete().eq("id", id));
      localMutate((s) => {
        s.rounds = s.rounds.filter((r) => r.id !== id);
        return s;
      });
    },

    // Closures
    async addClosure(date, reason) {
      if (sb) return after(supabase.from("closures").upsert({ date, reason }, { onConflict: "date" }));
      localMutate((s) => {
        if (!s.closures.some((c) => c.date === date)) s.closures.push({ id: uid(), date, reason });
        return s;
      });
    },
    async updateClosure(id, patch) {
      if (sb) return after(supabase.from("closures").update(patch).eq("id", id));
      localMutate((s) => {
        s.closures = s.closures.map((c) => (c.id === id ? { ...c, ...patch } : c));
        return s;
      });
    },
    async deleteClosure(id) {
      if (sb) return after(supabase.from("closures").delete().eq("id", id));
      localMutate((s) => {
        s.closures = s.closures.filter((c) => c.id !== id);
        return s;
      });
    },

    // Disruptions
    async addDisruption(field_id, date, reason) {
      if (sb) return after(supabase.from("disruptions").upsert({ field_id, date, reason }, { onConflict: "field_id,date" }));
      localMutate((s) => {
        if (!s.disruptions.some((d) => d.field_id === field_id && d.date === date))
          s.disruptions.push({ id: uid(), field_id, date, reason });
        return s;
      });
    },
    async deleteDisruption(id) {
      if (sb) return after(supabase.from("disruptions").delete().eq("id", id));
      localMutate((s) => {
        s.disruptions = s.disruptions.filter((d) => d.id !== id);
        return s;
      });
    },

    // Local-only: reset demo data
    resetLocal() {
      localStorage.removeItem(LOCAL_KEY);
      window.location.reload();
    },
  };
}
