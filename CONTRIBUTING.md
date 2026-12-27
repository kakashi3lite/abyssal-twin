# Contributing to Abyssal Twin

Thanks for your interest in contributing. Abyssal Twin is a federated digital-twin
infrastructure for AUV (autonomous underwater vehicle) fleets, built across three
languages in one monorepo: Rust for the edge/federation layer, TypeScript for the
mission-control frontend and Cloudflare backend, and Python for the compression and
anomaly-detection research code. This document covers how to get a local dev
environment running, how to test your changes before opening a PR, and what the CI
pipeline will check once you do.

This is currently a solo-maintained project (kakashi3lite), so response times on
issues and PRs may vary — please be patient, and feel free to ping if something
sits untouched for a while.

## Project layout

- **Rust** — `edge-gateway/` (the edge gateway binary), `src/iort_dt_federation/`
  (the gossip federation layer, including the `fleet_resilience` example binary
  used for the RQ2 benchmarks), `src/iort_twin_wasm/` (the Rust-WASM module
  consumed by `mission-control/`).
- **TypeScript** — `mission-control/` (React/Vite frontend), `cloudflare/`
  (Cloudflare Worker backend, deployed via Wrangler).
- **Python** — `src/iort_dt_compression/` (the wire codec / `Pose6D` /
  `AUVStateVector` models) and `src/iort_dt_anomaly/` (the CUSUM-based anomaly
  detectors), both managed with Poetry.

## Local setup

### Rust (`edge-gateway/`, `src/iort_dt_federation/`, `src/iort_twin_wasm/`)

```bash
# From the relevant crate directory, e.g. edge-gateway/ or src/iort_dt_federation/
cargo build --release
cargo test
cargo clippy -- -D warnings
```

Each Rust crate has its own `Cargo.toml` — run these commands from inside the
specific crate directory you're working in, not the repo root.

### TypeScript (`mission-control/`, `cloudflare/`)

```bash
cd mission-control   # or cloudflare/
npm install
npm run build         # tsc && vite build
npm run test          # vitest
npm run test:e2e      # Playwright smoke test (mission-control/ only; requires
                       # a running local server — see mission-control/playwright.config.ts)
```

`cloudflare/` additionally supports `npx wrangler dev --local` for local testing
against the Worker/D1/Durable Objects stack.

### Python (`src/iort_dt_compression/`, `src/iort_dt_anomaly/`)

```bash
poetry install --with dev
poetry run pytest
```

Poetry resolves and installs both packages' dependencies from the repo-root
`pyproject.toml` / `poetry.lock`.

## Before opening a PR: run the tests that matter to your change

At minimum, run the test suite for whichever language(s) your change touches
(see above). If your change touches `src/`, `docker/`, `experiments/`, or `tests/`,
also read the next section carefully — those paths are held to a higher bar than
"tests pass."

## The research-question (RQ) CI gates — read this before touching `src/`, `experiments/`, or `tests/`

Abyssal Twin makes specific, numeric research claims, and `.github/workflows/rq-validation.yml`
enforces them automatically on every PR that touches `src/**`, `docker/**`,
`experiments/**`, or `tests/**`. This means **a PR can fail CI even if every unit
test passes**, if it regresses one of these thresholds:

- **RQ1 (wire compression & sync quality)** — compression ratio must stay above
  `10:1` and F1 score above `0.90`. Validated by
  `experiments/rq1_sync_tradeoff/run.py` and the property tests in
  `tests/property/test_rq1_bounds.py`.
- **RQ2 (federated coordination)** — partition-recovery and coherence numbers are
  checked against `experiments/rq2_federation/results.json` via
  `experiments/rq2_federation/validate.py`.
- **RQ3 (anomaly detection)** — the CUSUM detector's empirical average run length
  to false alarm (ARL₀) must stay above `10,000`, and detection delay must stay
  under `120` seconds. Validated by `tests/property/test_rq3_arl.py` and
  `tests/property/test_rq5_empirical_arl0.py`.
- **RQ4 (secure handshake / HMAC)** — checked by `tests/property/test_rq4_hmac.py`.

If you're changing anything in the compression codec, the federation/gossip logic,
or the anomaly detectors, run the relevant script(s) above locally first — e.g.
`poetry run python experiments/rq1_sync_tradeoff/run.py` — and confirm the numbers
still clear these thresholds before pushing. If your change is expected to move
one of these numbers (even to improve it), say so explicitly in your PR
description, since the CI gate will flag any deviation from the current baseline
and a maintainer will need to confirm the new threshold is intentional.

There's also a dedicated issue template
(`.github/ISSUE_TEMPLATE/rq_failure.yml`) for reporting an RQ validation failure
you can't resolve yourself.

## Other CI you should know about

- **`security-orchestration.yml`** runs CodeQL (across TypeScript, Rust, and
  Python) and dependency auditing on a weekly schedule — not on every PR, but
  worth knowing if a scheduled run flags something in code you touched.
- **`provenance.yml`** builds and cryptographically attests container images on
  tags and pushes to `main`.

## Reporting a security issue

Do not open a public GitHub issue for a security vulnerability. See
[`SECURITY.md`](./SECURITY.md) for the private reporting process and current
response-time commitments.

## PR and issue conventions

- Use the existing PR template at `.github/PULL_REQUEST_TEMPLATE/pull_request_template.md` —
  it will load automatically when you open a PR.
- Use the appropriate issue template under `.github/ISSUE_TEMPLATE/` —
  `bug_report.yml` for bugs, `rq_failure.yml` for a research-question validation
  failure, or `security.yml` (note: for non-sensitive security-process questions
  only — an actual vulnerability goes through the private process in
  `SECURITY.md`, not a public issue).
- Keep PRs scoped to one logical change where possible — it makes the RQ-gate
  diffs easier to reason about.
