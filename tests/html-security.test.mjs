import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../src/index.ts";

const read = file => readFileSync(new URL(file, import.meta.url), "utf8");
const policy = read("../public/_headers").match(/Content-Security-Policy: (.+)/)[1];
const request = (path, fetch, init) => worker.fetch(
  new Request("https://ridecheck.test" + path, init), { ASSETS: { fetch } }, {});

test("pages suppress referrers by default and OpenStreetMap tiles opt in to origin sharing", () => {
  const headers = read("../public/_headers");
  assert.match(headers, /^  Referrer-Policy: no-referrer$/m);
  assert.match(headers, /^  Cross-Origin-Opener-Policy: same-origin$/m);
  assert.match(headers, /^  Cross-Origin-Resource-Policy: same-origin$/m);
  const mapView = read("../public/js/gpx-map-view.js");
  assert.match(mapView, /tilesHtml.*<img [^>]*referrerpolicy="strict-origin-when-cross-origin"/);
});

test("HTML has one fresh nonce per response and keeps the static policy intact", async () => {
  const routes = JSON.parse(read("../wrangler.jsonc")).assets.run_worker_first;
  assert.ok(routes.includes("/") && routes.includes("/index.html") && routes.includes("/api/*"));
  assert.doesNotMatch(policy, /nonce-|cloudflareinsights|cartocdn/);
  const validators = { "if-none-match": '"old"', "if-modified-since": "Fri, 25 Dec 2026 10:00:00 GMT",
    range: "bytes=0-9", "if-range": '"old"' };
  const nonces = new Set();
  for (const path of ["/", "/", "/index.html", "/?lang=nl"]) {
    const response = await request(path, async req => {
      for (const key of Object.keys(validators)) assert.equal(req.headers.has(key), false);
      return new Response("shell", { headers: {
        "content-type": "text/html; charset=utf-8", "content-security-policy": policy,
        "cache-control": "public", etag: '"old"', "last-modified": validators["if-modified-since"],
        "x-frame-options": "DENY",
      } });
    }, { headers: validators });
    assert.equal(await response.text(), "shell");
    const csp = response.headers.get("content-security-policy");
    const nonce = csp.match(/script-src 'self' 'nonce-([A-Za-z0-9+/]{24})';/)?.[1];
    assert.ok(nonce);
    assert.equal(csp.replace(` 'nonce-${nonce}'`, ""), policy);
    assert.equal(nonces.has(nonce), false);
    nonces.add(nonce);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(response.headers.get("x-frame-options"), "DENY");
    assert.equal(response.headers.has("etag") || response.headers.has("last-modified"), false);
  }
});

test("redirects, errors and static JavaScript pass through unchanged", async () => {
  for (const [path, asset] of [
    ["/index.html", Response.redirect("https://ridecheck.test/")],
    ["/", new Response("error", { status: 404 })],
    ["/theme.js", new Response("JS", { headers: { etag: '"static"' } })],
    ["/js/score-penalties.js", new Response("JS", { headers: { etag: '"penalties"' } })],
    ["/js/score-caps.js", new Response("JS", { headers: { etag: '"caps"' } })],
    ["/js/conversions.js", new Response("JS", { headers: { etag: '"conversions"' } })],
    ["/js/ride-window.js", new Response("JS", { headers: { etag: '"window"' } })],
    ["/js/ride-rain.js", new Response("JS", { headers: { etag: '"rain"' } })],
    ["/js/weather-extremes.js", new Response("JS", { headers: { etag: '"extremes"' } })],
    ["/js/asphalt.js", new Response("JS", { headers: { etag: '"asphalt"' } })],
    ["/js/gpx-geometry.js", new Response("JS", { headers: { etag: '"gpx-geometry"' } })],
    ["/js/solar.js", new Response("JS", { headers: { etag: '"solar"' } })],
    ["/js/gpx-wind.js", new Response("JS", { headers: { etag: '"gpx-wind"' } })],
    ["/js/gpx-route.js", new Response("JS", { headers: { etag: '"gpx-route"' } })],
    ["/js/gpx-surface.js", new Response("JS", { headers: { etag: '"gpx-surface"' } })],
    ["/js/gpx-mud.js", new Response("JS", { headers: { etag: '"gpx-mud"' } })],
    ["/js/gpx-departures.js", new Response("JS", { headers: { etag: '"gpx-departures"' } })],
    ["/js/gpx-elevation.js", new Response("JS", { headers: { etag: '"gpx-elevation"' } })],
    ["/js/gpx-surface-view.js", new Response("JS", { headers: { etag: '"gpx-surface-view"' } })],
    ["/js/gpx-pois-view.js", new Response("JS", { headers: { etag: '"gpx-pois-view"' } })],
    ["/js/gpx-map-view.js", new Response("JS", { headers: { etag: '"gpx-map-view"' } })],
    ["/js/info-modals-view.js", new Response("JS", { headers: { etag: '"info-modals-view"' } })],
    ["/js/prefs-modal-view.js", new Response("JS", { headers: { etag: '"prefs-modal-view"' } })],
    ["/js/planner-view.js", new Response("JS", { headers: { etag: '"planner-view"' } })],
    ["/js/gpx-modal-view.js", new Response("JS", { headers: { etag: '"gpx-modal-view"' } })],
    ["/js/dashboard-view.js", new Response("JS", { headers: { etag: '"dashboard-view"' } })],
  ]) {
    assert.equal(await request(path, async () => asset), asset);
  }
});

test("offline shell requires both the exact URL and request header and never carries an online nonce", async () => {
  const asset = async () => new Response("static shell", {
    headers: { "content-type": "text/html", "content-security-policy": policy, etag: '"original"' },
  });
  const init = { headers: { "X-RideCheck-Shell": "offline" } };
  const offline = await request("/?offline=1", asset, init);
  assert.equal(offline.headers.get("content-security-policy"), policy);
  assert.match(offline.headers.get("content-type"), /^text\/plain/);
  assert.equal(offline.headers.get("cache-control"), "no-cache");
  assert.equal(offline.headers.get("x-ridecheck-shell"), "offline");
  assert.equal(offline.headers.has("etag"), false);
  for (const [url, options] of [["/?offline=1", {}], ["/", init], ["/?offline=1&extra=test", init]]) {
    const live = await request(url, asset, options);
    assert.match(live.headers.get("content-security-policy"), /nonce-/);
    assert.equal(live.headers.get("cache-control"), "private, no-store");
    assert.equal(live.headers.has("x-ridecheck-shell"), false);
  }
});

test("the shell cannot be served with a missing or unexpected script policy", async () => {
  for (const csp of ["", "script-src 'unsafe-inline';"]) {
    const response = await request("/", async () => new Response("shell", {
      headers: { "content-type": "text/html", "content-security-policy": csp },
    }));
    assert.equal(response.status, 500);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
});
