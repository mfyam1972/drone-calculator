# BPE Interval Tracker

A multi-user web app that replaces the *DDT Interval Gantt Tracker* spreadsheet.
It tracks, for every field and every calendar day across a two-year horizon,
which interval day each field is on and whether that day counts as operational —
and surfaces upcoming deadlines.

## How it maps to the old spreadsheet

| Spreadsheet sheet | Replaced by |
|---|---|
| Field Master | `fields` table + Fields editor (admin only) |
| Round Plan | `rounds` table (overrides only) + Round Plan editor |
| Closures | `closures` table + editor |
| Disruptions | `disruptions` table + editor |
| Engine (hidden) | `src/tracker/engine` — pure JS, computed live in the browser |
| Gantt | The Gantt calendar view |
| READ ME | This file |

The Engine grid is **never stored** — it is derived from the four source tables
by `src/tracker/engine`, exactly as the spreadsheet derived it from formulas.

## The calculation engine

`src/tracker/engine/engine.js` reproduces the spreadsheet's rules exactly:

- **Effective start** = a round's Start Override, else the previous round's
  start + Interval Length (auto-cascade).
- **Effective duration** = a round's Duration Override, else carried forward
  from the last override (Round 1 falls back to Default Duration).
- **Interval Day** counts every calendar day since the current round's anchor.
- **Good days** counts operational days only, skipping Sundays, Closures and the
  field's own Disruptions — resetting each interval.
- A day is **GREEN** (counts toward Duration) when it is operational and its
  good-day index ≤ the round's Duration. **RED** = closure, **GREY** =
  disruption, **PEACH** = Sat/Sun, **BOLD+BOX** = deadline day (Interval Day =
  Interval Length).
- A field stops the day after its Program End Date.

### Verifying the engine

`npm run test:engine` runs the ported engine over the real seed data and
compares all 3650 field-days against the spreadsheet's own cached values. It
must print `✓ PASS`.

## Roles

- **admin** — manages the field registry (intervals, durations, program end
  dates) and user roles.
- **ops** — logs rounds, closures and disruptions.
- **viewer** — read-only.

Roles are enforced by Postgres row-level security (see
`supabase/migrations/0001_init.sql`), not just the UI.

## Backend setup (Supabase)

1. Create a project at supabase.com.
2. Run the migrations in `supabase/migrations/` in order (SQL editor or
   `supabase db push`): `0001_init.sql` then `0002_seed.sql`.
3. Copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_ANON_KEY` from Project Settings → API.
4. Sign up once, then promote yourself to admin:
   `update profiles set role = 'admin' where email = 'you@example.com';`

The tracker runs at `/tracker.html`; the unrelated drone battery calculator
still lives at `/`.
