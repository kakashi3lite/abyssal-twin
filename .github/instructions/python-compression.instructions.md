---
applyTo: "src/iort_dt_compression/**,src/iort_dt_anomaly/**"
---

### Python Compression & CUSUM — `src/iort_dt_*/`

**Rules:**
- Hot paths: `@jit(nopython=True)` via Numba for detection algorithms
- Wire format: `struct.pack(">BdIhhhhhhhhhhhhBeeeBBH", ...)` — big-endian throughout
- CRC-16: CCITT-FALSE polynomial (0x1021), initial value 0xFFFF
- CUSUM calibration: `ARLBounds.compute_threshold_for_arl0()` for threshold, not manual tuning
- Empirical validation: Monte Carlo 10,000 runs for ARL₀ — publish BOTH theoretical and empirical
- Precision: document bounds after any compression change (mm for position, millidegrees for orientation)
- **Never change the 47-byte layout without updating ALL downstream deserializers** (Rust bincode, TypeScript JSON mapping, D1 column types)
