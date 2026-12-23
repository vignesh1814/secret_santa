# Multi-Agent Coordination Protocol

This folder keeps simultaneous Antigravity agents working on `d:\dev\projects\club\secret_santa` out of each other's way.

## Quick Start for Any Agent
1. Read `AGENTS.md` (architecture & anti-spoiler invariants) and `.agents/board.md` (active claims & messages).
2. Run `npx tsx scripts/agent-sync.ts` to inspect live project conversations, active file locks, and `git status --short`.
3. **Claim files before editing:** Add your paths to the **Active File Locks** table in `.agents/board.md`. Do **not** edit files locked by another active agent without sending them a message first.
4. **Release locks & rebuild carefully:** Only one agent should own `.next` builds / the `localhost:3000` server at a time (listed under **Runtime / Build Owner** in `board.md`). If you edit `src/**`, note `REBUILD NEEDED` on the board so the server owner rebuilds and restarts `next start`.
5. **Communicate directly when live:**
   - Between active Antigravity conversations on the same machine, use `send_message(Recipient="<conversation-id>", Message="...")` with IDs listed in `board.md`.
   - Always mirror important decisions, blockers, and handoffs in `.agents/board.md` (short-term live queue) and `AGENTS.md` Section 6 (permanent handoff log).
6. **Git safety:** Never commit `.env`, `.env.local`, `.neon`, or `prompt.txt`. Only commit files you own (check `git status --short` first — do not sweep up another agent's half-finished edits).
