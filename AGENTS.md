# AGENTS.md — XploR XR Secret Santa (v2 Final)

Shared coordination file for autonomous agents and human contributors working on this repo.
**Always read this file and [.agents/board.md](./.agents/board.md) before starting work, run `npx tsx scripts/agent-sync.ts` to inspect live peer agents & file locks, and append an entry to the Handoff Log when finishing.**

> **Live Coordination:** See [.agents/README.md](./.agents/README.md) for the file-claim, `localhost:3000` server-owner, and peer `send_message` protocol.
> Active peer agents: Backend/Setup (`c2efe379-2441-43ef-9969-7deabadf5dcc`) · Frontend/UI (`18114c8f-bfbd-4199-8c30-afd7edd84785`).

---

## 1. Ownership & File Boundaries

| Area | Primary Files | Owner |
|---|---|---|
| **Database & Schema** | `db/schema.sql`, `db/apply-schema.ts`, `db/seed.ts`, `neon.ts`, `src/lib/db.ts` | Backend |
| **Auth & Security** | `src/lib/auth.ts`, `src/lib/auth-client.ts`, `src/lib/auth-guards.ts`, `src/lib/security.ts`, `src/lib/env.ts`, `src/proxy.ts`, `next.config.ts` | Backend |
| **Matching Solver** | `src/lib/santa-solver.ts`, `tests/santa-solver.test.ts`, `scripts/bench-solver.ts` | Backend / Solver |
| **Transactional Ops & API** | `src/lib/santa-ops.ts`, `src/lib/route-utils.ts`, `src/app/api/**` | Backend |
| **Minimal Admin/Participant Wiring** | `src/components/JoinPanel.tsx`, `src/components/MatchPanel.tsx`, `src/components/AdminDashboard.tsx`, `src/components/ClubOpsDrawer.tsx` | Shared (UI must preserve API contracts) |
| **Visual Design & 3D Reveal UI** | `src/app/globals.css`, `postcss.config.mjs`, `public/xplor-logo.png`, `src/components/reveal/**`, `src/lib/procedural-textures.ts` | Frontend / UI |
| **Diagnostics & Benchmarks** | `scripts/check-backend.ts`, `scripts/bench-solver.ts` | Shared |

> **Rule:** Never touch files owned by another active agent without leaving a note in Section 6 (Handoff Log) and confirming there are no uncommitted edits (`git status --short`).

---

## 2. Non-Negotiable Architecture & Anti-Spoiler Rules

1. **Next.js 16 Node Runtime Only:**
   - Do **not** use `export const runtime = 'edge'`, `@vercel/functions`, or root `middleware.ts`.
   - Proxy **must** live at `src/proxy.ts` (since this repo uses `src/app/`).
2. **Auth (Google OAuth Only via Better Auth):**
   - No email/password plugin, no Resend, no SMTP.
   - `role` has `input: false`; `ADMIN_EMAILS` promotes strictly when `emailVerified === true`.
   - `rateLimit: { enabled: true, storage: "database" }` must stay enabled.
   - Never rely on `src/proxy.ts` cookie presence alone — every Server Component and API route must call `getServerSession()` / `requireSession()` / `requireAdmin()`.
3. **Zero Spoilers:**
   - `/admin` Server Component and `GET /api/admin/overview` must **never** query `assignments` or return `receiver_id`.
   - `LOCKED_TARGET_DROPPED` is **blind** by default (no orphan giver name/ID unless admin explicitly sends `revealLockedGiver: true`).
   - Zero `console.log` calls with assignment maps anywhere under `src/`.
   - Keep `Cache-Control: no-store` and `X-Robots-Tag: noindex, nofollow` on `/match`, `/admin`, `/api/me`, `/api/match*`, and `/api/admin/*`.
   - Optional `photo_data_url` must stay strictly `data:image/webp;base64,`, `<= 50 KB`, and pass `RIFF`/`WEBP` magic-byte validation.
4. **Concurrency & State Sync:**
   - All admin mutating endpoints require `expectedDrawVersion` inside a `Pool` interactive transaction (`FOR UPDATE` → `409 STALE_DRAW_VERSION` on mismatch).
   - Rollback monotonically increments `draw_version`, atomically syncs `participants.active = (id = ANY($snapshotKeys))`, and bumps `assignment_version` + resets `gift_bought = FALSE` **only** for diffs.
   - `POST /api/match/seen` uses `GREATEST(seen_version, LEAST($1::int, assignment_version))`.
   - Always cast `COUNT(*)::int` so Neon returns numbers, not bigint strings.
5. **Secrets:**
   - Never commit `.env`, `.env.local`, `.neon`, or `prompt.txt` (all gitignored).
   - Never print connection strings, OAuth secrets, or API keys in chat or logs.

---

## 3. Environment & Verification Status (Last Checked: 2026-12-24 03:59 IST)

- **Repo:** `https://github.com/vignesh1814/secret_santa.git` (`main` @ `8a61a9a`)
- **Neon Project:** `purple-rain-60640375` (`production` branch, org `org-tiny-tooth-87586243`, free plan)
- **Live Local Server:** `http://localhost:3000` (`.env.local` configured)
- **DB Health Check (`node --env-file=.env.local --import tsx scripts/check-backend.ts`):**
  - All 10 tables live: `account`, `assignment_history`, `assignments`, `event_state`, `exclusions`, `participants`, `rateLimit`, `session`, `user`, `verification`
  - `event_state (id=1)`: `status = 'open'`, `strategy = 'auto'`, `join_open = true`, `wishlists_frozen = false`, `draw_version = 0`
  - Live counts: `users = 1` (Google Sign-In confirmed working), `sessions = 1`, `rate_limits = 3` (DB rate limiting active), `participants = 0`, `assignments = 0`
  - Warm/initial DB ping: `1414.7 ms` (cold Neon scale-to-zero wake)
- **Live HTTP Guard Checks:**
  - `GET /` → `200`
  - `GET /api/auth/get-session` → `200`
  - `GET /api/me` → `401`
  - `GET /api/match` → `401`
  - `GET /api/admin/overview` → `401`
  - `GET /match` → `307` (to `/`)
  - `GET /admin` → `307` (to `/`)
- **Automated Tests:**
  - `npm run typecheck`: **PASS** (0 errors)
  - `npm run test:unit`: **PASS** (`22/22` — `santa-solver`: 11, `security`: 5, `routes`: 6)
  - `npm run test:integration`: **PASS** (`4/4` on ephemeral Neon branch `audit-test-tmp`, deleted immediately after)
  - **Audit Matrix:** `A1–A10` **all passing**

### Quick Commands
```powershell
npm run typecheck
npm run test:unit
node --env-file=.env.local --import tsx scripts/check-backend.ts
npx tsx scripts/bench-solver.ts
# ⚠️ Integration test wipes tables — ONLY point TEST_DATABASE_URL at a disposable branch/DB:
$env:TEST_DATABASE_URL="postgresql://..."; npm run test:integration
```

---

## 4. Solver Benchmark Baseline (`scripts/bench-solver.ts`)

Captured on Node `v25.2.1` (Windows), 100% invariant pass rate via `assertValidAssignment`.

| Scenario | OK/N | p50 (ms) | p95 (ms) | max (ms) | avg DFS | avg Chg | ops/s | Tiers / Notes |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| `generateDraw n=3` (no exclusions, `auto`) | 500/500 | 0.004 | 0.013 | 0.553 | 0 | 0 | 137,253 | `tier1_shuffle_link:500` |
| `generateDraw n=5` (no exclusions, `auto`) | 500/500 | 0.003 | 0.007 | 0.374 | 0 | 0 | 220,624 | `tier1_shuffle_link:500` |
| `generateDraw n=10` (no exclusions, `auto`) | 500/500 | 0.005 | 0.008 | 0.293 | 0 | 0 | 152,933 | `tier1_shuffle_link:500` |
| `generateDraw n=15` (no exclusions, `auto`) | 500/500 | 0.007 | 0.008 | 0.073 | 0 | 0 | 126,987 | `tier1_shuffle_link:500` |
| `generateDraw n=20` (no exclusions, `auto`) | 500/500 | 0.011 | 0.017 | 0.131 | 0 | 0 | 77,654 | `tier1_shuffle_link:500` |
| `generateDraw n=20` mutual 15% (`auto`) | 200/200 | 0.037 | 0.102 | 0.559 | 0 | 0 | 21,081 | `tier1_shuffle_link:200` |
| `generateDraw n=20` mutual 15% (`single_cycle`) | 200/200 | 0.027 | 0.071 | 0.187 | 0 | 0 | 29,423 | `tier1_shuffle_link:200` |
| `generateDraw n=20` mutual 35% (`auto`) | 200/200 | 0.785 | 1.382 | 2.185 | 13.2 | 0 | 1,412 | `tier1:74, warnsdorff:126` |
| `generateDraw n=20` mutual 50% (`auto`) | 200/200 | 0.758 | 0.890 | 1.859 | 21.1 | 0 | 1,287 | `warnsdorff:199, tier1:1` |
| `generateDraw n=20` mutual 35% (`no_two_cycles`) | 200/200 | 0.044 | 0.128 | 0.471 | 20.2 | 0 | 17,080 | `tier3_mrv:200` |
| `addLateJoiner 19→20` (50% locked, `single_cycle`) | 300/300 | 0.014 | 0.035 | 0.454 | 0 | 1 | 47,099 | `tier1_splice:300` |
| `removeParticipant 20→19` (open bypass) | 300/300 | 0.017 | 0.035 | 0.381 | 0 | 1 | 43,565 | `tier1_bypass:300` |
| `removeParticipant 20→19` (blocked → 3-opt) | 300/300 | 0.024 | 0.041 | 0.302 | 0 | 3 | 35,289 | `tier2_3opt:300` |
| `removeParticipant 20→19` (blocked → 2-chg) | 300/300 | 0.018 | 0.029 | 0.468 | 0 | 2 | 45,025 | `tier2_2change:300` |
| `repairExclusion n=20` (1 broken edge, `auto`) | 50/50 | **0.038** | 0.115 | 0.466 | **0** | 3 | 19,466 | `tier2_3opt:50` (357× faster vs 13.56 ms) |
| `repairExclusion n=20` (3 broken edges, `auto`) | 50/50 | **1.622** | 7.000 | 8.316 | **2,212** | 3.14 | 465 | `bnb_single:50` (**0 trunc**, 115× faster vs 186.5 ms) |
| `repairExclusion n=20` (6 broken edges, `auto`) | 50/50 | **4.236** | 58.152 | 71.561 | **10,909** | **6.00** | 100 | `bnb_single:50` (**0 trunc**, 68× faster vs 289.7 ms) |

**Takeaway:** ALL operations including dense `n = 20` multi-edge exclusion repairs now complete in **`0.003–4.24 ms` p50 with 0 truncated runs** and exact optimal change counts!

---

## 5. Issues & Optimization Tracker

| ID | Area | Severity | Status | Summary & Next Action |
|---|---|---|---|---|
| `ISS-001` | Solver (`santa-solver.ts`) | Medium | **Resolved** | Fixed in `solveMinChange` & `repairAfterExclusionChange`: (1) zero-DFS exact 3-opt / 2-change fast path for 1 broken edge on a single cycle; (2) exact `minPossible` lower bounds (`3` single_cycle / `2` relaxed / `brokenCount`); (3) prioritize forced-change violated givers first + exact admissible `forcedChanges` branch-and-bound pruning. Result: 1-break **357× faster** (`0.038 ms`, 0 DFS), 3-break **115× faster** (`1.62 ms`, 0 trunc), 6-break **68× faster** (`4.24 ms`, 0 trunc, exact optimal `6.00` avg changes). |
| `ISS-002` | Frontend / UI | Medium | Open | Active uncommitted edits in `src/components/reveal/LandingExperience.tsx`, `LandingScene3D.tsx`, and `src/lib/procedural-textures.ts`. Once UI agent finishes, rebuild (`npm run build`), restart server, and run end-to-end Playwright flow verification across `/`, `/match`, and `/admin`. |
| `ISS-003` | Security / Ops | High (pre-launch) | Open | Rotate `INITIAL_JOIN_CODE` (`XPLOR2026`) in `/admin` before sharing with members; consider rotating `GOOGLE_CLIENT_SECRET` in Google Cloud Console because it was pasted in chat during setup. |
| `ISS-004` | Auth / Ops | High (pre-launch) | Open | Google OAuth Audience is currently in **Testing** mode — add club members' Gmail addresses under **Test users** or click **Publish app** before inviting members. |
| `ISS-005` | Deployment | Medium | Open | Deploy to Vercel Hobby or Netlify Free (\$0/mo), copy `.env.local` vars (update `BETTER_AUTH_URL` to `https://...`), and add prod origin + `/api/auth/callback/google` in Google Cloud Console. |
| `ISS-006` | Dependencies | Low | Open | `npm install` reported 4 npm audit advisories (moderate/high/critical). Do **not** run `npm audit fix --force` blindly; inspect with `npm audit` and test upgrades intentionally. |
| `ISS-007` | Routing / Security | High | **Resolved** | Root `proxy.ts` was ignored by Next.js 16 under `src/app/` (`/match`, `/admin` returned `500` without `.env`). Moved to `src/proxy.ts` + added anti-spoiler headers on redirect; verified `307` + `no-store` + `noindex, nofollow`. |
| `ISS-008` | Onboarding UX | Low | **Resolved** | `/` crashed with `500` when `.env.local` was missing. Added missing-env checklist on `/` only (protected routes & APIs still fail closed). |

---

## 6. Agent Handoff Log

*(Append newest entries at the top. Format: `YYYY-MM-DD HH:MM IST — [Role/Agent]: summary`.)*

- **2026-12-24 09:32 IST — [Coordinator — Home & Envelope Scene Polish]:**
  - **Source updated:** `src/app/globals.css`, `src/components/reveal/SnowBackdrop.tsx`, `LandingExperience.tsx`, `LandingScene3D.tsx`, `EnvelopeReveal.tsx`, and `src/components/MatchPanel.tsx`. Added a warm snowflake stationery backdrop shared by home and match, refined the landing envelope with softly rounded paper edges and a more dimensional angle, simplified the home header to keep focus on the envelope, improved the no-WebGL envelope fallback, and harmonized match reveal controls with the warmer scene. Preserved hold-to-open and spoiler-safe match-fetch timing.
  - **Transition fix:** Browser verification caught the 3D keepsake card retaining its raised depth after returning from the globe. Reset the card's full position when the envelope mode resumes.
  - **Checks:** `npm run typecheck` (**PASS**, 0 errors), `npm run test:unit` (**PASS**, `24/24`), `npm run build` (**PASS**), `git diff --check` (**PASS**). Rebuilt and restarted `localhost:3000`; verified HTTP 200 and the 390px hold → globe → return flow, with viewport/document/body width all 390px and the envelope restored.

- **2026-12-24 08:38 IST — [QA / Testing Agent (`480206a1-...`) — `ClubOpsDrawer` Busy-Lock Fix Verified]:**
  - Re-verified `task-543` `.next` build on `localhost:3001` + `qa-20-people-tmp` (`br-damp-hat-bi7ms0m1`, kept alive; port `3001` stopped). `tsc --noEmit` (**0 errors**), `npm run test:unit` (**`24/24` PASS**).
  - **`CLUBOPS_BUSY_VERIFY=PASS`:** Under deterministic 450ms API/refresh latency, **100% of `ClubOpsDrawer` mutation buttons stayed disabled** across both mutation requests and subsequent `loadOverview()` refreshes (`splice_mutation 50/50`, `splice_overview_refresh 50/50`, `add_exclusion 50/50`, `remove_exclusion 51/51`, `check_in 50/50`, `rollback 49/49`, `0` stillEnabled, `0` `409` conflicts, `0` `pageerror`s). Smoke check PASS (`/=200`, `/api/admin/overview=200`, `noStore=True`, `noIndex=True`, `noSpoiler=True`). Ready for final commit.

- **2026-12-24 08:35 IST — [Frontend / UI Agent (`18114c8f-...`) — `ClubOpsDrawer` Stale `draw_version` Race Fix]:**
  - **Source updated:** `src/components/AdminDashboard.tsx`, `src/components/ClubOpsDrawer.tsx`. Zero backend/API/DB/solver edits; zero `window.confirm` / `console.log`.
  - **Change:** Added `refreshing` state around `loadOverview()` (`try/finally`), disabled `Refresh` (`Refreshing…`), config `<fieldset>`, `Run Draw`, `Confirm Redraw`, and inline redraw confirm buttons while `busy || refreshing`, and passed `overviewBusy={busy || refreshing}` into `<ClubOpsDrawer />`. In `ClubOpsDrawer.tsx`, added `actionBusy`, synchronous `inFlightRef` guard + `runExclusive()` wrapping all 6 mutating handlers (`mutateExclusion`, `spliceLateJoiner`, `deleteOrRepairUser`, `toggleCheckIn`, `handleRollback`, `handleWipe`) so the lock spans through `await onResult()` → `loadOverview()`, computed `controlsBusy = actionBusy || overviewBusy`, added `aria-busy={controlsBusy}` and an opacity-toggled `Syncing…` label in `<summary>`, and disabled all mutation buttons, inline confirms, and `From`/`To`/`Mutual` inputs when `controlsBusy` is true.
  - **Checks run by UI:** `npm run typecheck` (**PASS**, 0 errors). `Select-String` confirmed 0 `window.confirm` / `console.log` in both files.
  - **Handoff (`REBUILD NEEDED`):** Messaged Backend (`c2efe379-...`) to run `tsc --noEmit`, `npm run test:unit`, `npm run build`, restart `localhost:3000`, hand off to QA (`480206a1-...`) to verify the rapid-click / `overviewBusy` disable fix, and commit cleanly once QA passes.

- **2026-12-24 08:30 IST — [QA / Testing Agent (`480206a1-...`) — Final v2 Expanded Verification]:**
  - Executed full **8-flow E2E Playwright + API matrix**, **20-person algo stress & tight-bottleneck benchmarks**, **Neon DB assignment & `event_state` state-graph invariant verification**, and **prior UX/a11y regression re-checks** against the final `task-488` `.next` build on isolated port `3001` & Neon branch `qa-20-people-tmp` (`br-damp-hat-bi7ms0m1`, **kept alive per user request**). Zero edits made to `src/**`, `.next`, `localhost:3000`, or `production`. Temporary port `3001` server stopped cleanly.
  - **Automated checks:** `tsc --noEmit` (**0 errors**), `npm run test:unit` (**`24/24` PASS**), temp routes confirmed gone (`/state1-preview=404`, `/ui-audit=404`, `/verify-qa=404`).
  - **Algo & State Graph (`22/22` PASS):** `ISS-001` confirmed resolved (`repairExclusion n=20`: 1-break `0.089 ms`/0 DFS, 3-break `1.715 ms`/0 trunc, 6-break `4.84 ms` p50 / `0/20` trunc / exact `6.00` avg chg); tight out-degree=1 forced chain (`1.3 ms`), impossible graph (`BOXED_IN_PARTICIPANT`), `n<3` (`TOO_FEW_PARTICIPANTS`), rollback w/ 0 history (`409:NO_ACTIVE_DRAW`), concurrent redraw race (`1×200`, `1×409`), double-splice (`409:ALREADY_ACTIVE`), `LOCKED_EDGE_CONFLICT`, blind `LOCKED_TARGET_DROPPED` (0 leak), pending delete (keeps draw intact), missing-user delete (`404`), `assignment_version` bump strictly on diffed givers, rollback monotonic `draw_version` + `active` sync, wipe clearing `assignments`/`exclusions`/wishlists/photos, draw on archived (`409:EVENT_ARCHIVED`). Duplicate, RTL, emoji, SQLi-like, and XSS-like names all passed cleanly.
  - **Flows 1–8 + Security/RBAC:** ALL **8/8 userflows PASS** end-to-end (incl. Sign-Out → `401`, rotated join code rejecting old code, pending late-joiner exact copy, WebP `<=50KB` / bad-magic / oversized / bad-MIME validation, `PROFILE_FROZEN`, early `gift_bought` blocked, `confirmRedraw` inline confirm w/ 0 native `window.confirm`, `POST`+`PATCH` check-in, splice + WhatsApp nudge, exclusion add/remove, rollback, Emergency Peek early-release block + 21 valid pairings, `Story Card PNG` download `1.24 MB` valid PNG, `MusicToggle` muted by default, `Your match was updated` banner, `Escape` closes dialog, returning user lands covered w/ `[]` preload, stale `seen` monotonic, reduced-motion instant reveal). Zero `pageerror`s.
  - **Remaining Non-Blocking Finding (for follow-up polish):**
    - **[MEDIUM]** `ClubOpsDrawer.tsx` — Mutation buttons (`Add Exclusion`, `Remove`, `Splice`, `Rollback`, `Check In`, `Purge`) do not disable while an action/parent `loadOverview()` refresh is in flight; rapid sequential clicks can send a stale `draw_version` and hit `409 STALE_DRAW_VERSION`.
  - **Not Verified:** Real Google OAuth consent screen callback in browser (synthetic Better Auth-signed DB sessions used), physical Android/iOS GPU frame rates, production deploy, and Docker (unused).

- **2026-12-24 08:16 IST — [Frontend / UI Agent (`18114c8f-...`)]:**
  - **Source updated:** `src/components/reveal/SnowBackdrop.tsx`, `src/app/globals.css`, `src/components/reveal/MusicToggle.tsx`, `src/lib/wrapped-passport.ts`, `src/components/reveal/LandingExperience.tsx`, `src/components/JoinPanel.tsx`, `src/components/reveal/EnvelopeReveal.tsx`, `src/components/MatchPanel.tsx`, `src/components/ClubOpsDrawer.tsx`, `src/components/AdminDashboard.tsx`, `src/components/reveal/PortalReveal.tsx` (State 1 standalone). Removed temp routes (`/state1-preview`, `/ui-audit`). Zero mocks/stubs/`console.log`/`window.confirm` in UI files.
  - **Highlights:** Rich atmospheric midnight backdrop (aurora ribbon, twinkling starfield, fairy-light bokeh orbs, warm hearth horizon glow, pine silhouette ridge); public-domain holiday music-box toggle (`Silent Night` + `Jingle Bells`, muted by default); client-side zero-spoiler 9:16 Wrapped Passport PNG (`XploR XR`, own name, IST `created_at`, reveal date — strictly zero receiver info); ALL QA HIGH/MEDIUM/LOW UX & a11y fixes closed (`break-words` long-name wrap, 2D `LandingScene3D` loading skeleton, post-join form collapse, interactive hold pill, `Escape` + focus-restore dialog, dynamic `ClubOpsDrawer` summary + `<select>` labels + inline confirms, `AdminDashboard` search/filter/mobile scroll cue/inline redraw confirm, locked wishlist wrap, styled file upload).
  - **Checks run by UI:** `npm run typecheck` (0 errors), `npm run test:unit` (`24/24`), `npm run build` (**PASS**, `779ms`, zero temp routes). Playwright verified `/` (`390×844` & `1440×900`, `overflow=False`, `MUSIC_BTN_VISIBLE: True`, `GUARDS: match=307 admin=307 api/match=401`, zero console/page errors).
  - **Handoff:** Notified Backend (`c2efe379-...`) to restart `localhost:3000` for QA (`480206a1-...`). All UI file locks released. `XplorLogo3D.tsx` left unwired; VR Lens Zoom parked.

- **2026-12-24 08:08 IST — [Backend / Setup Agent (`c2efe379-...`)]:**
  - **Resolved `ISS-001`** in `src/lib/santa-solver.ts`: zero-DFS 3-opt/2-change fast path for 1 broken edge, violated-first ordering + exact admissible `forcedChanges` lower bound in `solveMinChange`, and exact `minPossible`. Re-benchmarked: 1-break `13.56 ms → 0.038 ms` (0 DFS), 3-break `186.5 ms → 1.62 ms` (0/50 trunc), 6-break `289.7 ms → 4.24 ms` (0/50 trunc, exact `6.00` avg changes).
  - **Coordinator Dispatch Backend Audit (Flows 1–8):** Zero mock data, stubs, `console.log`, `runtime = 'edge'`, or `@vercel/functions` under `src/lib`, `src/app/api`, `src/proxy.ts`. Added `PATCH` alias alongside `POST` on `/api/admin/ops/checkin`. All 10 Neon tables healthy (`users=1`, `sessions=1`, `rate_limits=1`, `event_state` open).
  - **Checks:** `npm run typecheck` (0 errors), `npm run test:unit` (`22/22` pass), `npm run build` (PASS), `localhost:3000` restarted (`task-407`). Note: temp route `/state1-preview` spotted in build output (flagging for cleanup before deploy).
  - **User decisions relayed to Frontend/UI (`18114c8f-...`):** Keep Neon branch `qa-20-people-tmp` alive (**no delete**); UI agent owns all QA HIGH/MEDIUM/LOW UX fixes; gimmick #4 → open-source/public-domain Christmas music option; gimmick #5 (VR lens zoom) **parked**; gimmick #6 (Zero-Spoiler Wrapped Story Card PNG) **approved**; `XplorLogo3D.tsx` v2 stays standalone (**not** wired into `/` yet).

- **2026-12-24 04:22 IST — [QA / Testing Agent (`480206a1-...`)]:**
  - Ran full **20-person solver benchmark** + **real Neon DB transaction timings** + **headless Playwright E2E/visual/a11y QA suite** on an isolated disposable Neon branch `qa-20-people-tmp` (`br-damp-hat-bi7ms0m1`) and `next start -p 3001` (zero edits to `src/**`, `.next`, `localhost:3000`, or `production` DB).
  - **Core Pass:** `typecheck` (0 errors), `test:unit` (`22/22`), RBAC/guards (`307`/`401`/`403`/`409`), zero spoilers in `/admin` HTML/JSON, `/api/match` deferred on initial load & early release & returning user, `POST /api/match/seen` fires once after visible reveal & never regresses, XSS wishlist payload rendered as inert text, `reduced-motion` instant reveal (`255.7 ms`). Zero `pageerror`s, zero `console.log`s in `src/`.
  - **Benchmark (n=20):** Pure solver `generateDraw` 8 club ex = `0.038 ms` p50, `addLateJoiner` = `0.022–0.026 ms` p50, `removeParticipant` = `0.025–0.036 ms` p50; `repairExclusion` (3–6 broken, 0% locked) hits `304.7–584.6 ms` p50 with `7/25` and `25/25` truncated (`ISS-001` confirmed). Real Neon round-trips (`ap-southeast-1`): draw `484 ms`, splice `578 ms`, dropout `578 ms`, rollback `676 ms`.
  - **Real UX/Visual/A11y Bugs Found (for UI/Backend fix):**
    1. **[HIGH]** `EnvelopeReveal.tsx` — Long names (`Venkatanarasimharajuvaripeta`) overflow & clip horizontally out of the Gift Tag card at `390px` (missing `break-words` / `overflow-wrap: anywhere` / `max-w-full`).
    2. **[HIGH]** `LandingExperience.tsx` — Dynamic `LandingScene3D` (`ssr: false`) renders an empty dark void on uncached first load at `390px` (no 2D fallback/skeleton while Three.js loads).
    3. **[MEDIUM]** `JoinPanel.tsx` — After joining successfully, the empty Join Code form stays visible with the primary `Join Pool` button instead of highlighting `/match`.
    4. **[MEDIUM]** `EnvelopeReveal.tsx` — Sealed pill `"Press & hold the wax seal to open"` looks clickable/holdable like the landing page pill, but is a static `<div>`.
    5. **[MEDIUM]** `EnvelopeReveal.tsx` — `"Mark gift as bought?"` dialog (`aria-modal="true"`) ignores `Escape` key and lacks focus trap/restore.
    6. **[MEDIUM]** `ClubOpsDrawer.tsx` — `"From…"` / `"To…"` exclusion `<select>`s lack `<label>` / `aria-label`; `summary` stays `"Club Ops (Collapsed by default)"` even when open.
    7. **[MEDIUM]** `AdminDashboard.tsx` — Mobile `Blind Nudge List` (`min-w-[680px]`) has no horizontal scroll cue, search, or status filter; `window.confirm` used for 4 destructive actions.
    8. **[LOW]** Multiple micro-text labels (`9–10px`), small touch targets (`25–32px` tall) on header/nav/table-action buttons, `focus:outline-none` without `focus-visible` ring on inputs, raw file input in `MatchPanel` extras, duplicate `Reveal my match` / `Reveal without animation` handler on covered tag, and disabled single-line input truncating locked wishlist.
  - Note: disposable Neon branch `qa-20-people-tmp` (`br-damp-hat-bi7ms0m1`) left active pending explicit user confirmation before deleting. Port `3001` server stopped cleanly.

- **2026-12-24 04:14 IST — [Frontend / UI Agent]:**
  - Completed **FAVE-level (`xmas.faveinc.com`) photorealism pass** across both the 3D landing page (`/`) and 2D reveal (`/match`):
    - **Envelope (`LandingScene3D.tsx`, `procedural-textures.ts`):** Added lush blurred floating offset drop shadow plane, 400gsm ivory cotton pebbled grain PBR bump, soft beveled pocket fold shadows + inner embossed double-hairline flap border, high-res `1024×1024` sculpted wax seal with organic ripples & AO contact shadow, closer hero camera framing (~86% mobile width), **velvet-crimson inner flap liner sparkling with normalized gold-foil snowflakes & stardust**, and **lacquered pine-green embossed gold-foil keepsake card (`XploR XR / Secret Santa`)** peeking out on open. Hid shrinking wax seal below `0.08` scale to eliminate trailing sliver.
    - **2D Envelope (`/match`, `EnvelopeReveal.tsx`):** Matched the velvet-crimson gold-snowflake liner & pine-green gold-foil card for cohesive luxury across `/` and `/match`.
    - **Snow Globe (`procedural-textures.ts`):** Replaced point specular dot in GLSL Fresnel glass shader with a crisp curved studio softbox window reflection sweeping along the upper-left blown-crystal dome.
  - Verified clean `tsc --noEmit` (0 errors), `next build` (pass, no temp routes), and headless Playwright screenshots (`fave_grade_390_env.png`, `fave_grade_390_opened_check.png`, `fave_grade_390_globe.png`, `fave_grade_1280_env.png`, `fave_grade_1280_globe.png`; zero console/page errors). Notified Backend Agent to restart `localhost:3000`.

- **2026-12-24 04:08 IST — [Frontend / UI Agent]:**
  - Completed **all steps (Step 1, Step 2, Step 3, Step 4)** plus Awwwards-level visual/motion/3D elevation (`GLSL Fresnel` blown-crystal glass rim shader with zero transmission cost, curved brushed-brass `XploR XR` pedestal nameplate, weighted `motion.dev` spring curves, crisp typography & spacing).
  - Removed temporary `/ui-audit` preview route and verified clean production build (`next build`), `typecheck` (0 errors), and `test:unit` (`22/22` pass).
  - Added dedicated `src/components/reveal/SnowGlobeScene.tsx` (single `<Canvas>`, `dynamic(..., { ssr: false })`, 3 trees, 1 glowing cottage, 1 gift box, 300 snow particles with 2s swirl on shake/swipe, warm/cool/ambient lights, clean disposal, WebGL fallback).
  - Integrated `<1.5s` envelope-to-globe transition in `EnvelopeReveal.tsx` (strict anti-spoiler: `GET /api/match` deferred until hold/shake/fallback, `POST /api/match/seen` called strictly after match name is visible, returning users enter globe with tag covered, Hide keeps globe visible, one-time confetti per version, purchase confirm dialog, reduced-motion & WebGL fallbacks).
  - Added `src/components/reveal/IstCountdown.tsx` (`Asia/Kolkata` IST) and completed Step 4 screens: Home status (IST countdown, budget, wishlist status), single-input Wishlist (`Saved` badge + frozen state), exact Pending copy (`"You're in. Waiting for the organizer to add you."`), and clean plain-table Admin (`AdminDashboard.tsx` + `ClubOpsDrawer.tsx` — strictly zero 3D/snow/confetti/spoilers, responsive at `390px`).
  - Playwright headless audit (`390×844` & `1280×800`) confirmed: `AUDIT_INITIAL_LOG: []`, `AUDIT_EARLY_RELEASE_LOG: []`, `STEP3_GLOBE_SHOWN: True`, `STEP3_PRE_SHAKE_LOG: ["GET /api/match"]`, `STEP3_POST_SHAKE_LOG: ["GET /api/match","POST /api/match/seen?v=2"]`, `STEP4_HOME_OVERFLOW: False`, `STEP4_ADMIN_OVERFLOW: False`, `CANVAS_COUNT: 0` on `/admin`, `CONSOLE_ERRORS: []`, `PAGE_ERRORS: []`.
  - Updated `ISS-002` ready for closeout (note: live authenticated DB session walkthrough on `/match` and `/admin` not yet run against a browser OAuth cookie, and physical Android hardware frame-rate not measured).

- **2026-12-24 04:07 IST — [Backend / Setup Agent]:**
  - Fixed duplicate `createFresnelGlassMaterial` and `createBrassPlateTexture` declarations in `src/lib/procedural-textures.ts` that were blocking `tsc --noEmit` and `next build` (left all other UI edits untouched).
  - Rebuilt `.next` (`npm run typecheck` + `npm run build` PASS) and restarted the `localhost:3000` production server replacing the stale pre-UI build (`task-182`).
  - Verified live `http://localhost:3000` with headless Playwright screenshots at `390×844` and `1280×800` (real 3D Envelope/Globe UI confirmed rendering; `/` → `200`, `/match` → `307`, `/admin` → `307`).
  - Flagged: temporary route `/ui-audit` is still present in the build output — remove before production deploy to Netlify.

- **2026-12-24 04:02 IST — [Frontend / UI Agent]:**
  - Implemented 3D hero landing page (`/`) at `xmas.faveinc.com` studio realism level (`LandingExperience.tsx`, `LandingScene3D.tsx`, `procedural-textures.ts`) + Step 1 2D sealed envelope reveal (`/match`, `EnvelopeReveal.tsx`, `MatchPanel.tsx`, `SnowBackdrop.tsx`, `BrandChrome.tsx`).
  - Installed `motion`, `tailwindcss`, `@tailwindcss/postcss`, `three`, `@react-three/fiber`, `@react-three/drei`, and `@types/three`. Added `postcss.config.mjs`, `src/app/globals.css`, and loaded `Fraunces` + `Inter` in `src/app/layout.tsx`.
  - Processed uploaded logo into `public/xplor-logo.png` (outer white corners made transparent; emblem pixels untouched) and extracted Portal Glow colors (`#4186AE`, `#4838B2`, `#9A2980`).
  - Preserved all backend contracts, zero-spoiler rules (`GET /api/match` deferred until hold completes or fallback clicked; `POST /api/match/seen` called only after match name is visible), and auth redirects (`307` + `no-store` on `/match`, `/admin`; `401` on `/api/match`).
  - Fixed 7 visual defects caught in Playwright inspection (UV normalization, corner letterpress aspect ratio, upright `XR` wax stamp, horizontal gold bezel ring on globe base, dome headroom, non-overlapping pill, headline wrapping at 390px, faster Envelope↔Globe transition).
  - Verification: `npm run build` (pass), `npm run typecheck` (pass), `npm run test:unit` (`22/22` pass), headless Playwright verified `/` (`390px` & `1280px`) and `EnvelopeReveal` interactive flows at `390px` (early release cancels cleanly with `[]`, 1.2s hold reveals match & acks once, Hide/re-reveal skips replay & duplicate ack, Mark gift as bought opens confirm dialog; zero console/page errors, zero horizontal overflow). Temp preview route deleted before final build.
  - Ready for user approval before proceeding to **Step 2 / Step 3 / Step 4** polish (note: authenticated end-to-end DB session test against live `/match` not yet run).

- **2026-12-24 03:59 IST — [Backend / Setup Agent]:**
  - Created `AGENTS.md`, `scripts/check-backend.ts`, and `scripts/bench-solver.ts`.
  - Backend health check passed: all 10 Neon tables live, `event_state (id=1)` seeded, `users=1`/`sessions=1`/`rate_limits=3` (live Google OAuth sign-in confirmed working). All HTTP auth guards return expected `200`/`401`/`307`.
  - `tsc --noEmit` and `npm run test:unit` (`22/22`) pass.
  - Note for UI Agent: `src/components/reveal/LandingExperience.tsx`, `LandingScene3D.tsx`, and `src/lib/procedural-textures.ts` were left untouched (uncommitted edits detected). Please run `npm run typecheck && npm run build` once your edits land and log completion here.
  - Logged `ISS-001` from solver benchmark (`repairAfterExclusionChange` optimization opportunity).
- **2026-12-24 03:55 IST — [Backend / Setup Agent]:**
  - Initialized git, added `prompt.txt` to `.gitignore`, verified staged diff clean of secrets, and pushed commit `8a61a9a` to `https://github.com/vignesh1814/secret_santa.git` (`main`).
- **2026-12-24 03:51 IST — [Backend / Setup Agent]:**
  - Linked Neon project `purple-rain-60640375` (`org-tiny-tooth-87586243`), configured `.env.local`, applied `db/schema.sql` + `db/seed.ts`.
  - Passed `4/4` real Neon Postgres integration tests (`A1`, `A3`, `A8`, `A9`) on temporary branch `audit-test-tmp` (deleted after run).
- 2026-12-25 Phase 1 UI - ChristmasIntro with public-domain artwork, original WebGL logo and animated transition. Home design and backend unchanged. Production build and 24 unit tests passed. Local review on port 3002.
- Christmas UI follow-up completed. Preserved the logo rig and backend. Tested wishlist and reveal with isolated fixtures, signed-out route guards, desktop and mobile layouts, typecheck, 24 unit tests and production build. Set future IST reveal time before an early draw.
- Removed globe flow and obsolete scene code. Added candlelit Glade jul interior and redesigned signed-in screens. Fixture browser checks, 24 tests and production build passed. No backend changes.
- Added three games, 3D pendants, stereo playback on interaction, original XploR artwork on both seals and a sender-only PNG maker. Production build and 24 tests passed. Checked both 1080x1920 previews against their download links. Browser save completion unconfirmed.
- Replaced the scene toolbar with labeled ornaments and moved invitation copy to the story panel. Tested on desktop and phone, including a simulated participant with 3D off. Production build, typecheck and 24 tests passed.
- Expanded the 3D viewport horizontally, bounded swing, revised mobile invitation and Google sign-in. Checked 320x640, 390x844, 1280x720 and 1440x810. Build and 24 tests passed.
