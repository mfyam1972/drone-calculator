import { useState } from "react";
import { supabase } from "../supabase.js";

export default function Auth() {
  const [mode, setMode] = useState("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    setBusy(true);
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        setMsg("Account created. If email confirmation is on, check your inbox, then sign in.");
        setMode("signin");
      }
    } catch (e2) {
      setErr(e2.message || String(e2));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app auth">
      <div className="panel">
        <h2>BPE Interval Tracker</h2>
        <p className="sub">{mode === "signin" ? "Sign in to continue." : "Create an account."}</p>
        <form onSubmit={submit}>
          <label className="field">
            Email
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="field">
            Password
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
          </label>
          <button className="btn primary" disabled={busy} type="submit" style={{ width: "100%" }}>
            {busy ? "…" : mode === "signin" ? "Sign in" : "Sign up"}
          </button>
        </form>
        {err && <p className="err">{err}</p>}
        {msg && <p className="ok">{msg}</p>}
        <p className="sub" style={{ marginTop: 14 }}>
          {mode === "signin" ? (
            <>No account? <button className="btn" onClick={() => setMode("signup")}>Sign up</button></>
          ) : (
            <>Have an account? <button className="btn" onClick={() => setMode("signin")}>Sign in</button></>
          )}
        </p>
        <p className="muted" style={{ fontSize: 12 }}>
          New accounts start as <b>viewer</b>. An admin promotes you in the profiles table.
        </p>
      </div>
    </div>
  );
}
