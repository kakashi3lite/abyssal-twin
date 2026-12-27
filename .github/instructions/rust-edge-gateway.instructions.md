---
applyTo: "edge-gateway/src/**,src/iort_dt_federation/**,src/iort_twin_wasm/**"
---

### Rust Edge Gateway — `edge-gateway/src/`

**Rules:**
- Compile for aarch64 Jetson Orin: `lto = true`, `codegen-units = 1`, `strip = true`
- TLS: `rustls-tls` only (no `native-tls` — breaks cross-compilation)
- SQLite: `rusqlite` with `bundled` feature, WAL mode enabled, `Arc<Mutex<Connection>>`
- Errors: `anyhow::Result<T>` throughout — do NOT introduce custom error enums
- Logs: `tracing` with JSON output, structured fields (`vessel_id`, `auv_id`, `ratio`, `tier`)
- Retry: exponential backoff 1s → 300s cap, 5 attempts max
- Bandwidth: EMA smoothing α=0.3, report transfer bytes + duration for accurate bps
