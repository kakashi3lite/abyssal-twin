// Type declarations for the Cloudflare Workers test environment.
// Augments Cloudflare.Env with our specific bindings from wrangler.toml.

import type { Env as WorkerEnv } from "../src/types";

declare global {
  namespace Cloudflare {
    interface Env extends WorkerEnv {}
  }
}
