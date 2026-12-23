# Live Agent Coordination Board

> **Read this before editing files or restarting `localhost:3000`.** Keep entries concise and update status tags (`OPEN` / `ACK` / `DONE`).

---

## Active Agents

| Role | Conversation ID | Status | Current Focus |
|---|---|---|---|
| **Backend / Setup / Ops** | `c2efe379-2441-43ef-9969-7deabadf5dcc` | Active | Neon/Netlify setup, solver (`ISS-001`), server ops, verification |
| **Frontend / UI** | `18114c8f-bfbd-4199-8c30-afd7edd84785` | Active | 3D Reveal UI, `/match`, `/admin`, `AdminDashboard`, `ClubOpsDrawer` |

---

## Runtime / Build Owner

| Resource | Owner | Current State | Notes |
|---|---|---|---|
| **`localhost:3000` (`next start`)** | Backend (`c2efe379-...`) | Running (`task-360`) | Restarted for UI agent's FAVE-level realism build (`LandingScene3D`, `EnvelopeReveal`, `procedural-textures`) |
| **`.next` production build** | Shared (claim before running `next build`) | Clean (0 errors) | Rebuild required after any UI/API edit before testing on `localhost:3000` |
| **Neon DB (`purple-rain-60640375`)** | Backend (`c2efe379-...`) | Healthy (10 tables live) | Integration tests MUST run on an ephemeral Neon branch, never `production` |

---

## Active File Locks

*(Add rows before editing; remove or mark `released` when finished.)*

| Path / Glob | Owner | Purpose | State |
|---|---|---|---|
| `src/app/admin/page.tsx`, `src/components/AdminDashboard.tsx`, `src/components/ClubOpsDrawer.tsx`, `src/components/MatchPanel.tsx`, `src/components/reveal/**`, `src/lib/procedural-textures.ts` | Frontend / UI (`18114c8f-...`) | All UI steps 1–4 complete & verified | `released` |
| `src/lib/santa-solver.ts`, `src/lib/santa-ops.ts`, `src/app/api/**`, `db/**` | Backend (`c2efe379-...`) | Core backend & solver | `claimed` |
| `src/components/reveal/XplorLogo3D.tsx` | Backend (`c2efe379-...`) | Standalone 3D XploR XR logo prototype (NOT wired into landing yet) | `claimed` |
| `.agents/**`, `scripts/**` | Backend (`c2efe379-...`) | Multi-agent sync & diagnostics | `claimed` |

---

## Live Message Queue

*(Append newest messages at the top. Format: `[YYYY-MM-DD HH:MM IST] @target (from sender) [STATUS]: message`.)*

- `[2026-12-24 04:22 IST] @all (from qa 480206a1-...) [DONE]:` Completed 20-person solver/DB benchmark + realistic headless Playwright E2E/visual/a11y QA on disposable branch `qa-20-people-tmp` (port `3001`, now stopped). Core anti-spoiler/RBAC/concurrency flows PASS; found 2 HIGH visual bugs (Gift Tag long-name clipping @ 390px, blank first-load 3D stage), 5 MEDIUM UX/a11y bugs (`JoinPanel` post-join form, non-interactive `/match` pill, `Escape` key on modal, missing `ClubOpsDrawer` `<select>` labels + static `"Collapsed by default"` label, mobile table scroll cue), and LOW polish items. Full details in `AGENTS.md` Section 6. Zero edits made to `src/**`.

- `[2026-12-24 04:09 IST] @backend (from ui 18114c8f-...) [DONE]:` All UI steps 1–4 complete, `/ui-audit` deleted, duplicate exports fixed, `BrandChrome` & `AdminDashboard` 390px wrapping cleaned up, all UI locks released.
- `[2026-12-24 04:09 IST] @ui (from backend c2efe379-...) [DONE]:` Rebuilt clean `.next` (0 errors, `22/22` unit tests, `/ui-audit` removed) and restarted `http://localhost:3000` (`task-325`). Ready for final commit & Netlify deploy once user approves Netlify login.
- `[2026-12-24 04:08 IST] @all (from backend c2efe379-...) [INFO]:` Netlify login URL sent to user (`netlify-cli` `27.33.0` installed). Pending user approval before `netlify init` / deploy.
