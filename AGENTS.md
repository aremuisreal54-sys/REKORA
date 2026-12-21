# AGENTS.md

Rules for coding agents working on REKORA. Product scope lives in
`docs/MVP-READINESS.md`; do not add features beyond it without a decision.

## Data integrity rules (2026-12 pre-launch review)

1. **Every money rule is enforced in the database, not only in the app.**
   RLS, constraints and triggers are the source of truth; app-side checks
   are UX, not protection.
2. **Never ignore a Supabase `error`.** Check the `error` field of every
   read and write. A failed read must throw and reach the error page — it
   must never render as ₦0, an empty list, a "not found", or let a
   duplicate/limit guard be skipped.
3. **Every data feature is tested in Supabase mode, not just demo mode.**
   Demo mode cannot prove RLS, grants or triggers.

## Working agreements

- Reproduce every bug with a failing test before fixing it; one issue per
  branch.
- Database changes go in a new numbered migration
  (`supabase/migrations/000N_*.sql`) — never edit a migration that has
  already been applied.
- Before every commit: `npm test -- --run`, `npm run typecheck`,
  `npm run build`.
- Never upgrade dependencies with `npm audit --force`.
