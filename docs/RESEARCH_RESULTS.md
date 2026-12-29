# Research Results & Impact

This document is the detailed, numbers-first companion to the headline table in
[`README.md`](../README.md). Every figure below comes from a reproducible
experiment in this repository — not an aspirational target. Where a comparison
to outside research is made, it is cited; where no directly comparable published
benchmark exists, that is stated explicitly rather than implied.

**Provenance:** these results were independently reproduced and audited on
2026-12-27 (see [`docs/archive/DEMO_READINESS_2026-12-27.md`](archive/DEMO_READINESS_2026-12-27.md)),
and the 2026-12-28 research pass that followed is recorded in
[`docs/FEDERATION_RESEARCH_IMPLEMENTATION_PLAN.md`](FEDERATION_RESEARCH_IMPLEMENTATION_PLAN.md).

---

## Methodology & Reproducibility

Every number on this page is produced by a script in `experiments/`, not typed
in by hand. To reproduce:

```bash
# RQ1 — compression ratio + CUSUM F1 vs. sync rate (sweeps 7 rates × 4 loss levels)
poetry run python experiments/rq1_sync_tradeoff/run.py --seed 42

# RQ2 — federated gossip under partition + packet loss (9 scenarios, real FederationManager)
poetry run python experiments/rq2_federation/validate.py
# writes experiments/rq2_federation/results.json — the README/this doc must match it exactly

# RQ3 — CUSUM ARL₀ Monte Carlo recalibration (10,000 runs, h=10.5, k=0.5)
poetry run python scripts/attacks/validate_arl0_montecarlo.py
```

`experiments/rq2_federation/README.md` documents why this experiment exists at
all: the project's original RQ2 headline ("<45s recovery / 98.7% coherence")
was a hardcoded marketing claim with no experiment behind it. The replacement
numbers in this document come from driving the *actual production*
`FederationManager` (`src/iort_dt_federation/`) — timestamp-ordered gossip
merge, inverse-variance Kalman partition-heal, Merkle-root anti-entropy — over
a Markov-modeled lossy channel, not a simplified re-implementation.

**A correction made while verifying this page:** `experiments/rq1_sync_tradeoff/run.py`
still computed its own internal compression-ratio figures using a hardcoded
**42-byte** wire size, in three places — the same stale number that was already
found and fixed in `models.py`'s docstring in an earlier pass, but had not been
caught in this script. Corrected to 47 bytes (matching the verified
`AUVStateVector.to_bytes()` output) in all three locations. Worth noting for
anyone re-running this script: its `compression_ratio_at_05hz` metric is a
**bitrate ratio at a given sync rate** (`physics_rate × raw_bytes` vs.
`sync_rate × wire_bytes`, both in bits/sec) — a different quantity from the
simple **per-message size ratio** (`1200 / 47 = 25.53×`) quoted as RQ1's
headline in the README. Both are now internally consistent on the 47-byte
figure, but they answer different questions (bandwidth budget at a chosen
telemetry rate, vs. raw per-message compression) and should not be read as
the same number.

**Known, intentionally-undocumented gap:** fresh `cargo build --release` /
`cargo test` / `cargo clippy`, `poetry run pytest --cov`, and a live-browser
Playwright run were blocked in the original 2026-12-27 audit by sandbox
restrictions specific to that environment. Later sessions (see commit history
from 2026-12-27/28) re-ran these successfully outside that sandbox — this
document reports the Monte Carlo / gossip-simulation numbers either way, since
those ran directly in both environments with identical results.

---

## RQ1 — Wire-format compression

A complete AUV state vector (position, orientation, health, battery) is packed
into a 47-byte `Pose6D`/`AUVStateVector` frame instead of a raw ~1,200-byte ROS 2
topic stream — a **25.53× reduction** (`1200 / 47`), reproduced live via
`AUVStateVector.from_ros_topics().to_bytes()` (`src/iort_dt_compression/iort_dt_compression/models.py`).

![RQ1 wire-format compression chart](figures/rq1_compression.png)

This matters specifically because the channel it targets is acoustic, not
radio: real acoustic modems (e.g. EvoLogics S2CR-class hardware this project's
agent-level documentation targets) top out in the hundreds-to-low-thousands of
bits per second, nothing like Wi-Fi or LTE. Two honestly-documented caveats on
this codec (added 2026-12-28, see `models.py`): `Pose6D`'s `x/y/z_mm` fields are
`int16`, so they clamp at ±32.767 m unless position is encoded as a local
relative offset rather than an absolute abyssal depth; and `roll/pitch/yaw`
quantize to 0.1° resolution on pack — the round trip is lossy, not bit-exact.

**How this compares to published work:** a Nature Communications Engineering
AUV-swarm digital twin (Yan et al., Jan 2026) reports a conceptually similar
compression philosophy — transmitting only compressed state rather than raw
sensor streams over acoustic links — but its reported figure is a ~40×
*gradient-update* compression for federated learning, not a raw pose/state-vector
wire format, so it is not a directly comparable number. No source found in this
project's research gives a byte-count benchmark for a low-dimensional AUV pose
message directly comparable to the 47-byte figure; the closest informal
reference point (an unverified community GitHub project, not peer-reviewed)
claims a 96% bandwidth reduction (~25×) for a general ROS 2 telemetry pipeline —
numerically close, but a different payload shape, so this is noted as a loose
signal, not a validated match.

---

## RQ2 — Federated gossip under partition and packet loss

The gossip federation layer (`src/iort_dt_federation/`) was benchmarked with
`fleet_resilience --seed 42` across all 9 combinations of simulated packet loss
(30/50/70%) and partition duration (60/120/300s), with a 4-AUV fleet. Every
number below is from `experiments/rq2_federation/results.json`, not rounded or
estimated.

![RQ2 fleet coherence vs packet loss](figures/rq2_coherence_vs_loss.png)

![RQ2 partition recovery time vs packet loss](figures/rq2_recovery_time_vs_loss.png)

| Loss | Partition | Recovery time | Steady-state coherence | RMS error |
|---|---|---|---|---|
| 30% | 60s | 8.0s | 99.72% | 0.372 m |
| 30% | 120s | 8.0s | 99.72% | 0.229 m |
| 30% | 300s | 8.0s | 98.86% | 0.552 m |
| 50% | 60s | 10.0s | 96.43% | 0.788 m |
| 50% | 120s | 8.0s | 96.88% | 0.639 m |
| 50% | 300s | 8.0s | 93.47% | 1.172 m |
| 70% | 60s | 16.0s | 82.64% | 0.970 m |
| 70% | 120s | 20.0s | 85.16% | 0.878 m |
| 70% | 300s | 10.0s | 83.33% | 1.858 m |

Recovery stays well under the 60s target across every scenario (8–20s), and
coherence degrades gradually rather than catastrophically — a direct result of
the anti-entropy repair cycle layered on top of epidemic push gossip. No paper
surveyed in this project's federation research reports a directly comparable
"recovery time in seconds vs. coherence % at a given packet-loss rate" metric
for a similar gossip/CRDT robot-fleet system, so no percentile ranking against
published work can be honestly given. The closest reference point found: an
open FANET (flying ad-hoc network) reference implementation pairing delta-CRDTs
with epidemic gossip, [`drones-crdt`](https://github.com/heitortanoue/drones-crdt),
defaults to a 60-second anti-entropy interval — markedly slower than this
project's 8–20s recovery window, though the two are not measuring identical
scenarios.

---

## RQ3 — CUSUM anomaly detection

The CUSUM detector (`src/iort_dt_anomaly/iort_dt_anomaly/detectors.py`,
`h=10.5, k=0.5`, 7-dimensional state) was recalibrated via a 10,000-run
vectorized Monte Carlo (seed 42, 0 censored runs), measuring an empirical
**ARL₀ = 16,388** (95% CI [16,061, 16,714]; median 11,174) — well above both
the `>10,000` design target and the `README`'s previously-stated `12,400`,
which this document corrects. The Siegmund per-dimension theoretical bound is
36,315.5. Detection delay for a 1.5σ fault at 0.5 Hz, computed via the Lorden
bound, is **16.92 seconds** — far inside the `<120s` target.

![RQ3 CUSUM false-alarm rate and detection delay](figures/rq3_cusum.png)

**How this compares to published work:** the current (2025–2026) AUV
fault-diagnosis literature has largely moved to deep-learning classifiers
(CNN/LSTM-based, reporting accuracy/F1 scores) rather than classical
sequential-analysis detectors — no AUV-specific paper surveyed reports an
ARL₀/Lorden-delay pair comparable to this project's. That makes this project's
CUSUM approach more rigorously *characterized* in the sequential-analysis sense
than most current AUV-specific literature, even though it is not necessarily
more *powerful* — an honest distinction worth stating plainly. Known caveat,
also documented in the federation research: a fleet-wide CUSUM aggregation
degrades its favorable logarithmic delay-vs-ARL₀ scaling to linear in the
presence of even one faulty sensor in a distributed multi-sensor setting — an
argument for the per-vehicle-isolated detector design this project already uses,
rather than naive fleet-wide pooling.

---

## Where this sits relative to real-world deployment

Two live reference points matter here, both already researched in
[`FEDERATION_RESEARCH_IMPLEMENTATION_PLAN.md`](FEDERATION_RESEARCH_IMPLEMENTATION_PLAN.md):

- **Exercise LANTERNFISH 2026** (U.S. Navy, July 2026) connected real AUVs, a
  Wave Glider USV acting as a persistent surface relay, and an operational
  digital twin across constrained acoustic-to-satellite links — using the same
  design principle this project already follows: transmit compact synchronized
  state updates, not raw data streams.
- **MBARI's Wave Glider Hotspot** uses the identical USV-as-communications-relay
  pattern for real multi-AUV science missions, built specifically because radio
  waves (Wi-Fi, cellular, GPS) cannot propagate through seawater at all.

Both confirm the core architectural bet this project makes — compact state
sync over an intermittent acoustic-to-surface relay — is the same bet real
operators already make, not a research-only simplification. What neither this
project nor most research prototypes yet have, honestly: integration with an
existing command-and-control system (TAK/Maven-style, in the Navy case, or a
company Mission Control in the commercial case), a documented safety-of-life
decision protocol for a submerged/out-of-contact vehicle, and an accepted,
sub-100% uptime SLO (Saildrone reports 92% six-month fleet uptime as a stated
*achievement*, not a floor). These three gaps are tracked as Phase 4 of the
implementation plan linked above.

---

## Citing this work

If you use this software, please cite it — see [`CITATION.cff`](../CITATION.cff)
for the machine-readable record, or use the snippet below:

```bibtex
@software{Tanavade_Abyssal_Twin,
  author  = {Tanavade, Swanand},
  title   = {{Abyssal Twin: Federated Digital Twin Infrastructure for AUV Fleets}},
  year    = {2026},
  version = {0.1.2},
  doi     = {10.5281/zenodo.25700683},
  url     = {https://github.com/kakashi3lite/abyssal-twin}
}
```
