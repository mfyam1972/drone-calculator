# Lovable build prompt — BPE Interval Tracker

Paste **Prompt 1** into a new Lovable project to scaffold the app. Then connect
Supabase (green button, top right) and send **Prompt 2**, **Prompt 3**, **Prompt 4**
in order. Keeping them separate gives Lovable one clear job at a time.

---

## PROMPT 1 — App, data model, and the calculation engine

> Build a web app called **BPE Interval Tracker**. It replaces a spreadsheet that
> tracks agricultural drone-spray operations across many fields over a two-year
> horizon (2026–2027). Use React + TypeScript + Tailwind + shadcn/ui.
>
> ### Domain
> Each **field** is re-sprayed on a fixed **interval** (e.g. every 14 days). Each
> spray **round** takes a **duration** of actual operational days (e.g. 3–5). The
> app computes, for every field and every calendar day, which interval day the
> field is on and whether that day counts as operational, then shows it as a
> colour-coded Gantt and a "what's due" dashboard.
>
> ### Data model (four source tables)
> - **fields**: `id`, `name` (unique), `interval_length` (int, days, default 14),
>   `default_duration` (int, days), `program_end_date` (date, nullable),
>   `notes` (text), `sort_order` (int).
> - **rounds**: `id`, `field_id` (fk), `round_number` (int ≥ 1),
>   `start_override` (date, nullable), `duration_override` (int, nullable),
>   `note` (text). Unique on (`field_id`, `round_number`). Only rows that
>   override something exist; everything else is derived.
> - **closures**: `id`, `date` (unique), `reason`. Company-wide non-op dates.
> - **disruptions**: `id`, `field_id` (fk), `date`, `reason`. Field-specific
>   ad-hoc missed days. Unique on (`field_id`, `date`).
>
> Do NOT store the day-by-day grid — derive it in the browser from these tables.
>
> ### Calculation engine (put this in a pure, unit-tested TypeScript module)
> Implement exactly these rules. Work in whole UTC calendar days; no time-of-day.
>
> **Resolving a field's rounds (cascade):**
> - A field is inactive until Round 1 has a `start_override`.
> - A round's **effective start** = its `start_override` if set, else the previous
>   round's effective start **+ interval_length** (auto-cascade).
> - A round's **effective duration** = its `duration_override` if set, else carried
>   forward from the previous round. Round 1 falls back to `default_duration`.
> - Generate rounds until one starts past the horizon end.
>
> **Per field, per day:**
> - **anchor** = the round with the greatest effective start ≤ that day.
>   Before Round 1's start → inactive (blank).
> - **Interval Day** = day − anchor.start + 1. This counts EVERY calendar day
>   (weekends, holidays, all of it).
> - If the field has a `program_end_date` and the day is after it → the interval
>   day blanks out (field stopped), though the anchor's duration still applies.
> - A day is **operational** if it is NOT a Sunday, NOT a closure date, and NOT a
>   disruption for that field. (Saturday IS operational unless specifically logged
>   as a disruption.)
> - **good days** = a running count of operational days within the current
>   interval. It resets to 0 at the start of each interval (Interval Day 1) and
>   increments by 1 on each operational day. Non-operational days do NOT increment
>   it, but the Interval Day still advances.
> - A day **counts toward duration** (this is the GREEN highlight) when it is
>   operational AND its good-day index ≤ the round's effective duration. So the
>   first `duration` operational days of each interval are the work days; the
>   good-day counter keeps rising past that but only the first `duration` are green.
> - **Deadline day** = Interval Day equals `interval_length` (highlight it).
>
> **Worked example to test against:** field interval 14, default duration 4,
> Round 1 start Mon 2026-01-05. Jan 5–8 are Interval Days 1–4, good days 1–4, all
> GREEN. Jan 9 (Fri) and Jan 10 (Sat) are good days 5 and 6 (operational, but past
> duration 4, so not green). Jan 11 (Sun) is Interval Day 7 but good days stays 6.
> Round 2 auto-cascades to Jan 19 (Jan 5 + 14).
>
> ### Screens (left-nav or tabs)
> 1. **What's Due (dashboard, default):** a card per field showing current round,
>    Interval Day X/interval, good-days/duration, and days-to-deadline. Sort so
>    fields needing attention come first, with a coloured severity stripe:
>    critical = Interval Day at the interval length (deadline today) or past it;
>    warning = the remaining work (duration − good days) can't fit in the
>    operational days left before the deadline ("at risk"), or deadline ≤ 3 days
>    away. Also list upcoming closures in the next 30 days. "As of today's date."
> 2. **Gantt:** one month at a time (prev/next + month dropdown + "Today"). Rows =
>    fields, columns = days. Each cell shows the Interval Day number, coloured:
>    GREEN = counts toward duration, RED = closure, GREY = disruption, PEACH =
>    Saturday/Sunday, and a bold outlined box on the deadline day. Highlight
>    today's column. Horizontally scrollable; sticky field-name column. Include a
>    legend.
> 3. **Round Plan:** pick a field; show its rounds in a table with Effective Start
>    (read-only, computed), Start Override (date input), Effective Duration
>    (read-only), Duration Override (number input), and Note. Editing an override
>    re-cascades everything below it live.
> 4. **Fields:** table of fields with editable interval, default duration, program
>    end date; add/remove fields.
> 5. **Closures:** table of date + reason; add/edit/remove.
> 6. **Disruptions:** field + date + reason; add/remove.
>
> Clean, professional operations-tool styling. Light and dark theme.

---

## PROMPT 2 — Supabase backend, auth, and roles

> Connect this app to Supabase. Create the four tables above plus a **profiles**
> table (`id` referencing auth.users, `email`, `full_name`, `role`). Role is an
> enum: **admin**, **ops**, **viewer**; new sign-ups default to **viewer**.
> Auto-create a profile row on sign-up via a trigger.
>
> Add email/password auth with a sign-in / sign-up screen. Load the current user's
> role after login.
>
> Enable Row-Level Security:
> - Any signed-in user can READ all four data tables.
> - **admin** can write everything, including the fields table and profiles/roles.
> - **ops** can write rounds, closures, and disruptions, but NOT fields.
> - **viewer** is read-only.
> Use a `SECURITY DEFINER` helper that reads the caller's role from profiles (to
> avoid RLS recursion). Enforce the same rules in the UI: hide/disable edit
> controls the current role can't use.
>
> Turn on Supabase Realtime so edits from one user appear for others without a
> refresh.

---

## PROMPT 3 — Seed the real data

> Seed the database with this real dataset (idempotent; upsert on the natural keys).
>
> **Fields** (name, interval_length, default_duration, program_end_date):
> - BPE 2024A, 14, 4, 2026-06-30
> - BPE 2024B, 14, 3, 2026-07-31
> - BPE 2024C, 14, 5, 2026-11-30
> - BPE 2025A, 14, 4, (none)
> - BPE 2025B, 14, 4, (none)
>
> **Closures** (date, reason):
> - 2026-07-11, Johor Election day
> - 2026-08-31, National Day
> - 2026-09-16, Hari Malaysia
> - 2026-11-08, Deepavali (falls on Sunday; Mon is PH)
> - 2026-11-09, Deepavali (Mon public holiday)
> - 2026-12-25, Christmas Day
>
> **Rounds** — only the overrides (field, round#, start_override, duration_override, note):
> - BPE 2024A, R1, 2026-01-05, —, "Round 1"
> - BPE 2024A, R3, 2026-02-14, —, "Entered 1 day early; cascades from the 14th"
> - BPE 2024B, R1, 2026-01-08, —, "Round 1"
> - BPE 2024B, R2, —, 5, "Wet weather needed 5 days not 3 (one-off)"
> - BPE 2024B, R3, —, 3, "Reverted to 3 (explicit, so it doesn't carry)"
> - BPE 2024B, R14, 2026-07-07, —, —
> - BPE 2024C, R1, 2026-01-12, —, "Round 1"
> - BPE 2024C, R3, —, 6, "Team resource dropped; 6 carries forward"
> - BPE 2024C, R14, 2026-07-10, 3, —
> - BPE 2024C, R15, 2026-07-23, 4, —
> - BPE 2024C, R16, 2026-08-04, —, —
> - BPE 2024C, R17, —, 4, —
> - BPE 2025A, R1, 2026-01-15, —, "Round 1"
> - BPE 2025A, R14, 2026-07-14, 3, —
> - BPE 2025A, R16, 2026-08-07, 4, —
> - BPE 2025A, R19, —, 5, —
> - BPE 2025A, R20, —, 4, —
> - BPE 2025A, R25, 2026-12-10, 5, —
> - BPE 2025B, R1, 2026-07-04, 3, "Round 1"
> - BPE 2025B, R2, 2026-07-17, 2, —
> - BPE 2025B, R3, —, 3, —
> - BPE 2025B, R4, 2026-08-13, —, —
> - BPE 2025B, R12, —, 5, —
>
> **Disruptions** — all "No ops on sat" (field, date):
> - BPE 2025B 2026-07-18 · BPE 2024C 2026-07-25 · BPE 2025A 2026-08-08 ·
>   BPE 2025B 2026-08-15 · BPE 2025A 2026-08-22 · BPE 2025A 2026-09-05 ·
>   BPE 2025B 2026-09-12 · BPE 2025B 2026-09-26 · BPE 2025A 2026-10-03 ·
>   BPE 2025B 2026-10-10 · BPE 2025A 2026-10-17 · BPE 2025B 2026-10-24 ·
>   BPE 2025A 2026-10-31 · BPE 2025A 2026-11-14 · BPE 2025B 2026-11-21 ·
>   BPE 2025A 2026-11-28 · BPE 2025B 2026-12-05 · BPE 2025A 2026-12-12 ·
>   BPE 2025B 2026-12-19 · BPE 2025A 2026-12-26
>
> After seeding, make my account an admin.

---

## PROMPT 4 — Deadline alerts (push + email)

> Add two alert channels on top of the dashboard:
> 1. **Browser push notifications** (Web Push) when a field reaches its deadline
>    day or becomes "at risk". Let each user opt in and store their push
>    subscription.
> 2. **A scheduled daily email digest** (Supabase Edge Function on a cron
>    schedule) summarising, for the coming days: fields at/near their interval
>    deadline, any at-risk rounds, and upcoming closures. Send to team members.
>
> Reuse the same calculation rules from the engine module — don't reimplement them.

---

## Acceptance checks to give Lovable
- On 2026-07-10, BPE 2024A shows "program complete" (ended 2026-06-30);
  BPE 2024B is on Round 14; BPE 2025B (Round 1 start 2026-07-04, duration 3) is on
  Interval Day 7.
- In July 2026 the Gantt shows 2026-07-11 RED for every field (Johor Election),
  the logged Saturdays GREY for their field, weekends PEACH, and boxed deadline
  days where Interval Day = 14.
- Round Plan for BPE 2024A: Round 2's effective start auto-fills 2026-01-19 with
  no override typed.
