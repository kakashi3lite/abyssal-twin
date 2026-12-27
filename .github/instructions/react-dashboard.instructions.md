---
applyTo: "mission-control/src/**"
---

### React Dashboard — `cloudflare/pages/src/` + `mission-control/src/`

**Rules:**
- SSE parsing: handle BOTH `{states: {[id]: state}}` (DO format) and `{vehicles: [...]}` (API format)
- Reconnection: exponential backoff 1s → 2s → 4s → ... → 30s max
- Packet loss testing: simulate 30%, 50%, 70% loss — UI must degrade gracefully
- Animations: respect `prefers-reduced-motion`, use GPU-accelerated properties only (transform, opacity)
- Mapbox: use `react-map-gl` (NOT iframe), `FlyToInterpolator` for transitions, clustering for 50+ assets
- PNR: `<100ms` client-side calculation, configurable safety margins, 5-tier alert system
