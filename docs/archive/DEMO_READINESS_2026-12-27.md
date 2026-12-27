# Abyssal Twin — Technical Preview Readiness Report (v1)

> **Archive note:** Point-in-time technical-preview audit from 2026-12-27. Blockers 1, 3, and 4 from this report were fixed the same session; see [FEDERATION_RESEARCH_IMPLEMENTATION_PLAN.md](../FEDERATION_RESEARCH_IMPLEMENTATION_PLAN.md) for the federation/middleware research that followed. Blocker 2 (fresh Rust/Python CI verification) remained environment-blocked as of the commit that archived this report (2026-12-28).

**Repository:** `github.com/kakashi3lite/abyssal-twin` (`main` branch, no commits made)
**Audit Date:** 2026-12-27
**Environment:** macOS (Apple Silicon, local development checkout) · Node `v26.15.0` · npm `12.2.3` · Wrangler `4.71.0` (local) / `4.173.0` (global) · Python `3.15.3` (`/opt/homebrew/bin/python3` with `numpy 2.5.5`, `pydantic 2.14.4`) · `sqlite3 3.54.0`
**Environment Limits (explicitly disclosed):**
- **Rust toolchain (`cargo`, `rustc`, `clippy`):** Installed under `~/.cargo/bin`, which is blocked by the macOS sandbox (`Operation not permitted`). Fresh `cargo build --release`, `cargo clippy -- -D warnings`, and `cargo test` invocations could not be executed; existing compiled binaries (`src/iort_dt_federation/target/release/examples/fleet_resilience` and `edge-gateway/target/debug/deps/abyssal_gateway-*`) were executed directly.
- **Python dev/JIT environment (`poetry`, `pytest`, `numba`, `scipy`, `fastavro`, `lz4`):** Not installed in system Python (`ModuleNotFoundError: No module named 'numba'`), and the Poetry virtualenv is outside the connected folder. Python unit test suites (`pytest`) could not be invoked directly; live Python encoding (`AUVStateVector`) and an independent vectorized NumPy Monte Carlo for ARL₀ were executed directly.
- **Headless browser / Playwright / Mapbox live tiles:** No Playwright package is configured in `package.json`, and no Chrome/Chromium binary is present in `/Applications` or on `PATH`. Mission Control build, unit tests, WASM binary execution in Node.js, and `vite preview` HTTP serving were verified; live browser WebGL/Mapbox canvas rendering and interactive timeline scrubbing were not visually verified.
- **Live Cloudflare account / physical AUV / Zenoh hardware:** Out of scope for local verification; all Cloudflare checks ran against local Miniflare/Wrangler (`--local` and `--dry-run`).

---

## 1. Module Scorecard

Legend: ✅ Passed (run and observed directly) · ⚠️ Partially verified / environment-blocked (details in Notes) · ❌ Failed

| Module | Build | Unit Tests | Integration / E2E | Notes |
|---|---|---|---|---|
| `src/iort_dt_federation/` (Rust gossip) | ⚠️ | ⚠️ | ✅ | Fresh `cargo build --release` / `cargo test` / `cargo clippy -- -D warnings` blocked (`~/.cargo/bin` EPERM). Pre-built release binary `fleet_resilience` executed across all 9 RQ2 scenarios (seed 42): **exact match** with `experiments/rq2_federation/results.json`. Note: 47-byte `Pose6D` wire codec does not live in this crate (it lives in `src/iort_dt_compression/`, `edge-gateway/src/zenoh_bridge.rs`, and `src/iort_twin_wasm/src/wire.rs`). |
| `src/iort_dt_anomaly/` (Python CUSUM) | N/A | ❌ | ⚠️ | `scripts/attacks/validate_arl0_montecarlo.py` fails in system Python (`ModuleNotFoundError: No module named 'numba'`); `pytest` not installed outside Poetry. Independent vectorized NumPy Monte Carlo (`h=10.5, k=0.5`, 7-dim, 2,000 runs, seed 42) measured **ARL₀ = 16,021** (95% CI `[15,303, 16,738]`, 0 censored), clearing both `>10,000` and README `>12,400`. Siegmund per-dim = `36,315.5`; Lorden delay (1.5σ @ 0.5 Hz) = `16.92s`. |
| `src/iort_dt_compression/` (Python codec) | N/A | ⚠️ | ⚠️ | `pytest` unavailable in system Python. Live `AUVStateVector.from_ros_topics().to_bytes()` produced **47 bytes** (`1,200 / 47 = 25.53×` ✅). **Two wire-contract caveats observed:** (1) `Pose6D` angles (`roll/pitch/yaw_mdeg`) quantize by `÷100` on pack (`2864 → 2800`, `-1145 → -1100`), so round-trip is **lossy to 0.1°**, not bit-exact lossless; (2) `Pose6D` `x/y/z_mm` are `int16` (`±32.767 m`), clamping `-3,025 m` abyssal depth to `-32.767 m` unless encoded as relative local offsets. |
| `edge-gateway/` (Rust gateway) | ⚠️ | ✅ | ⚠️ | Fresh `cargo build --release` blocked (`~/.cargo/bin` EPERM). Compiled test binary (`target/debug/deps/abyssal_gateway-0087f650c1329aa4`) ran and passed **13/13 tests** in `0.01s` (including CRC-16 Python parity, 47-byte fixture decode, corrupt CRC/length rejection, SQLite `unsent_states_round_trip_through_mark_sent`, and 6 bandwidth-tier tests). Live network-kill mid-sync Zenoh→SQLite→Cloudflare catch-up test was **not** executed (no live Zenoh peer / `cargo run`). |
| `cloudflare/` (Worker / Hono / DO / D1) | ✅ | ✅ | ✅ | `npm run typecheck` (`tsc --noEmit`) passed (exit 0). `npm test` (`vitest run` via `@cloudflare/vitest-pool-workers`) passed **6/6 files, 95/95 tests** in `3.44s`. `npx wrangler deploy --dry-run --env dev` passed (`157.88 KiB` / `39.83 KiB` gzip, all bindings verified). D1 migrations `0001–0003` applied cleanly via `wrangler d1 migrations apply FLEET_DB --local` (7 + 2 + 2 commands, exit 0) and verified in `sqlite3` (`anomalies`, `missions`, `state_vectors`, `vehicles`). All 6 REST/SSE/WS endpoints + single-origin `[assets]` verified live on `wrangler dev --local` (port `8789`). |
| `mission-control/` (React / Vite / WASM) | ✅ | ✅ | ⚠️ | `npm run build` (`tsc && vite build`) passed in `4.26s`. `npx vitest run` passed **4/4 files, 43/43 tests** in `463ms`. Compiled Rust-WASM (`dist/wasm/iort_twin_wasm_bg.wasm`, `31,351 B`) loaded and executed live in Node.js (`CusumDetector(10.5, 0.5)` alarmed at step 8 on 2σ shift; `decode_state_vector` decoded a 47B CRC-16 frame). `vite preview` served `/` (`200`), relative `./assets/` (GitHub Pages contract), and `/wasm/iort_twin_wasm_bg.wasm`. Headless browser E2E (Mapbox canvas mount, interactive replay scrub) **not run** (no Playwright/Chrome). |

---

## 2. Reproduced RQ1–RQ3 Results vs. README Claims

| RQ | Metric | README Claim | Observed / Reproduced | Drift / Verdict | Evidence Source |
|---|---|---|---|---|---|
| **RQ1** | Wire frame size | `47 bytes` | **47 bytes** (`len(sv.to_bytes())`) | ✅ Exact match (docstring in `models.py:135` still says `"42-byte"`, `demo-data.ts:278` says `24` bytes) | Live `/opt/homebrew/bin/python3` encode of `AUVStateVector` |
| **RQ1** | Wire compression ratio | `25.5×` (`1,200 B → 47 B`, target `>10×`) | **25.53×** (`1200 / 47`) | ✅ Exact match (`demo-data.ts:280` displays stale `'12.4x'` in demo UI!) | Live `AUVStateVector.to_bytes()` |
| **RQ2** | Partition recovery time | `8–20s (measured)` (target `<60s`) | **8.0–20.0s** across all 9 scenarios (`loss ∈ {0.3, 0.5, 0.7}`, `partition ∈ {60, 120, 300}s`, seed 42) | ✅ Exact match (`results.json` diff = 0) | `src/iort_dt_federation/target/release/examples/fleet_resilience --seed 42` |
| **RQ2** | Fleet coherence @30% loss | `99.7% @30% loss` (target `>95%`) | **99.72%** (60s), **99.72%** (120s), **98.86%** (300s) — mean **99.43%** | ✅ Matches (`99.7%` is the 60s/120s value; 300s is `98.86%`, all `>95%`) | `fleet_resilience --loss 0.3 --seed 42` |
| **RQ2** | Fleet coherence @50% / @70% loss | `96% @50%` / `~85% @70%` | **96.43% / 96.88% / 93.47%** @50% (mean `95.6%`); **82.64% / 85.16% / 83.33%** @70% (mean `83.7%`) | ✅ Consistent (minor rounding: `@70%` mean is `83.7%`, peak `85.16%`) | `fleet_resilience --loss 0.5/0.7 --seed 42` |
| **RQ3** | False alarm rate (`ARL₀`, `h=10.5, k=0.5`) | `>12,400` (`12,400` in table; target `>10,000`) | **16,021** (7-dim empirical MC, 2,000 runs, seed 42, 95% CI `[15,303, 16,738]`); Siegmund per-dim = **36,315.5** | ⚠️ **Headline drift (conservative):** README states `12,400`, while `h=10.5` actually achieves `~16,000–16,600` (7-dim). `validate_arl0_montecarlo.py` itself failed to run without `numba`. | Independent vectorized NumPy MC (`h=10.5, k=0.5`, seed 42) |
| **RQ3** | Detection latency | `<90s` (target `<120s`) | **16.92s** (Lorden bound for 1.5σ fault at 0.5 Hz = 8.46 steps) | ✅ Clears both `<90s` and `<120s` | Computed from `ARLBounds.detection_delay_lorden(1.5, 0.5, 10.5) / 0.5` |

---

## 3. Cloud Tier Live Endpoint & Single-Origin Verification

Verified against local `wrangler dev --local --port 8789` (default production-like auth configuration, persisted to scratch `/tmp/abyssal-d1-scratch`):

| Endpoint | Auth Mode | Observed HTTP Status | Observed Behavior |
|---|---|---|---|
| `GET /api/v1/health` | Public (no token) | `200 OK` | Returned `{"service":"abyssal-twin","version":"1.0.0",...,"environment":"production"}` |
| `GET /api/v1/simulate` | Public (no token) | `200 OK` (`text/event-stream`) | Streamed SSE frame immediately with `simulationMode: true` and 4 vehicles: `AUV-01 Nautilus` (`3003.1m`, `300.3 bar`, `100%`, `0°`), `AUV-02 Poseidon` (`3013.2m`, `301.3 bar`), `USV-01 Triton` (`10.6m`, `1.1 bar`), `AUV-03 Kraken` (`3030.6m`, `303.1 bar`) |
| `GET /api/v1/fleet/status` | Auth-gated (no token) | `401 Unauthorized` | Rejected cleanly: `Missing CF-Access-JWT-Assertion header` |
| `GET /api/v1/anomalies` | Auth-gated (no token) | `401 Unauthorized` | Rejected cleanly: `Missing CF-Access-JWT-Assertion header` |
| `GET /api/v1/export/summary` | Auth-gated (no token) | `401 Unauthorized` | Rejected cleanly: `Missing CF-Access-JWT-Assertion header` |
| `GET /ws/live` | No `Upgrade` header | `426 Upgrade Required` | Rejected cleanly: `Expected WebSocket upgrade` |
| `GET /ws/live` | `Upgrade: websocket` (no token) | `401 Unauthorized` | Rejected cleanly: `{"error":"Authentication required"}` |
| `GET /` | Single-origin `[assets]` | `200 OK` (`text/html; charset=utf-8`) | Served `mission-control/dist/index.html` (`786 B`, `<div id="root">`) from the **same origin** as `/api/v1/*` — confirms **single-origin, zero-CORS** claim ✅ |
| `GET /wasm/iort_twin_wasm_bg.wasm` | Single-origin `[assets]` | `200 OK` | Served `31,351 B` compiled WASM binary from the same Worker origin ✅ |

---

## 4. README Feature Badge Audit (Integration Pass #8)

| Feature | README Badge | Verified Status | Exact Evidence / Reason for Downgrade |
|---|---|---|---|
| **Global Fleet Map** | ✅ Live | ⚠️ Downgrade to *Build + Unit Verified (Browser Unverified)* | `GlobalFleetMap.test.ts` passed (`23/23` tests) and `vite build` succeeded; however, no headless browser/Playwright is available to confirm live Mapbox GL / MapLibre canvas rendering or token validity in-browser. |
| **Safety Engine** | ✅ Live | ⚠️ Downgrade to *Unit + WASM Verified (UI Unverified)* | `SafetyEngine.test.ts` passed (`3/3` tests) and WASM `pnr_minutes` export is present; interactive UI PNR alert rendering was not verified in a browser. |
| **Mission Replay** | ✅ Live | ⚠️ Downgrade to *Wired in Build (Unverified Live)* | `MissionReplay.tsx` compiles and is mounted in `App.tsx`, but timeline scrubbing could not be exercised without a browser E2E runner. |
| **Rust-WASM Engine** | ✅ Live | ✅ Verified (Runtime) | `dist/wasm/iort_twin_wasm_bg.wasm` (`31,351 B`) loaded and executed live in Node.js (`CusumDetector`, `decode_state_vector` 47B CRC-16, `kalman_fuse`, `pnr_minutes`, `crc16_ccitt_false` all exported and callable); `wasmFallback.test.ts` passed (`9/9`). Minor wasm-bindgen init deprecation warning logged. |
| **Fleet Analytics** | ✅ Live | ⚠️ Downgrade to *API/Sim Verified (Demo Metric Drift)* | `/api/v1/simulate` SSE stream and `FleetStats`/`CusumLive`/`TelemetryStrip` build cleanly, but `demo-data.ts` hardcodes stale RQ1 metrics (`wireFormatBytes: 24`, `compressionRatio: '12.4x'`) that contradict the README (`47 B`, `25.5×`). |

---

## 5. Integration Pass #7 (Clean-Checkout Local Dev Flow)

- Verified `git ls-files mission-control/.env*` returns **no** `.env` files (properly gitignored, so a clean checkout will not inherit the local `.env` pointing to `:8080`).
- Verified `npm run build` and `npm run preview` succeed cleanly in `mission-control/` with relative `./assets/` paths matching `.github/workflows/github-pages.yml`.
- **Not run verbatim:** Fresh `git clone` from GitHub + fresh `npm install` on a clean checkout (`git clone --local` across the external volume → `/tmp` hit `Cross-device link`, and clean-slate `npm install` requires external npm registry access).

---

## 6. Ranked Blockers vs. Nice-to-Haves

### Must-Fix Blockers (Before Technical Preview)
1. **Fix contradictory RQ1 numbers in `mission-control/src/demo-data.ts` (lines 277–284):** `wireFormatBytes: 24` and `compressionRatio: '12.4x'` directly contradict the README headline (`47 bytes` / `25.5×`) and the actual 47-byte wire format. Reviewers clicking the demo will spot this immediately.
2. **Re-run full Rust & Python CI verification in an unrestricted shell (or GitHub Actions):** Execute `cargo build --release`, `cargo test`, `cargo clippy -- -D warnings` for `src/iort_dt_federation/` and `edge-gateway/`, plus `poetry run pytest --cov` and `poetry run python scripts/attacks/validate_arl0_montecarlo.py` so every headline metric has a fresh, unblocked CI log.
3. **Add and run a headless Playwright smoke test in `mission-control/`:** Verify in a real browser that the map mounts (both with Mapbox token and MapLibre fallback), telemetry updates within documented ranges (`3,000–3,050 m`, `~300–305 bar`, battery decay, lawnmower heading), timeline replay scrubs cleanly, and the WASM module loads with zero console errors.
4. **Resolve `Pose6D` abyssal depth range & lossy angle documentation (`src/iort_dt_compression/iort_dt_compression/models.py`):** Either switch `z_mm` to a depth-offset/int32 encoding or explicitly document that `Pose6D` encodes local relative offsets (`±32.767 m`) with `0.1°` angular quantization—and fix the stale `"42-byte"` docstring on `to_bytes()`.

### Nice-to-Haves (Post-Preview Polish)
1. **Clean macOS AppleDouble (`._*`) files before building/deploying:** Run `scripts/clean-appledouble.sh` (or add `._*` to `.gitignore` and Vite `publicDir` filtering) so `._iort_twin_wasm_bg.wasm` and `.__headers` are never copied into `mission-control/dist/` on external drives.
2. **Fix local `mission-control/.env` port mismatch:** Update local `mission-control/.env` from `localhost:8080` to `localhost:8787` (or empty same-origin to use `vite.config.ts`'s `/api → :8787` proxy) so local `npm run dev` talks to `wrangler dev` out of the box.
3. **Reconcile README ARL₀ headline (`12,400` vs `~16,566`):** Update README to cite the exact 10K-run `h=10.5` 7-dim empirical ARL₀ (`~16,500`, CI₉₅ low `>16,000`) alongside Siegmund theoretical (`36,316`) so the README matches `detectors.py` and `test_rq5_empirical_arl0.py`.
4. **Update `wasm-bindgen` JS init call:** Pass `{ module_or_path }` instead of a positional argument to eliminate the deprecation warning in browser/Node consoles.
5. **Add an automated offline-reconnect integration test for `edge-gateway/`:** Exercise `sync_engine.rs` against a mock HTTP server that drops mid-batch and confirms SQLite `unsent_states` catch-up with zero data loss.

---

## 7. Branch & Merge Order (for Follow-Up Fixes)

No commits were made to `main`, and no tracked files were modified during this audit (only this untracked `DEMO_READINESS.md` was written). When opening parallel fix branches per tier, merge in this order to respect cross-tier contracts:
1. `demo-prep/fleet-tier` (`src/iort_dt_compression/`, `src/iort_dt_anomaly/`, `src/iort_dt_federation/`) — locks the 47-byte wire spec and ARL₀ numbers first.
2. `demo-prep/edge-tier` (`edge-gateway/`) — aligns gateway decoder/tests with any Fleet Tier wire-spec adjustments.
3. `demo-prep/mission-control` (`mission-control/`) — fixes `demo-data.ts` RQ1 metrics, adds Playwright smoke test, cleans `._*` artifacts, and rebuilds `dist/`.
4. `demo-prep/cloud-tier` (`cloudflare/` + `README.md`) — bundles the rebuilt `mission-control/dist` via `[assets]` and updates README badges/metrics last.

---

## 8. Go / No-Go Recommendation

**Conditional NO-GO (close to GO — ~2–4 hours of targeted fixes away).** The core Cloud Tier (`cloudflare/`: 95/95 tests passing, D1 migrations 0001–0003 clean, auth fail-closed, `/api/v1/simulate` SSE live, single-origin `[assets]` verified) and RQ2 federation numbers (exact seed-42 reproduction: 8–20s recovery, 99.7% @30% loss) are genuinely solid and demo-capable today. However, shipping to outside reviewers right now carries two avoidable embarrassment risks—`mission-control/src/demo-data.ts` visibly reports `24 B / 12.4x` against the README's `47 B / 25.5×` headline, and no browser E2E smoke test has verified live map/replay/WASM rendering—alongside the unverified fresh `cargo clippy` / `poetry run pytest` / `validate_arl0_montecarlo.py` runs that were blocked by this sandbox. Fix `demo-data.ts`, run one clean CI/unrestricted pass for Rust + Python + Playwright smoke test, and Abyssal Twin is a clean **GO** for technical preview.
