# Federation & Impact Implementation Plan

**Status:** Planning document (not yet implemented). Synthesizes two deep-research
passes (7 research tracks total, 63 cited sources) into file-level, actionable tasks
for the Abyssal Twin codebase. No commits were made by writing this document; it is
meant to be picked up and executed incrementally, phase by phase.

**How to use this doc:** each phase lists concrete tasks against real files already
in this repo, with the specific paper/source backing the recommendation and a
concrete acceptance criterion (ideally one that plugs into the existing
`rq-validation.yml` CI gate pattern). Check items off as PRs land. Do not start a
later phase's tasks before its "Prerequisite" line is satisfied.

---

## 0. Verified Baseline (as of 2026-12-28 — don't redo this work)

Direct inspection of this repository, not assumption, confirms the following are
**already in place**:

- `CITATION.cff` (repo root) — present, but `authors` has only a single
  `family-names: kakashi3lite` entry (no given-names, no ORCID).
- `LICENSE` — Apache-2.0, OSI-approved, satisfies FAIR4RS R1.1 and JOSS's license
  requirement as-is.
- `SECURITY.md` (repo root) — present.
- `.github/ISSUE_TEMPLATE/`, `.github/PULL_REQUEST_TEMPLATE/` — present.
- `.github/dependabot.yml` — present.
- CI: `.github/workflows/ci-master.yml`, `rq-validation.yml` (gates PRs touching
  `src/**`, `docker/**`, `experiments/**`, `tests/**` on explicit numeric
  thresholds — `RQ1_COMPRESSION_THRESHOLD=10.0`, `RQ1_F1_THRESHOLD=0.90`,
  `RQ3_ARL0_THRESHOLD=10000`, `RQ3_DETECTION_THRESHOLD=120`),
  `security-orchestration.yml` (weekly CodeQL across TypeScript/Rust/Python +
  Trivy filesystem scan), `provenance.yml` (SLSA-style build/attest/publish).

**Confirmed genuine gaps** (do not assume others beyond this list without
re-checking the repo):

- No `CONTRIBUTING.md`, no `CODE_OF_CONDUCT.md`, no `paper.md`.
- Zenodo's GitHub integration is not yet enabled on the repo (free, reversible,
  takes minutes — see Phase 5).
- `security-orchestration.yml`'s `audit` job grants `contents: write` at the
  top-level workflow scope rather than scoping it to the step that needs it —
  worth tightening for OpenSSF Scorecard's Token-Permissions check.
- Branch-protection settings (GitHub repo Settings → Branches, not a file) were
  not verified in this pass — check directly before relying on any
  Branch-Protection Scorecard assumption.

---

## 1. Phase 1 — Middleware (replace the hand-rolled bridge, don't rebuild it)

**Prerequisite:** none — can start immediately, independent of other phases.

**Target files:** `edge-gateway/src/zenoh_bridge.rs` (currently exposes
`pub async fn run(config: AcousticConfig, cache: LocalCache) -> Result<()>` and a
`pub struct AnomalyAlert`), `edge-gateway/src/sync_engine.rs`,
`edge-gateway/zenoh-client.json5`.

1.1. Spike: stand up `rmw_zenoh` (Tier-1 in ROS 2 Kilted Kaiju) against a throwaway
   ROS 2 node to confirm router-to-router TCP federation replaces what
   `zenoh_bridge.rs::run()` does by hand today — [rmw_zenoh design.md](https://github.com/ros2/rmw_zenoh/blob/rolling/docs/design.md),
   [rmw_zenoh README.md](https://github.com/ros2/rmw_zenoh/blob/rolling/README.md).
   Acceptance: a minimal ROS 2 pub/sub pair communicates over Zenoh with
   `ZENOH_CONFIG_OVERRIDE` router-to-router federation, no custom bridge code.

1.2. Do **not** mix `rmw_zenoh` with the `zenoh-plugin-ros2dds` bridge pattern —
   they use incompatible key-expression schemes and cannot interoperate
   [rmw_zenoh README.md](https://github.com/ros2/rmw_zenoh/blob/rolling/README.md).
   Pick one Zenoh integration style for the edge-gateway hop.

1.3. For the acoustic-modem hop specifically, evaluate `rmw_desert`'s design
   pattern (CBOR serialization over the DESERT Underwater stack, sea-trial
   validated) as the acoustic-specific layer underneath the WAN hop, rather than
   extending `zenoh_bridge.rs` further — [ROS-DESERT sea trial](https://arxiv.org/pdf/2605.23553.pdf),
   [ROS talks underwater](https://signet.dei.unipd.it/wp-content/uploads/2025/10/Metrosea_costa.pdf).

1.4. Acceptance criterion for this phase: a new `experiments/rq_middleware/`
   validation script (mirroring the existing `experiments/rq1_sync_tradeoff/`
   pattern already wired into `rq-validation.yml`) demonstrating the `rmw_zenoh`
   path reproduces the same `/api/v1/simulate` SSE behavior verified in
   `DEMO_READINESS.md`, before any code in `zenoh_bridge.rs` is removed.

---

## 2. Phase 2 — Federation layer (delta-CRDTs, OR-Sets, Zenoh Regions)

**Prerequisite:** none — independent of Phase 1, can run in parallel.

**Target files:** `src/iort_dt_federation/src/lib.rs`, `src/iort_dt_federation/src/simulation.rs`
(this is what `fleet_resilience --seed 42` already benchmarks),
`edge-gateway/src/local_cache.rs`, `edge-gateway/src/sync_engine.rs`.

2.1. Replace full-row SQLite state sync (`local_cache.rs` / `sync_engine.rs`) with
   delta-state CRDTs (δ-mutators joined to local+remote state) for AUV state
   propagation — [Efficient State-based CRDTs by Delta-Mutation](https://arxiv.org/abs/1410.2803).
   Acceptance: re-run `fleet_resilience --seed 42` after the change and confirm
   partition-recovery time at 30/50/70% loss does not regress against the
   existing 8.0–20.0s / 99.7%/95.6%/83.7% baseline in `experiments/rq2_federation/results.json`.

2.2. Adopt an Add-Wins Observed-Remove Set (OR-Set, dotted replica-id+counter
   identifiers) for any per-vehicle waypoint/task set state updated while
   partitioned, replacing last-writer-wins-by-timestamp —
   [Approaches to CRDTs](https://ar5iv.labs.arxiv.org/html/2310.18220).
   Acceptance: a new property test (`tests/property/test_rq2_orset_merge.py` or
   Rust equivalent in `src/iort_dt_federation/tests/`) proving merge order never
   loses a concurrent add, mirroring the existing `tests/property/test_rq1_bounds.py` pattern.

2.3. Evaluate Zenoh's "Regions" topology (1.9.x "Longwang", April 2026) for the
   edge-gateway-to-Cloudflare hop, configuring the gateway as a lightweight
   client/sub-region rather than a full router toward
   `edge-gateway/src/cloudflare_client.rs` — [Zenoh 1.9.x: Longwang](https://zenoh.io/blog/2026-04-16-zenoh-longwang/).
   Acceptance: measured reduction in gateway CPU/memory footprint under the same
   `fleet_resilience` load, logged alongside the existing RQ2 metrics.

2.4. Make anti-entropy interval and gossip fanout explicit, tunable config values
   in `edge-gateway/config.toml` (not implicit constants) — modeled on the
   `drones-crdt` reference design (3s delta / 60s anti-entropy / fanout 3 / TTL 4)
   — [heitortanoue/drones-crdt](https://github.com/heitortanoue/drones-crdt).
   Acceptance: a documented config knob with a default that does not regress the
   existing 8–20s recovery window.

---

## 3. Phase 3 — Anomaly detection (CUSUM hardening)

**Prerequisite:** none — independent, but do after Phase 2's OR-Set work lands if
   touching the same state structs, to avoid merge conflicts.

**Target file:** `src/iort_dt_anomaly/iort_dt_anomaly/detectors.py`.

3.1. Pilot Online Kernel CUSUM as an alternative detector, since it is reported
   as more sensitive than Shewhart-chart-type procedures to small changes —
   exactly the 1.5-sigma fault magnitude this project already targets —
   [Online Kernel CUSUM](https://arxiv.org/abs/2211.15070v2). Implement behind a
   feature flag in `detectors.py` so the existing CUSUM path remains the default
   until validated.
   Acceptance: re-run the existing Monte Carlo validation
   (`scripts/attacks/validate_arl0_montecarlo.py`) against the new detector and
   confirm it does not regress the current ARL₀ ≈16,021 / Lorden delay ≈16.92s
   pair before considering a default-path switch. This also finally clears the
   `RQ3_ARL0_THRESHOLD=10000` / `RQ3_DETECTION_THRESHOLD=120` gates in
   `rq-validation.yml` with the new path, not just the old one.

3.2. Isolate CUSUM detectors per-vehicle rather than aggregating fleet-wide, given
   that a single dishonest/faulty sensor degrades CUSUM's normally-logarithmic
   delay-vs-ARL scaling to linear in distributed multi-sensor settings —
   [Byzantine Fault Tolerant Distributed Quickest Change Detection](https://arxiv.org/html/1306.2086v2).
   Acceptance: confirm `detectors.py`'s aggregation path (if any) is per-`auv_id`,
   not pooled across the fleet; add a regression test if it currently pools.

3.3. Leave the `AnomalyAlert` struct surface in `edge-gateway/src/zenoh_bridge.rs`
   unchanged in this phase — only the detection logic in `detectors.py` and its
   Rust-WASM counterpart in `src/iort_twin_wasm/` need touching.

---

## 4. Phase 4 — Field-readiness gaps (before any field-deployment claim)

**Prerequisite:** none, but should land before any external pitch claiming
"field-ready" or "operational," since these are the gaps real operators named.

4.1. **C2/mission-control integration path, not a standalone dashboard.** LANTERNFISH
   federated into TAK-enabled government systems / Maven Smart System; MBARI/Saildrone
   integrate into their own Mission Control/Mission Portal — a research dashboard
   alone does not meet this bar — [LANTERNFISH coverage](https://www.integer-tech.com/integer-technologies-bedrock-ocean-and-liquid-robotics-complete-successful-maritime-autonomy-demonstration-for-u-s-navy/),
   [Saildrone Mission Management](https://www.saildrone.com/news/saildrone-mission-management).
   Action: document (in `docs/`) a concrete integration contract — e.g. a REST/SSE
   export schema from `cloudflare/` that a third-party C2 system could consume —
   even before building a real integration.

4.2. **Documented safety-of-life decision protocol for submerged/out-of-contact
   vehicles.** Operators need "a trusted understanding of what the vehicle can
   accomplish" while out of contact — [LANTERNFISH coverage](https://www.integer-tech.com/integer-technologies-bedrock-ocean-and-liquid-robotics-complete-successful-maritime-autonomy-demonstration-for-u-s-navy/).
   Action: write `docs/SAFETY_DECISION_PROTOCOL.md` documenting exactly what the
   `etPnr` (point-of-no-return) calculation in the SafetyEngine does and does not
   guarantee, consistent with the existing honesty-contract pattern already in
   `mission-control/src/lib/fleetAdapter.ts` (never fabricating battery/PNR when
   the wire doesn't carry it).

4.3. **Honest, sub-100% uptime expectation.** Saildrone reports 92% six-month fleet
   uptime as a headline achievement, not a baseline — [Saildrone Baltic uptime](https://www.saildrone.com/news/6-months-92-uptime-saildrone-persistent-on-station-force-baltic-sea).
   Action: remove or caveat any README/marketing language implying continuous
   100% availability; state an explicit target SLO instead once real deployment
   data exists.

---

## 5. Phase 5 — Open-source impact & adoption (cheap, mechanical, do first)

**Prerequisite:** none. This phase has the lowest engineering cost relative to
impact and can be done in a single sitting.

5.1. **Enable Zenodo's GitHub integration** on the public `kakashi3lite/abyssal-twin`
   repo (Settings → connect GitHub account → toggle repo on) — free, closes
   FAIR4RS Findable (F1/F1.2) — [Enable a repository](https://help.zenodo.org/docs/vcs/enable-repository/).
   Tag the first archived release honestly, e.g. `v0.x-technical-preview`, so the
   DOI timestamp doesn't misrepresent maturity.

5.2. **Enrich `CITATION.cff`** — add proper `given-names`/`family-names` instead of
   the current single `family-names: kakashi3lite` entry, and add the `doi` field
   once Zenodo mints one — [CITATION.cff file](https://help.zenodo.org/docs/vcs/describe-software/citation-file/).
   Do **not** also add a `.zenodo.json` — if present, Zenodo ignores `CITATION.cff`
   entirely.

5.3. **Add `CONTRIBUTING.md` and `CODE_OF_CONDUCT.md`** at repo root — closes the
   last two items on GitHub's Community Standards checklist and is explicitly
   checked by JOSS's single-author maturity bar — [About community profiles](https://docs.github.com/en/communities/setting-up-your-project-for-healthy-contributions/about-community-profiles-for-public-repositories),
   [JOSS Editorial Guide](https://joss.readthedocs.io/en/latest/editing.html).

5.4. **Write `paper.md`** summarizing the RQ1–RQ3 findings, citing the CI-gated
   numeric thresholds in `rq-validation.yml` as the reproducible-benchmark
   evidence JOSS's "Research impact statement" criterion requires —
   [JOSS Review criteria](https://joss.readthedocs.io/en/latest/review_criteria.html).
   This is the single highest-leverage item in this phase: it converts work
   already done into the specific artifact JOSS reviewers are instructed to check.

5.5. **Tighten `security-orchestration.yml`'s permissions** — scope `contents: write`
   to the specific step that needs it rather than the whole workflow, for the
   OpenSSF Scorecard Token-Permissions check — [scorecard/docs/checks.md](https://github.com/ossf/scorecard/blob/main/docs/checks.md).
   Then **run the actual Scorecard tool** against the repo rather than estimating
   — Branch-Protection is a GitHub setting this plan could not verify from files.

5.6. **ROS 2 package indexing** (optional, later): Apache-2.0 already satisfies the
   OSI-license requirement; remaining steps are REP 144 package-name compliance
   and a PR to `ros/rosdistro` — [ROS 2 package indexing](https://docs.ros.org/en/humble/How-To-Guides/Releasing/Index-Your-Packages.html).
   Only pursue this once Phase 1's `rmw_zenoh` evaluation concludes it's worth
   shipping as an installable ROS 2 package.

---

## 6. Funding applications (track against calendar, not code)

| Program | Max award | Solo-developer eligible | Action |
|---|---|---|---|
| Navy SBIR/STTR Phase I | ~$140K (example award) | Yes — one-employee startup qualifies [SBIR tutorial](https://www.sbir.gov/tutorials/program-basics/tutorial-2) | Only currently-open, solo-eligible program found; monitor recurring UUV/AUV-topic solicitations |
| NOAA Ocean Technology Transition | ~$400K/yr, 1–3 yrs | No — needs an eligible entity partner | FY2026: full applications were due July 15, 2026 — confirm FY2027 cycle timing [NOAA OTT](https://ioos.noaa.gov/news/ott-funding-opportunity-2026-open/) |
| Schmidt Marine Technology Partners | $100K–$400K, ~1 yr | Yes — explicitly welcomes open-source non-profits [Schmidt Marine](https://trdf.technion.ac.il/en/calls-for-proposals/schmidt-family-foundation-marine-technology-partners-novel-technologies-that-solve-ocean-problems-initial-600-word-proposals/) | 2026 portal closed — watch for 2027 window [portal closed](https://schmidtmarine.org/proposals/) |

---

## 7. Consolidated references

All sources cited above, deduplicated:

- [rmw_zenoh design.md](https://github.com/ros2/rmw_zenoh/blob/rolling/docs/design.md)
- [rmw_zenoh README.md](https://github.com/ros2/rmw_zenoh/blob/rolling/README.md)
- [ROS-DESERT sea trial validation](https://arxiv.org/pdf/2605.23553.pdf)
- [ROS talks underwater (Costa, Campagnaro, Zorzi)](https://signet.dei.unipd.it/wp-content/uploads/2025/10/Metrosea_costa.pdf)
- [Efficient State-based CRDTs by Delta-Mutation](https://arxiv.org/abs/1410.2803)
- [Approaches to Conflict-free Replicated Data Types](https://ar5iv.labs.arxiv.org/html/2310.18220)
- [heitortanoue/drones-crdt](https://github.com/heitortanoue/drones-crdt)
- [Zenoh 1.9.x: Longwang](https://zenoh.io/blog/2026-04-16-zenoh-longwang/)
- [Online Kernel CUSUM for Change-Point Detection](https://arxiv.org/abs/2211.15070v2)
- [Byzantine Fault Tolerant Distributed Quickest Change Detection](https://arxiv.org/html/1306.2086v2)
- [Integer Technologies LANTERNFISH press release](https://www.integer-tech.com/integer-technologies-bedrock-ocean-and-liquid-robotics-complete-successful-maritime-autonomy-demonstration-for-u-s-navy/)
- [Saildrone Mission Management](https://www.saildrone.com/news/saildrone-mission-management)
- [Saildrone Baltic Sea uptime report](https://www.saildrone.com/news/6-months-92-uptime-saildrone-persistent-on-station-force-baltic-sea)
- [Enable a repository (Zenodo)](https://help.zenodo.org/docs/vcs/enable-repository/)
- [CITATION.cff file (Zenodo docs)](https://help.zenodo.org/docs/vcs/describe-software/citation-file/)
- [About community profiles (GitHub docs)](https://docs.github.com/en/communities/setting-up-your-project-for-healthy-contributions/about-community-profiles-for-public-repositories)
- [JOSS Review criteria](https://joss.readthedocs.io/en/latest/review_criteria.html)
- [JOSS Editorial Guide](https://joss.readthedocs.io/en/latest/editing.html)
- [OpenSSF Scorecard checks](https://github.com/ossf/scorecard/blob/main/docs/checks.md)
- [SBIR eligibility tutorial](https://www.sbir.gov/tutorials/program-basics/tutorial-2)
- [NOAA OTT funding](https://ioos.noaa.gov/news/ott-funding-opportunity-2026-open/)
- [Schmidt Marine Technology Partners](https://trdf.technion.ac.il/en/calls-for-proposals/schmidt-family-foundation-marine-technology-partners-novel-technologies-that-solve-ocean-problems-initial-600-word-proposals/)

Full source lists with additional context live in the two finalized research
reports this plan was built from: *"Federating Abyssal Twin: Middleware & Research
Roadmap for AUV Fleet Digital Twins"* (42 sources) and *"Zenodo Archival &
Research-Impact Rating for Abyssal Twin"* (21 sources).

---

## 8. Risk notes

- Every phase above is additive/evaluative first (spikes, pilots behind feature
  flags, re-running existing benchmarks) before any removal of working code —
  none of this should be merged by replacing `zenoh_bridge.rs` or `detectors.py`
  outright without a passing comparison against current `rq-validation.yml` gates.
- No commits were made to `main` by writing this document.
