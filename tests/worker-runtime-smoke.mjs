// Run against a Wrangler dry-run bundle with real local workerd/Durable Object
// bindings and a second Worker standing in for Nominatim. No external API calls.
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const bundle = process.argv[2];
if (!bundle) throw new Error("Usage: node tests/worker-runtime-smoke.mjs <wrangler-bundle.js>");
const mock = `export default {
  fetch(req) {
    const url = new URL(req.url);
    if (url.hostname !== "nominatim.openstreetmap.org") return new Response("wrong host", { status: 400 });
    if (url.searchParams.get("lat") !== "50.935" || url.searchParams.get("lon") !== "4.372") {
      return new Response("unexpected coordinates", { status: 500 });
    }
    return Response.json({ address: { town: "Local test", country_code: "be" } });
  }
};`;
const mf = new Miniflare(convertV4MiniflareOptions({ workers: [
  {
    name: "ridecheck", modules: true, script: readFileSync(bundle, "utf8"),
    compatibilityDate: "2026-12-17",
    durableObjects: { NOMINATIM_GATE: { className: "NominatimGate", useSQLite: true } },
    ratelimits: {
      API_LIMITER: { namespace_id: "1001", simple: { limit: 60, period: 60 } },
      SURFACE_LIMITER: { namespace_id: "1002", simple: { limit: 10, period: 60 } },
      UPSTREAM_LIMITER: { namespace_id: "1003", simple: { limit: 60, period: 60 } },
    },
    outboundService: "mock",
  },
  { name: "mock", modules: true, script: mock, compatibilityDate: "2026-12-17" },
] }));
try {
  const first = await mf.dispatchFetch("https://ridecheck.test/api/reverse?lat=50.93456&lon=4.37234");
  assert.deepEqual(await first.json(), { name: "Local test", country_code: "BE" });
  assert.equal(first.headers.get("cache-control"), "no-store");
  assert.equal(first.headers.get("x-ridecheck-cache"), null);
  const second = await mf.dispatchFetch("https://ridecheck.test/api/reverse?lat=51.2&lon=4.5");
  assert.equal(second.headers.get("cache-control"), "no-store");
  assert.deepEqual(await second.json(), { name: "51.200, 4.500", country_code: "" });
  // Inspect the actual local binding to distinguish the gate's cooldown from a
  // fallback caused by an unexpected Worker runtime exception.
  const ns = await mf.getDurableObjectNamespace("NOMINATIM_GATE", "ridecheck");
  const blocked = await ns.get(ns.idFromName("global")).fetch("https://nominatim-gate.invalid/reverse?lat=51.2&lon=4.5");
  assert.equal(blocked.status, 429);
  console.log("Worker runtime smoke test passed");
} finally {
  await mf.dispose();
}
