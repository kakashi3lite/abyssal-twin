---
applyTo: "cloudflare/src/**"
---

### Cloudflare Workers (TypeScript) — `cloudflare/src/`

**Rules:**
- Use `executionCtx.waitUntil()` for non-blocking async work (DO forwards, audit logging)
- Cache fleet status responses: 5s TTL, 30s stale-while-revalidate (satellite bandwidth is expensive)
- DO alarm handlers: keep under 30s CPU, use `Date.now()` not `setInterval`
- WebSocket: prefer Hibernation API with `serializeAttachment` for per-connection state
- **DO NOT** use `blockConcurrencyWhile` — verify it's still supported; prefer SQL storage for state restoration
- D1 queries: use parameterized statements, batch inserts for ingest, derived-table joins for latest-state queries
