/**
 * Reference implementation of the free-tier snapshot seed (SEPARATE
 * deployable — not part of the game bundle). Deploys as a Cloudflare Worker
 * with a SQLite-backed Durable Object on the Workers Free plan
 * (100k requests/day, 5 GB storage). The game treats it as a dumb blob store
 * (`SnapshotSeed` in src/world/anchor.ts): no game logic, no authority, and
 * quota exhaustion degrades to "no seed" client-side.
 *
 * Needs @cloudflare/workers-types when actually deployed; this file is
 * intentionally outside the app's tsconfig include.
 *
 * Worker script (`wrangler.toml`: bindings = [{ name = "SEED", class_name = "Seed" }]):
 */
export interface Env {
  SEED: DurableObjectNamespace;
}

export class Seed {
  private state: DurableObjectState;

  constructor(state: DurableObjectState) {
    this.state = state;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== '/') return new Response('not found', { status: 404 });

    // Quota guard: keep total storage bounded on the free tier.
    const key = 'world';
    if (request.method === 'PUT') {
      const bytes = new Uint8Array(await request.arrayBuffer());
      if (bytes.byteLength > 4 * 1024 * 1024) return new Response('too large', { status: 413 });
      await this.state.storage.put(key, bytes);
      return new Response('ok');
    }
    if (request.method === 'GET') {
      const bytes = (await this.state.storage.get(key)) as Uint8Array | undefined;
      if (!bytes) return new Response('missing', { status: 404 });
      return new Response(bytes);
    }
    return new Response('method not allowed', { status: 405 });
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const id = env.SEED.idFromName('global');
    const stub = env.SEED.get(id);
    return stub.fetch(request);
  },
};
