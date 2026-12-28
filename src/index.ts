/**
 * @fileoverview RideCheck PWA — Cloudflare Worker API Proxy & Static Asset Server.
 *
 * Architecture (Hybrid Cloudflare Workers + Static Assets):
 * - The Worker adds a CSP nonce to the HTML shell. Other static assets are served directly.
 * - Most weather data (Open-Meteo forecast, multi-model consensus, air quality, geocoding)
 *   is fetched directly from the browser in `public/engine.js`.
 * - This Worker exposes a minimal set of same-origin `/api/*` endpoints for upstreams
 *   that lack CORS headers, require a custom User-Agent, or benefit from shared Edge caching:
 *   - `GET /api/health`     — Health & deployment mode check.
 *   - `GET /api/buienradar` — Benelux 2-hour 5-min radar raintext proxy (5 min Edge cache).
 *   - `GET /api/kmi-obs`    — Belgium KMI/RMI AWS hourly ground observations proxy (10 min Edge cache).
 *   - `GET /api/metar`      — Benelux/border airport METAR present-weather proxy (10 min Edge cache).
 *   - `GET /api/reverse`    — OpenStreetMap Nominatim reverse geocoder (24 h Edge cache).
 *   - `POST /api/surface`   — OpenStreetMap Valhalla `trace_attributes` paved/offroad breakdown (24 h Edge cache).
 *   - `GET /api/pois`       — OpenStreetMap Overpass midpoint coffee/bakery & drinking-water lookup (7 d Edge cache).
 *
 * Caching & Security:
 * - Responses are cached per Cloudflare PoP via `caches.default` using rounded/canonical keys,
 *   while browser responses receive `Cache-Control: no-store` without exposing cache-hit headers.
 * - Only surface analysis uses POST. Cross-origin `Origin` headers are rejected with HTTP 403.
 *
 * [NL] Overzicht van de Cloudflare Worker:
 * - De Worker voegt een CSP-nonce toe aan HTML. De overige bestanden worden direct geserveerd.
 * - Weerdata (Open-Meteo) haalt de browser zelf op in `engine.js`.
 * - De `/api/*`-proxy bedient diensten zonder CORS of met gedeelde Edge-cache:
 *   `/api/buienradar` (5 min), `/api/kmi-obs` (10 min), `/api/reverse` (24u), `/api/surface` (24u),
 *   en `/api/pois` (7 dagen), beschermd met `Origin`/`Sec-Fetch-Site` check en rate limiting.
 */

type AssetsFetcher = { fetch(request: Request): Promise<Response> };
type WorkerCtx = { waitUntil(promise: Promise<unknown>): void };
type RateLimiter = { limit(options: { key: string }): Promise<{ success: boolean }> };

declare const caches: {
  default: Cache;
};

/** Cloudflare Worker environment bindings configured in `wrangler.jsonc`. */
export interface Env {
  /** Static Assets binding serving `public/` (HTML, JS, icons, i18n JSON). */
  ASSETS: AssetsFetcher;
  /** Set to `"0"` to disable the Buienradar radar proxy; enabled by default. */
  ENABLE_BUIENRADAR?: string;
  /** Disable Nominatim in public PR previews so they cannot bypass the production-wide rate limit. */
  ENABLE_NOMINATIM?: string;
  /** Per-IP rate limiter for general `/api/*` endpoints (60 req / 60 s). */
  API_LIMITER?: RateLimiter;
  /** Stricter per-IP rate limiter for `/api/surface` (10 req / 60 s). */
  SURFACE_LIMITER?: RateLimiter;
  /** Per-IP, per-provider budget charged for each actual expensive upstream request. */
  UPSTREAM_LIMITER?: RateLimiter;
  /** A single globally shared Nominatim broker, independent of PoP and IP. */
  NOMINATIM_GATE?: { getByName(name: string): { fetch(request: Request): Promise<Response> } };
}

/** Identifying User-Agent sent to Nominatim, Valhalla, and Buienradar upstreams. */
const USER_AGENT = "RideCheck-PWA/1.0 (https://github.com/foobar66/RideCheck-PWA)";

// ============================================================================
// HTTP Response & Cloudflare Edge Cache Helpers
// ============================================================================

/** Cloudflare reads the nonce from the origin CSP before injecting JavaScript Detections. */
async function serveShell(request: Request, assets: AssetsFetcher): Promise<Response> {
  // A 304 or partial response could pair a new policy with an older injected script.
  const headers = new Headers(request.headers);
  for (const key of ["if-none-match", "if-modified-since", "range", "if-range"]) headers.delete(key);
  const asset = await assets.fetch(new Request(request, { headers }));
  if (asset.status !== 200 || !/^text\/html\b/i.test(asset.headers.get("content-type") ?? "")) {
    return asset;
  }

  const policy = asset.headers.get("content-security-policy");
  if (!policy?.includes("script-src 'self';")) {
    return new Response("Invalid HTML security policy", { status: 500, headers: { "cache-control": "no-store" } });
  }
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))));
  const response = new Response(asset.body, asset);
  response.headers.delete("etag");
  response.headers.delete("last-modified");
  // Give the service worker only the public, nonce-free HTML source. Serving it
  // as plain text keeps Cloudflare's per-request bot script out of the offline copy.
  const url = new URL(request.url);
  if (url.pathname === "/" && url.search === "?offline=1" &&
      request.headers.get("x-ridecheck-shell") === "offline") {
    response.headers.set("content-type", "text/plain; charset=utf-8");
    response.headers.set("x-ridecheck-shell", "offline");
    response.headers.set("cache-control", "no-cache");
    response.headers.append("vary", "X-RideCheck-Shell");
    return response;
  }
  response.headers.set("content-security-policy", policy.replace("script-src 'self';", `script-src 'self' 'nonce-${nonce}';`));
  response.headers.set("cache-control", "private, no-store");
  return response;
}

/**
 * Build a JSON `Response` with standard security and caching headers.
 *
 * @param data - Serializable response payload.
 * @param status - HTTP status code (default `200`).
 * @param cacheControl - `Cache-Control` header value (default `"no-store"`).
 */
function jsonResponse(
  data: unknown,
  status = 200,
  cacheControl = "no-store"
): Response {
  const headers: Record<string, string> = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": cacheControl,
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
  };
  return new Response(JSON.stringify(data), { status, headers });
}

/**
 * Clone a `Response` for the browser with `Cache-Control: no-store` and without
 * exposing internal cache-hit status headers.
 */
function withPrivateNoStore(resp: Response): Response {
  const headers = new Headers(resp.headers);
  headers.set("cache-control", "no-store");
  headers.delete("x-ridecheck-cache");
  return new Response(resp.body, {
    status: resp.status,
    statusText: resp.statusText,
    headers,
  });
}

/**
 * Safely access Cloudflare's default Edge Cache (`caches.default`), returning
 * `null` in runtimes where the Cache API is unavailable.
 */
function getEdgeCache(): Cache | null {
  try {
    return caches?.default ?? null;
  } catch {
    return null;
  }
}

/**
 * Execute an API handler with Cloudflare Edge caching (`caches.default`).
 *
 * On a cache hit, returns the cached body with `Cache-Control: no-store` and
 * without exposing cache-hit headers to the browser.
 * On a cache miss, invokes `compute()`, asynchronously stores successful
 * (`HTTP 200`) cacheable responses via `ctx.waitUntil`, and returns a
 * `Cache-Control: no-store` response to the browser.
 *
 * @param cacheKeyUrl - Canonical GET URL used as the cache key.
 * @param ctx - Worker execution context for background cache writes.
 * @param compute - Upstream computation returning `{ response, cacheable }`.
 */
async function cachedJsonHandler(
  cacheKeyUrl: string,
  ctx: WorkerCtx,
  compute: () => Promise<{ response: Response; cacheable: boolean }>
): Promise<Response> {
  const cache = getEdgeCache();
  const cacheReq = new Request(cacheKeyUrl, { method: "GET" });

  if (cache) {
    const hit = await cache.match(cacheReq);
    if (hit) return withPrivateNoStore(hit);
  }

  const { response, cacheable } = await compute();
  if (cache && cacheable && response.status === 200) {
    ctx.waitUntil(cache.put(cacheReq, response.clone()));
  }
  return withPrivateNoStore(response);
}

// ============================================================================
// Coordinate, Geo & Upstream Fetch Utilities
// ============================================================================

/**
 * Parse and validate a numeric coordinate query parameter within `[min, max]`.
 *
 * @param raw - Raw query string value.
 * @param min - Minimum inclusive bound (e.g. `-90` for latitude).
 * @param max - Maximum inclusive bound (e.g. `90` for latitude).
 * @returns Finite number if valid, otherwise `null`.
 */
function parseCoord(raw: string | null, min: number, max: number): number | null {
  if (!raw || !raw.trim() || raw.length > 32) return null;
  const n = Number(raw.trim());
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

/**
 * Round a floating-point value to a fixed number of decimal places.
 *
 * @param val - Input number.
 * @param decimals - Number of fractional digits.
 */
function roundDec(val: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(val * f) / f;
}

/**
 * Check whether `(lat, lon)` falls inside the Benelux Buienradar coverage box
 * (`49.4..53.6 N`, `2.5..7.3 E`).
 */
function inBeneluxRadarZone(lat: number, lon: number): boolean {
  return lat >= 49.4 && lat <= 53.6 && lon >= 2.5 && lon <= 7.3;
}

const KMI_AWS_STATIONS: ReadonlyArray<{ code: number; name: string; lat: number; lon: number }> = [
  { code: 6414, name: "Beitem", lat: 50.904, lon: 3.122 },
  { code: 6418, name: "Zeebrugge", lat: 51.348, lon: 3.202 },
  { code: 6434, name: "Melle", lat: 50.98, lon: 3.816 },
  { code: 6438, name: "Stabroek", lat: 51.325, lon: 4.364 },
  { code: 6439, name: "Sint-Katelijne-Waver", lat: 51.075, lon: 4.525 },
  { code: 6447, name: "Ukkel", lat: 50.797, lon: 4.358 },
  { code: 6455, name: "Dourbes", lat: 50.096, lon: 4.595 },
  { code: 6459, name: "Ernage", lat: 50.582, lon: 4.689 },
  { code: 6464, name: "Retie", lat: 51.221, lon: 5.027 },
  { code: 6472, name: "Humain", lat: 50.194, lon: 5.255 },
  { code: 6477, name: "Diepenbeek", lat: 50.916, lon: 5.45 },
  { code: 6484, name: "Buzenol", lat: 49.62, lon: 5.587 },
  { code: 6494, name: "Mont Rigi", lat: 50.511, lon: 6.073 },
  { code: 10101002, name: "De Haan", lat: 51.28, lon: 3.074 },
];

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371.0;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(Math.min(1, a)));
}

function findNearestKmiStation(lat: number, lon: number, maxKm = 35): { code: number; name: string; distance_km: number } | null {
  if (lat < 49.45 || lat > 51.55 || lon < 2.5 || lon > 6.45) return null;
  let best: { code: number; name: string; distance_km: number } | null = null;
  for (const st of KMI_AWS_STATIONS) {
    const d = haversineKm(lat, lon, st.lat, st.lon);
    if (d <= maxKm && (!best || d < best.distance_km)) {
      best = { code: st.code, name: st.name, distance_km: roundDec(d, 1) };
    }
  }
  return best;
}

const METAR_STATIONS: ReadonlyArray<{ icao: string; name: string; lat: number; lon: number }> = [
  { icao: "EBBR", name: "Brussel-Nationaal", lat: 50.9014, lon: 4.4844 },
  { icao: "EBAW", name: "Antwerpen", lat: 51.1894, lon: 4.4603 },
  { icao: "EBCI", name: "Charleroi", lat: 50.4592, lon: 4.4538 },
  { icao: "EBLG", name: "Luik", lat: 50.6374, lon: 5.4432 },
  { icao: "EBOS", name: "Oostende", lat: 51.1989, lon: 2.8622 },
  { icao: "EBKT", name: "Kortrijk", lat: 50.8172, lon: 3.2047 },
  { icao: "EBBE", name: "Beauvechain", lat: 50.7586, lon: 4.7683 },
  { icao: "EBBL", name: "Kleine-Brogel", lat: 51.1683, lon: 5.47 },
  { icao: "EBFS", name: "Florennes", lat: 50.2433, lon: 4.6458 },
  { icao: "EBCV", name: "Chièvres", lat: 50.5758, lon: 3.831 },
  { icao: "EHAM", name: "Schiphol", lat: 52.3086, lon: 4.7639 },
  { icao: "EHRD", name: "Rotterdam", lat: 51.9569, lon: 4.4372 },
  { icao: "EHEH", name: "Eindhoven", lat: 51.4501, lon: 5.3745 },
  { icao: "EHBK", name: "Maastricht", lat: 50.9117, lon: 5.7701 },
  { icao: "EHWO", name: "Woensdrecht", lat: 51.4491, lon: 4.342 },
  { icao: "EHGR", name: "Gilze-Rijen", lat: 51.5674, lon: 4.9318 },
  { icao: "EHGG", name: "Groningen", lat: 53.1197, lon: 6.5794 },
  { icao: "EHLW", name: "Leeuwarden", lat: 53.2286, lon: 5.7606 },
  { icao: "ELLX", name: "Luxemburg", lat: 49.6233, lon: 6.2044 },
  { icao: "LFQQ", name: "Lille", lat: 50.5619, lon: 3.0894 },
  { icao: "EDDK", name: "Keulen/Bonn", lat: 50.8659, lon: 7.1427 },
  { icao: "EDDL", name: "Düsseldorf", lat: 51.2895, lon: 6.7668 },
];

function findNearestMetarStation(lat: number, lon: number, maxKm = 45): { icao: string; name: string; distance_km: number } | null {
  if (lat < 49.2 || lat > 53.8 || lon < 2.3 || lon > 7.5) return null;
  let best: { icao: string; name: string; distance_km: number } | null = null;
  for (const st of METAR_STATIONS) {
    const d = haversineKm(lat, lon, st.lat, st.lon);
    if (d <= maxKm && (!best || d < best.distance_km)) {
      best = { icao: st.icao, name: st.name, distance_km: roundDec(d, 1) };
    }
  }
  return best;
}

/**
 * Map a METAR `wxString` (e.g. `"-DZ"`, `"DZ"`, `"-RA BR"`, `"FZDZ"`) to the
 * highest-severity WMO weather code, ignoring vicinity (`VC*`) groups.
 */
function parseMetarWxToWmo(wxString: unknown): number | null {
  if (typeof wxString !== "string" || !wxString.trim()) return null;
  const tokens = wxString.trim().toUpperCase().split(/\s+/);
  let best: number | null = null;
  const rank = (code: number) => {
    if (code >= 95) return 7;
    if (code === 66 || code === 67 || code === 56 || code === 57) return 6;
    if (code >= 61 && code <= 65) return 5;
    if (code >= 71 && code <= 75) return 4;
    if (code >= 51 && code <= 55) return 3;
    if (code === 45 || code === 48) return 1;
    return 0;
  };
  const pick = (code: number) => {
    if (best === null || rank(code) > rank(best) || (rank(code) === rank(best) && code > best)) {
      best = code;
    }
  };
  for (const tok of tokens) {
    if (!tok || tok.startsWith("VC")) continue;
    const heavy = tok.startsWith("+");
    const light = tok.startsWith("-");
    if (tok.includes("GR")) {
      pick(heavy ? 99 : 96);
    } else if (tok.includes("TS")) {
      pick(95);
    } else if (tok.includes("FZ") && tok.includes("RA")) {
      pick(heavy ? 67 : 66);
    } else if (tok.includes("FZ") && tok.includes("DZ")) {
      pick(heavy ? 57 : 56);
    } else if (tok.includes("RA")) {
      pick(heavy ? 65 : light ? 61 : 63);
    } else if (tok.includes("SN") || tok.includes("SG") || tok.includes("PL") || tok.includes("GS")) {
      pick(heavy ? 75 : light ? 71 : 73);
    } else if (tok.includes("DZ")) {
      pick(heavy ? 55 : light ? 51 : 53);
    } else if (tok.includes("UP")) {
      pick(61);
    } else if (tok === "FZFG") {
      pick(48);
    } else if (tok === "FG") {
      pick(45);
    }
  }
  return best;
}

/**
 * Return true only when a non-vicinity (`VC*`) token in `wxString` indicates actual
 * falling precipitation (e.g. `DZ`, `RA`, `SN`, `GR`, `PL`, `GS`, `SG`, `UP`).
 * Standalone `TS` (dry thunderstorm), `FG`, or `BR` return `false`.
 */
function parseMetarHasPrecip(wxString: unknown): boolean {
  if (typeof wxString !== "string" || !wxString.trim()) return false;
  const tokens = wxString.trim().toUpperCase().split(/\s+/);
  for (const tok of tokens) {
    if (!tok || tok.startsWith("VC")) continue;
    if (/(DZ|RA|SN|SG|PL|GS|GR|UP)/.test(tok)) return true;
  }
  return false;
}

function utcIsoToBrusselsHour(isoUtc: string): string | null {
  const dt = new Date(isoUtc);
  if (Number.isNaN(dt.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Brussels",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hour12: false,
  }).formatToParts(dt);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "00";
  const hh = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hh}:00`;
}

/**
 * Perform an upstream `fetch` with an `AbortController` timeout and the
 * RideCheck `User-Agent` header.
 *
 * @param url - Upstream endpoint URL.
 * @param timeoutMs - Request timeout in milliseconds.
 */
/** Limit streamed bytes even when Content-Length is absent or inaccurate. */
async function readBoundedText(resp: Request | Response, maxBytes: number, timeoutMs?: number): Promise<string> {
  const size = Number(resp.headers.get("content-length"));
  if (size > maxBytes) {
    void resp.body?.cancel().catch(() => {});
    throw new RangeError("Body too large");
  }
  if (!resp.body) return "";
  const reader = resp.body.getReader();
  let timedOut = false;
  const timer = timeoutMs && setTimeout(() => {
    timedOut = true;
    void reader.cancel().catch(() => {});
  }, timeoutMs);
  const decoder = new TextDecoder();
  let total = 0;
  let result = "";
  let complete = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (timedOut) throw new DOMException("Read timed out", "TimeoutError");
      if (done) {
        complete = true;
        return result + decoder.decode();
      }
      total += value.byteLength;
      if (total > maxBytes) throw new RangeError("Body too large");
      result += decoder.decode(value, { stream: true });
    }
  } finally {
    if (timer) clearTimeout(timer);
    if (!complete) void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

async function fetchTextWithTimeout(url: string, timeoutMs: number, maxBytes = 64 * 1024, init: RequestInit = {}): Promise<{ ok: boolean; status: number; text: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      ...init,
      headers: { "user-agent": USER_AGENT, ...init.headers },
      redirect: "manual", // Reject 3xx without following; supported on current Worker compatibility date.
      signal: controller.signal,
    });
    if (!resp.ok) {
      await resp.body?.cancel();
      return { ok: false, status: resp.status, text: "" };
    }
    const text = await readBoundedText(resp, maxBytes);
    return { ok: true, status: resp.status, text };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJsonWithTimeout<T = unknown>(url: string, timeoutMs: number, maxBytes = 512 * 1024, init: RequestInit = {}): Promise<{ ok: boolean; status: number; data: T | null }> {
  const resp = await fetchTextWithTimeout(url, timeoutMs, maxBytes, init);
  return { ok: resp.ok, status: resp.status, data: resp.ok ? JSON.parse(resp.text) as T : null };
}

async function takeUpstreamBudget(env: Env, ip: string, provider: string): Promise<boolean> {
  return !!env.UPSTREAM_LIMITER && (await env.UPSTREAM_LIMITER.limit({ key: `upstream:${provider}:${ip}` })).success;
}

// ============================================================================
// API Route Handlers
// ============================================================================

/**
 * `GET /api/buienradar?lat=<lat>&lon=<lon>`
 *
 * Proxies Buienradar's 5-minute precipitation raintext feed for locations inside
 * the Benelux radar zone. Coordinates are rounded to 2 decimals (~1 km grid) for
 * high Edge cache hit rates (TTL: 5 minutes). Out-of-zone requests return
 * `{ in_zone: false, lines: [] }` without hitting the upstream.
 */
async function handleBuienradar(url: URL, env: Env, ctx: WorkerCtx): Promise<Response> {
  if (env.ENABLE_BUIENRADAR === "0") {
    return jsonResponse({ enabled: false, lines: [] });
  }
  const lat = parseCoord(url.searchParams.get("lat"), -90, 90);
  const lon = parseCoord(url.searchParams.get("lon"), -180, 180);
  if (lat === null || lon === null) {
    return jsonResponse({ error: "Ongeldige lat/lon parameters" }, 400);
  }
  if (!inBeneluxRadarZone(lat, lon)) {
    return jsonResponse({ in_zone: false, lines: [] });
  }

  const latKey = lat.toFixed(2);
  const lonKey = lon.toFixed(2);
  const cacheKeyUrl = `${url.origin}/api/buienradar?lat=${latKey}&lon=${lonKey}`;

  return cachedJsonHandler(cacheKeyUrl, ctx, async () => {
    const upstream = `https://gadgets.buienradar.nl/data/raintext/?lat=${latKey}&lon=${lonKey}`;
    try {
      const resp = await fetchTextWithTimeout(upstream, 6000);
      if (!resp.ok) {
        return {
          response: jsonResponse({ in_zone: true, lines: [], error: `Upstream HTTP ${resp.status}` }, 200, "no-store"),
          cacheable: false,
        };
      }
      const text = resp.text;
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => /^\d{1,3}\|\d{2}:\d{2}$/.test(l))
        .slice(0, 64);
      return {
        response: jsonResponse({ in_zone: true, lines }, 200, "public, max-age=300"),
        cacheable: lines.length > 0,
      };
    } catch (err) {
      console.warn(JSON.stringify({ event: "buienradar_error" }));
      return {
        response: jsonResponse({ in_zone: true, lines: [], error: "Buienradar tijdelijk onbereikbaar" }, 200, "no-store"),
        cacheable: false,
      };
    }
  });
}

/**
 * `GET /api/reverse?lat=<lat>&lon=<lon>`
 *
 * Reverse-geocodes GPS coordinates via OpenStreetMap Nominatim (`zoom=12`) to resolve
 * a human-readable locality name and ISO country code. Coordinates are rounded to
 * 3 decimals (~110 m) for the 24-hour Edge cache. Falls back gracefully to formatted
 * coordinates when Nominatim is unreachable.
 */
type ReverseResult = { name: string; country_code: string };
type GateStorage = {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
};

/**
 * One Durable Object for the entire application, including requests from different
 * IPs and regions. No request coordinates are persisted. A stored crash lease
 * prevents a restart from immediately issuing another upstream request.
 */
export class NominatimGate {
  private active = false;
  private recent = new Map<string, { value: ReverseResult; expires: number }>();
  private state: { storage: GateStorage };
  constructor(state: { storage: GateStorage }) { this.state = state; }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const lat = parseCoord(url.searchParams.get("lat"), -90, 90);
    const lon = parseCoord(url.searchParams.get("lon"), -180, 180);
    if (request.method !== "GET" || url.pathname !== "/reverse" || lat === null || lon === null) {
      return jsonResponse({ error: "Invalid request" }, 400);
    }
    const latKey = lat.toFixed(3);
    const lonKey = lon.toFixed(3);
    const key = `${latKey},${lonKey}`;
    const cached = this.recent.get(key);
    if (cached && cached.expires > Date.now()) return jsonResponse(cached.value);
    if (this.active) return jsonResponse({ error: "Busy" }, 429);
    this.active = true;
    try {
      const next = await this.state.storage.get<number>("nextAllowed");
      if (next !== undefined && next > Date.now()) return jsonResponse({ error: "Busy" }, 429);
      await this.state.storage.put("nextAllowed", Date.now() + 10000);
      try {
        const upstream = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latKey}&lon=${lonKey}&zoom=12&addressdetails=1`;
        const resp = await fetchJsonWithTimeout<{
          name?: unknown;
          address?: Record<string, unknown>;
        }>(upstream, 8000, 128 * 1024);
        if (!resp.ok || !resp.data) return jsonResponse({ error: "Unavailable" }, 502);
        const addr = resp.data.address || {};
        const name = [addr.municipality, addr.town, addr.city, addr.village, addr.suburb, addr.county, resp.data.name]
          .find(v => typeof v === "string" && v.trim()) as string | undefined;
        if (!name) return jsonResponse({ error: "Unavailable" }, 502);
        const cc = typeof addr.country_code === "string" && /^[a-z]{2}$/i.test(addr.country_code) ? addr.country_code.toUpperCase() : "";
        const value = { name: name.slice(0, 160), country_code: cc };
        // Bounded short-lived memory cache also avoids redundant calls across PoPs.
        this.recent.delete(key);
        if (this.recent.size >= 128) this.recent.delete(this.recent.keys().next().value!);
        this.recent.set(key, { value, expires: Date.now() + 10 * 60 * 1000 });
        return jsonResponse(value);
      } finally {
        // At least one full second after completion, even when the upstream failed.
        await this.state.storage.put("nextAllowed", Date.now() + 1000);
      }
    } catch {
      return jsonResponse({ error: "Unavailable" }, 502);
    } finally {
      this.active = false;
    }
  }
}

async function handleReverse(url: URL, env: Env, ctx: WorkerCtx): Promise<Response> {
  const lat = parseCoord(url.searchParams.get("lat"), -90, 90);
  const lon = parseCoord(url.searchParams.get("lon"), -180, 180);
  if (lat === null || lon === null) return jsonResponse({ error: "Ongeldige lat/lon parameters" }, 400);
  const latKey = lat.toFixed(3);
  const lonKey = lon.toFixed(3);
  const cacheKeyUrl = `${url.origin}/api/reverse?v=2&lat=${latKey}&lon=${lonKey}`;
  const fallback = { name: `${latKey}, ${lonKey}`, country_code: "" };
  if (env.ENABLE_NOMINATIM === "0") return jsonResponse(fallback, 200, "no-store");
  return cachedJsonHandler(cacheKeyUrl, ctx, async () => {
    try {
      // Fail closed: never bypass the global rate limiter on deployment/config errors.
      const resp = await env.NOMINATIM_GATE?.getByName("global").fetch(
        new Request(`https://nominatim-gate.invalid/reverse?lat=${latKey}&lon=${lonKey}`)
      );
      if (resp?.ok) {
        const value = JSON.parse(await readBoundedText(resp, 4096)) as ReverseResult;
        return { response: jsonResponse(value, 200, "public, max-age=86400"), cacheable: true };
      }
    } catch {
      console.warn(JSON.stringify({ event: "reverse_error" }));
    }
    return { response: jsonResponse(fallback, 200, "no-store"), cacheable: false };
  });
}

type CoordPair = { lat: number; lon: number };

/**
 * Parse and validate the `pts` field for `/api/surface`.
 *
 * Expected format: `lat,lon;lat,lon|lat,lon;lat,lon`
 * - Segments are delimited by `|` (1 to 12 segments).
 * - Points within a segment are delimited by `;` (at least 2 points per segment).
 * - Total points across all segments must be between 2 and 80.
 *
 * @param ptsStr - Raw `pts` field.
 * @returns Array of coordinate segments rounded to 4 decimals, or `null` if invalid.
 */
function parseSurfaceSegments(ptsStr: string | null): CoordPair[][] | null {
  if (!ptsStr || ptsStr.length > 3600) return null;
  const rawSegs = ptsStr.split("|");
  if (rawSegs.length < 1 || rawSegs.length > 12) return null;

  const segs: CoordPair[][] = [];
  let totalPts = 0;

  for (const segStr of rawSegs) {
    if (!segStr) return null;
    const parts = segStr.split(";");
    if (parts.length < 2) return null;
    const pts: CoordPair[] = [];
    for (const pStr of parts) {
      if (!pStr) return null;
      const xy = pStr.split(",");
      if (xy.length !== 2) return null;
      const lat = parseCoord(xy[0], -90, 90);
      const lon = parseCoord(xy[1], -180, 180);
      if (lat === null || lon === null) return null;
      pts.push({ lat: roundDec(lat, 4), lon: roundDec(lon, 4) });
    }
    totalPts += pts.length;
    segs.push(pts);
  }

  if (totalPts < 2 || totalPts > 80) return null;
  return segs;
}

/**
 * Map a Valhalla `edge.surface` string into one of RideCheck's three surface buckets.
 *
 * - `onroad`: `paved_smooth`, `paved`, `paved_rough`
 * - `offroad`: `compacted`, `dirt`, `gravel`, `path`, `impassable`
 * - `unknown`: any other or missing surface value
 */
function classifyValhallaSurface(surf: unknown): "onroad" | "offroad" | "unknown" {
  const s = String(surf ?? "").trim().toLowerCase();
  if (s === "paved_smooth" || s === "paved" || s === "paved_rough") return "onroad";
  if (s === "compacted" || s === "dirt" || s === "gravel" || s === "path" || s === "impassable") return "offroad";
  return "unknown";
}

/**
 * Parse and validate the `poly` field for `/api/surface`.
 *
 * Expected format: `polyline6_seg1,polyline6_seg2,...`
 * - Segments are delimited by `,` (ASCII 44, which never appears in polyline6 ASCII `63..126`).
 * - 1 to 12 segments, total length `<= 4000` characters.
 */
function decodeSurfacePolyline(poly: string): CoordPair[] | null {
  let pos = 0, lat = 0, lon = 0;
  const pts: CoordPair[] = [];
  function readDelta(): number | null {
    let value = 0;
    for (let group = 0; group < 6 && pos < poly.length; group++) {
      const char = poly.charCodeAt(pos++) - 63;
      if (char < 0 || char > 63) return null;
      value += (char & 31) * 32 ** group;
      if (char < 32) {
        if (group > 0 && char === 0) return null; // Non-canonical encoding.
        return value % 2 ? -(value + 1) / 2 : value / 2;
      }
    }
    return null;
  }
  while (pos < poly.length) {
    const dLat = readDelta(), dLon = readDelta();
    if (dLat === null || dLon === null) return null;
    lat += dLat;
    lon += dLon;
    if (Math.abs(lat) > 90e6 || Math.abs(lon) > 180e6) return null;
    pts.push({ lat: lat / 1e6, lon: lon / 1e6 });
    if (pts.length > 250) return null;
  }
  return pts.length >= 2 ? pts : null;
}

function validSurfaceGeometry(segs: CoordPair[][], maxPoints: number): boolean {
  let totalPts = 0, totalKm = 0;
  for (const pts of segs) {
    totalPts += pts.length;
    if (totalPts > maxPoints) return false;
    for (let i = 1; i < pts.length; i++) {
      const km = haversineKm(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon);
      totalKm += km;
      if (km > 300 || totalKm > 2000) return false;
    }
  }
  return true;
}

function parseSurfacePolylines(polyStr: string | null): string[] | null {
  if (!polyStr || polyStr.length > 4000) return null;
  const segs = polyStr.split(",");
  if (segs.length > 12) return null;
  const decoded = segs.map(decodeSurfacePolyline);
  if (decoded.some(s => s === null) || !validSurfaceGeometry(decoded as CoordPair[][], 250)) return null;
  return segs;
}

async function routeHash(value: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
}

/**
 * `POST /api/surface` accepts a single JSON field, poly or legacy pts.
 *
 * Map-matches sampled GPX track segments against OpenStreetMap Valhalla's
 * `trace_attributes` API (`costing: "bicycle"`, `bicycle_type: "Cross"`) and
 * aggregates edge lengths into `onroad_pct`, `offroad_pct`, and `unknown_pct`
 * (plus distances in km). Cached at the Edge for 24 hours.
 */
async function handleSurface(request: Request, url: URL, env: Env, ip: string, ctx: WorkerCtx): Promise<Response> {
  if (url.search) return jsonResponse({ error: "No query parameters allowed" }, 400);
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get("content-type") ?? "") ||
      request.headers.has("content-encoding")) {
    return jsonResponse({ error: "Expected uncompressed JSON" }, 415);
  }
  let input;
  try {
    input = JSON.parse(await readBoundedText(request, 8192, 5000));
  } catch (error) {
    if (error instanceof RangeError) return jsonResponse({ error: "Body too large" }, 413);
    if (error instanceof DOMException && error.name === "TimeoutError") return jsonResponse({ error: "Request timeout" }, 408);
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).length !== 1) {
    return jsonResponse({ error: "Expected one geometry field" }, 400);
  }
  const polySegs = typeof input.poly === "string" ? parseSurfacePolylines(input.poly) : null;
  const ptSegs = typeof input.pts === "string" ? parseSurfaceSegments(input.pts) : null;

  if (!polySegs && (!ptSegs || !validSurfaceGeometry(ptSegs, 80))) {
    return jsonResponse({ error: "Ongeldige poly/pts-parameter (verwacht 1..12 segmenten)" }, 400);
  }

  const geometry = polySegs
    ? `poly:${polySegs.join(",")}`
    : `pts:${ptSegs!.map(seg => seg.map(p => `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`).join(";")).join("|")}`;
  const cacheKeyUrl = `${url.origin}/api/surface?v=3&route=${await routeHash(geometry)}`;

  const aggregate = await cachedJsonHandler(cacheKeyUrl, ctx, async () => {
    let onKm = 0;
    let offKm = 0;
    let unkKm = 0;
    let nEdges = 0;
    const bySurface = new Map<string, number>();

    try {
      const requests: Array<Record<string, unknown>> = polySegs
        ? polySegs.map((poly) => ({
            encoded_polyline: poly,
            costing: "bicycle",
            costing_options: { bicycle: { bicycle_type: "Cross" } },
            shape_match: "map_snap",
            filters: { attributes: ["edge.length", "edge.surface"], action: "include" },
          }))
        : ptSegs!.map((segPts) => ({
            shape: segPts,
            costing: "bicycle",
            costing_options: { bicycle: { bicycle_type: "Cross" } },
            shape_match: "map_snap",
            filters: { attributes: ["edge.length", "edge.surface"], action: "include" },
          }));

      const deadline = Date.now() + 20000;
      for (const payload of requests) {
        if (!await takeUpstreamBudget(env, ip, "valhalla")) {
          return { response: jsonResponse({ error: "Upstream rate limit" }, 429, "no-store"), cacheable: false };
        }
        const remaining = deadline - Date.now();
        if (remaining <= 0) throw new Error("Surface time budget exhausted");
        const resp = await fetchJsonWithTimeout<{ edges?: Array<{ surface?: string; length?: number }> }>(
          "https://valhalla1.openstreetmap.de/trace_attributes", Math.min(12000, remaining), 2 * 1024 * 1024,
          { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }
        );
        if (!resp.ok || !resp.data) {
          throw new Error(`Valhalla HTTP ${resp.status}`);
        }
        const data = resp.data;
        const edges = Array.isArray(data?.edges) ? data.edges : [];
        nEdges += edges.length;
        for (const e of edges) {
          const len = typeof e?.length === "number" && Number.isFinite(e.length) && e.length > 0 && e.length <= 2000 ? e.length : 0;
          const rawSurf = String(e?.surface ?? "").trim().toLowerCase();
          const cls = classifyValhallaSurface(rawSurf);
          const bucket = cls === "unknown" ? "unknown" : rawSurf;
          if (len > 0) bySurface.set(bucket, (bySurface.get(bucket) || 0) + len);
          if (cls === "onroad") onKm += len;
          else if (cls === "offroad") offKm += len;
          else unkKm += len;
        }
      }

      const total = onKm + offKm + unkKm;
      if (total <= 0) {
        return {
          response: jsonResponse({ onroad_pct: null, offroad_pct: null, unknown_pct: null, surfaces: [], edges: nEdges }, 200, "public, max-age=3600"),
          cacheable: true,
        };
      }

      const onPct = Math.round((100 * onKm) / total);
      const unkPct = unkKm <= 0 ? 0 : Math.round((100 * unkKm) / total);
      const offPct = Math.max(0, 100 - onPct - unkPct);
      const surfaces = Array.from(bySurface.entries())
        .map(([type, km]) => ({
          type,
          km: roundDec(km, 1),
          pct: Math.round((100 * km) / total),
        }))
        .filter((s) => s.km > 0)
        .sort((a, b) => b.km - a.km);

      return {
        response: jsonResponse(
          {
            onroad_pct: onPct,
            offroad_pct: offPct,
            unknown_pct: unkPct,
            onroad_km: roundDec(onKm, 1),
            offroad_km: roundDec(offKm, 1),
            unknown_km: roundDec(unkKm, 1),
            surfaces,
            edges: nEdges,
          },
          200,
          "public, max-age=86400"
        ),
        cacheable: true,
      };
    } catch (err) {
      console.warn(JSON.stringify({ event: "surface_error" }));
      return {
        response: jsonResponse({ error: "Wegdekanalyse tijdelijk niet beschikbaar" }, 502, "no-store"),
        cacheable: false,
      };
    }
  });
  return aggregate;
}

/**
 * `GET /api/kmi-obs?lat=<lat>&lon=<lon>`
 *
 * Proxies official Belgian KMI/RMI Automatic Weather Station (AWS) hourly ground
 * observations (`opendata.meteo.be/service/wfs`, `aws:aws_1hour`, CC BY 4.0) for
 * locations in Belgium within 35 km of a KMI AWS station.
 * Cached per station code for 10 minutes at the Cloudflare Edge so all nearby
 * users share a single upstream request.
 */
async function handleKmiObs(url: URL, ctx: WorkerCtx): Promise<Response> {
  const lat = parseCoord(url.searchParams.get("lat"), -90, 90);
  const lon = parseCoord(url.searchParams.get("lon"), -180, 180);
  if (lat === null || lon === null) {
    return jsonResponse({ error: "Ongeldige lat/lon parameters" }, 400);
  }
  const nearest = findNearestKmiStation(lat, lon, 35);
  if (!nearest) {
    return jsonResponse({ in_zone: false, station: null, hours: [] });
  }

  // Cache by station code so all users near the same KMI station share one Edge cache entry.
  const cacheKeyUrl = `${url.origin}/api/kmi-obs?code=${nearest.code}`;
  const resp = await cachedJsonHandler(cacheKeyUrl, ctx, async () => {
    const sinceIso = new Date(Date.now() - 50 * 3600 * 1000).toISOString().slice(0, 13) + ":00:00Z";
    const cql = encodeURIComponent(`code=${nearest.code} AND timestamp>=${sinceIso}`);
    const upstream =
      `https://opendata.meteo.be/service/wfs?service=WFS&version=2.0.0&request=GetFeature` +
      `&typenames=aws:aws_1hour&cql_filter=${cql}` +
      `&propertyName=timestamp,precip_quantity,temp_dry_shelter_avg,humidity_rel_shelter_avg,temp_soil_avg_5cm&outputFormat=application/json`;
    try {
      const r = await fetchJsonWithTimeout<{ features?: Array<{ properties?: Record<string, unknown> }> }>(upstream, 6500);
      if (!r.ok || !r.data) {
        return {
          response: jsonResponse({ in_zone: true, station: nearest.name, code: nearest.code, hours: [], error: `HTTP ${r.status}` }, 200, "public, max-age=120"),
          cacheable: false,
        };
      }
      const data = r.data;
      const feats = Array.isArray(data?.features) ? data.features : [];
      const hours: Array<{
        time: string;
        time_utc: string;
        precip_mm: number | null;
        temp_c: number | null;
        humidity_pct: number | null;
        soil_temp_5cm_c: number | null;
      }> = [];
      for (const f of feats) {
        const p = f?.properties;
        if (!p || typeof p.timestamp !== "string") continue;
        const tsMs = Date.parse(p.timestamp);
        if (!Number.isFinite(tsMs)) continue;
        const localHour = utcIsoToBrusselsHour(p.timestamp);
        if (!localHour) continue;
        const timeUtc = new Date(tsMs).toISOString().replace(/\.000Z$/, "Z");
        const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
        const pr = num(p.precip_quantity);
        const tc = num(p.temp_dry_shelter_avg);
        const hu = num(p.humidity_rel_shelter_avg);
        const st5 = num(p.temp_soil_avg_5cm);
        hours.push({
          time: localHour,
          time_utc: timeUtc,
          precip_mm: pr !== null ? roundDec(Math.max(0, pr), 2) : null,
          temp_c: tc !== null ? roundDec(tc, 1) : null,
          humidity_pct: hu !== null ? Math.round(hu) : null,
          soil_temp_5cm_c: st5 !== null ? roundDec(st5, 1) : null,
        });
      }
      hours.sort((a, b) => Date.parse(b.time_utc) - Date.parse(a.time_utc));
      return {
        response: jsonResponse(
          {
            in_zone: true,
            station: nearest.name,
            code: nearest.code,
            hours,
          },
          200,
          "public, max-age=600"
        ),
        cacheable: true,
      };
    } catch (err) {
      console.warn(JSON.stringify({ event: "kmi_obs_error", code: nearest.code }));
      return {
        response: jsonResponse({ in_zone: true, station: nearest.name, code: nearest.code, hours: [] }, 200, "public, max-age=120"),
        cacheable: false,
      };
    }
  });

  // Attach caller-specific distance_km without fragmenting the shared station cache.
  try {
    const payload = (await resp.clone().json()) as Record<string, unknown>;
    payload.distance_km = nearest.distance_km;
    const headers = new Headers(resp.headers);
    return new Response(JSON.stringify(payload), { status: resp.status, headers });
  } catch {
    return resp;
  }
}

/**
 * `GET /api/metar?lat=<lat>&lon=<lon>`
 *
 * Proxies airport METAR present-weather observations (`aviationweather.gov/api/data/metar`)
 * for locations within 45 km of a Benelux/border METAR station. Optical present-weather
 * sensors at airports detect fine drizzle (`-DZ`/`DZ`) missed by tipping-bucket rain gauges,
 * radar, and NWP models. Cached per ICAO station for 10 minutes at the Cloudflare Edge.
 */
async function handleMetar(url: URL, ctx: WorkerCtx): Promise<Response> {
  const lat = parseCoord(url.searchParams.get("lat"), -90, 90);
  const lon = parseCoord(url.searchParams.get("lon"), -180, 180);
  if (lat === null || lon === null) {
    return jsonResponse({ error: "Ongeldige lat/lon parameters" }, 400);
  }
  const nearest = findNearestMetarStation(lat, lon, 45);
  if (!nearest) {
    return jsonResponse({ in_zone: false, icao: null, station: null, latest: null, recent_wx: [] });
  }

  const cacheKeyUrl = `${url.origin}/api/metar?icao=${nearest.icao}`;
  const resp = await cachedJsonHandler(cacheKeyUrl, ctx, async () => {
    const upstream = `https://aviationweather.gov/api/data/metar?ids=${nearest.icao}&format=json&hours=3`;
    try {
      const r = await fetchJsonWithTimeout<Array<Record<string, unknown>>>(upstream, 5500);
      if (!r.ok || !Array.isArray(r.data)) {
        return {
          response: jsonResponse(
            {
              in_zone: true,
              icao: nearest.icao,
              station: nearest.name,
              latest: null,
              recent_wx: [],
              wet_reports_3h: 0,
              wet_hours_3h: 0,
              error: `HTTP ${r.status}`,
            },
            200,
            "public, max-age=120"
          ),
          cacheable: false,
        };
      }

      const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
      const parsed: Array<{
        time_utc: string;
        local_hour: string;
        wx_string: string | null;
        wmo_code: number | null;
        has_precip: boolean;
        temp_c: number | null;
        dewp_c: number | null;
        raw: string | null;
      }> = [];

      const obsTimeToIso = (obs: unknown): string | null => {
        if (typeof obs === "number" && Number.isFinite(obs) && obs > 0) {
          const d = new Date(Math.trunc(obs) * 1000);
          return Number.isFinite(d.getTime()) ? d.toISOString() : null;
        }
        if (typeof obs === "string" && obs.trim()) {
          const ms = Date.parse(obs.trim());
          return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
        }
        return null;
      };

      for (const m of r.data) {
        if (!m || typeof m !== "object") continue;
        // Prefer obsTime (exact observation instant) over reportTime (which AWC rounds forward to the hour for :50Z reports).
        const rt = obsTimeToIso(m.obsTime) ?? (typeof m.reportTime === "string" ? m.reportTime : null);
        if (!rt) continue;
        const localHour = utcIsoToBrusselsHour(rt);
        if (!localHour) continue;
        const wxStr = typeof m.wxString === "string" && m.wxString.trim() ? m.wxString.trim() : null;
        const wmo = parseMetarWxToWmo(wxStr);
        parsed.push({
          time_utc: rt,
          local_hour: localHour,
          wx_string: wxStr,
          wmo_code: wmo,
          has_precip: parseMetarHasPrecip(wxStr),
          temp_c: num(m.temp),
          dewp_c: num(m.dewp),
          raw: typeof m.rawOb === "string" ? m.rawOb : null,
        });
      }

      parsed.sort((a, b) => (a.time_utc < b.time_utc ? 1 : a.time_utc > b.time_utc ? -1 : 0));
      const latest = parsed[0] || null;
      const wetHours = new Set<string>();
      let wetReports = 0;
      for (const item of parsed) {
        if (item.has_precip && typeof item.wmo_code === "number" && item.wmo_code >= 51) {
          wetReports++;
          const utcMs = Date.parse(item.time_utc);
          if (Number.isFinite(utcMs)) {
            wetHours.add(String(Math.floor(utcMs / 3600000)));
          } else {
            wetHours.add(item.local_hour);
          }
        }
      }

      return {
        response: jsonResponse(
          {
            in_zone: true,
            icao: nearest.icao,
            station: nearest.name,
            latest,
            recent_wx: parsed.slice(0, 6).map((p) => ({
              time_utc: p.time_utc,
              local_hour: p.local_hour,
              wx_string: p.wx_string,
              wmo_code: p.wmo_code,
              has_precip: p.has_precip,
            })),
            wet_reports_3h: wetReports,
            wet_hours_3h: wetHours.size,
          },
          200,
          "public, max-age=600"
        ),
        cacheable: true,
      };
    } catch {
      console.warn(JSON.stringify({ event: "metar_error", icao: nearest.icao }));
      return {
        response: jsonResponse(
          { in_zone: true, icao: nearest.icao, station: nearest.name, latest: null, recent_wx: [], wet_reports_3h: 0, wet_hours_3h: 0 },
          200,
          "public, max-age=120"
        ),
        cacheable: false,
      };
    }
  });

  try {
    const payload = (await resp.clone().json()) as Record<string, unknown>;
    payload.distance_km = nearest.distance_km;
    const headers = new Headers(resp.headers);
    return new Response(JSON.stringify(payload), { status: resp.status, headers });
  } catch {
    return resp;
  }
}

/**
 * `GET /api/pois?lat=<lat>&lon=<lon>&radius=<meters>`
 *
 * Queries OpenStreetMap Overpass for cafes, bakeries, and drinking-water points
 * around a GPX route's midpoint. Coordinates are rounded to 3 decimals (~110 m)
 * and radius to the nearest 500 m (clamped to 500..4000 m) for 7 days of Edge caching.
 */
async function handlePois(url: URL, env: Env, ip: string, ctx: WorkerCtx): Promise<Response> {
  const lat = parseCoord(url.searchParams.get("lat"), -90, 90);
  const lon = parseCoord(url.searchParams.get("lon"), -180, 180);
  if (lat === null || lon === null) {
    return jsonResponse({ error: "Ongeldige lat/lon parameters" }, 400);
  }
  const rawRadius = Number(url.searchParams.get("radius") || 2500);
  const clamped = Number.isFinite(rawRadius) ? Math.max(500, Math.min(4000, rawRadius)) : 2500;
  const radius = Math.round(clamped / 500) * 500;

  const latKey = lat.toFixed(3);
  const lonKey = lon.toFixed(3);
  const cacheKeyUrl = `${url.origin}/api/pois?v=2&lat=${latKey}&lon=${lonKey}&radius=${radius}`;

  return cachedJsonHandler(cacheKeyUrl, ctx, async () => {
    const centerLat = Number(latKey), centerLon = Number(lonKey);
    const dLat = radius / 111320;
    const dLon = radius / (111320 * Math.max(0.15, Math.cos((centerLat * Math.PI) / 180)));
    const sLat = Math.max(-90, centerLat - dLat).toFixed(4);
    const nLat = Math.min(90, centerLat + dLat).toFixed(4);
    const wLon = Math.max(-180, centerLon - dLon).toFixed(4);
    const eLon = Math.min(180, centerLon + dLon).toFixed(4);
    const query = `[out:json][timeout:10][bbox:${sLat},${wLon},${nLat},${eLon}];(nw["amenity"~"^(cafe|drinking_water|water_point)$"];nw["shop"="bakery"];);out center 60;`;
    const endpoints = [
      "https://overpass.openstreetmap.fr/api/interpreter",
      "https://overpass-api.de/api/interpreter",
      "https://overpass.kumi.systems/api/interpreter",
      "https://overpass.private.coffee/api/interpreter",
    ];
    let rawJson: { elements?: Array<Record<string, unknown>>; remark?: string } | null = null;
    const deadline = Date.now() + 18000;
    for (const endpoint of endpoints) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      try {
        if (!await takeUpstreamBudget(env, ip, "overpass")) break;
        const budget = deadline - Date.now();
        if (budget <= 0) break;
        const resp = await fetchJsonWithTimeout<{ elements?: Array<Record<string, unknown>>; remark?: string }>(
          endpoint, Math.min(9000, budget), 512 * 1024, {
            method: "POST",
            headers: { "content-type": "application/x-www-form-urlencoded" },
            body: `data=${encodeURIComponent(query)}`,
          });
        if (resp.ok && Array.isArray(resp.data?.elements) && !resp.data.remark?.trim()) {
          rawJson = resp.data;
          break;
        }
      } catch {
        // Try fallback mirror within the total time and upstream budget.
      }
    }

    if (!rawJson || !Array.isArray(rawJson.elements)) {
      return {
        response: jsonResponse({ pois: [], error: "Overpass tijdelijk niet beschikbaar" }, 200, "no-store"),
        cacheable: false,
      };
    }

    const seen = new Set<string>();
    const pois: Array<{ kind: "cafe" | "bakery" | "water"; name: string; lat: number; lon: number; hours?: string }> = [];
    for (const el of rawJson.elements) {
      const pLat = typeof el.lat === "number" ? el.lat : (el.center as { lat?: number } | undefined)?.lat;
      const pLon = typeof el.lon === "number" ? el.lon : (el.center as { lon?: number } | undefined)?.lon;
      if (typeof pLat !== "number" || typeof pLon !== "number" || !Number.isFinite(pLat) || !Number.isFinite(pLon) || Math.abs(pLat) > 90 || Math.abs(pLon) > 180) {
        continue;
      }
      const tags = (el.tags || {}) as Record<string, unknown>;
      let kind: "cafe" | "bakery" | "water" | null = null;
      if (tags.amenity === "drinking_water" || tags.amenity === "water_point") kind = "water";
      else if (tags.shop === "bakery") kind = "bakery";
      else if (tags.amenity === "cafe") kind = "cafe";
      if (!kind) continue;

      const name = typeof tags.name === "string" ? tags.name.trim().slice(0, 80) : "";
      const hours = typeof tags.opening_hours === "string" ? tags.opening_hours.trim().slice(0, 60) : undefined;
      const dedupeKey = `${kind}:${name.toLowerCase()}:${pLat.toFixed(4)}:${pLon.toFixed(4)}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const item: { kind: "cafe" | "bakery" | "water"; name: string; lat: number; lon: number; hours?: string } = {
        kind,
        name,
        lat: Number(pLat.toFixed(5)),
        lon: Number(pLon.toFixed(5)),
      };
      if (hours) item.hours = hours;
      pois.push(item);
      if (pois.length >= 60) break;
    }

    return {
      response: jsonResponse({ pois }, 200, "public, max-age=604800"),
      cacheable: true,
    };
  });
}

// ============================================================================
// Worker Entrypoint
// ============================================================================

export default {
  /**
   * Main Cloudflare Worker fetch handler.
   *
   * - Only the HTML shell needs a per-response policy on top of static asset headers.
   * - Each API endpoint accepts a single method and checks request origin.
   */
  async fetch(request: Request, env: Env, ctx: WorkerCtx): Promise<Response> {
    const url = new URL(request.url);

    if (!url.pathname.startsWith("/api/")) {
      if ((url.pathname === "/" || url.pathname === "/index.html") &&
          (request.method === "GET" || request.method === "HEAD")) {
        return serveShell(request, env.ASSETS);
      }
      // Serveer alle Apple touch icon varianten (precomposed / specifieke formaten) vanuit `/apple-touch-icon.png`.
      if (/^\/apple-touch-icon(-\d+x\d+)?(-precomposed)?\.png$/.test(url.pathname)) {
        const iconUrl = new URL("/apple-touch-icon.png", url.origin);
        return env.ASSETS.fetch(new Request(iconUrl, request));
      }
      return env.ASSETS.fetch(request);
    }

    const method = url.pathname === "/api/surface" ? "POST" : "GET";
    if (request.method !== method) {
      const response = jsonResponse({ error: "Method not allowed" }, 405);
      response.headers.set("allow", method);
      return response;
    }

    // Blokkeer cross-origin en cross-site aanroepen van andere websites om misbruik te voorkomen (HTTP 403).
    const origin = request.headers.get("origin");
    if (origin && origin !== url.origin) {
      return jsonResponse({ error: "Cross-origin requests not allowed" }, 403);
    }
    const fetchSite = request.headers.get("sec-fetch-site");
    if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
      return jsonResponse({ error: "Cross-site requests not allowed" }, 403);
    }

    // Rate limiting per IP-adres en Cloudflare-datacenter/PoP (behalve `/api/health`):
    // Cloudflare Rate Limiting is best-effort per PoP (geen wereldwijd gesynchroniseerde teller).
    // Fail-closed: bij ontbrekende binding door een configuratiefout wordt HTTP 503 teruggegeven.
    const clientIp = request.headers.get("cf-connecting-ip") || "unknown";
    if (url.pathname !== "/api/health") {
      // Algemene limiet: max 60 API-calls per 60 seconden per IP (per PoP).
      if (!env.API_LIMITER) {
        return jsonResponse({ error: "Rate limiting tijdelijk niet beschikbaar." }, 503);
      }
      const { success: apiAllowed } = await env.API_LIMITER.limit({ key: `api:${clientIp}` });
      if (!apiAllowed) {
        return jsonResponse({ error: "Te veel verzoeken, probeer het over een minuut opnieuw." }, 429);
      }
      // Strengere limiet voor zwaardere route-analyses (`/api/surface` en `/api/pois`): max 10/min (per PoP).
      if (url.pathname === "/api/surface" || url.pathname === "/api/pois") {
        if (!env.SURFACE_LIMITER) {
          return jsonResponse({ error: "Route-rate limiting tijdelijk niet beschikbaar." }, 503);
        }
        const { success: surfaceAllowed } = await env.SURFACE_LIMITER.limit({ key: `surface:${clientIp}` });
        if (!surfaceAllowed) {
          return jsonResponse({ error: "Te veel route-analyses, probeer het over een minuut opnieuw." }, 429);
        }
      }
    }

    // Routeer elk `/api/*`-pad naar de bijbehorende proxy-handler.
    switch (url.pathname) {
      case "/api/health":
        return jsonResponse({ status: "ok", mode: "cloudflare-hybrid" });
      case "/api/buienradar":
        return handleBuienradar(url, env, ctx);
      case "/api/kmi-obs":
        return handleKmiObs(url, ctx);
      case "/api/metar":
        return handleMetar(url, ctx);
      case "/api/reverse":
        return handleReverse(url, env, ctx);
      case "/api/surface":
        return handleSurface(request, url, env, clientIp, ctx);
      case "/api/pois":
        return handlePois(url, env, clientIp, ctx);
      default:
        return jsonResponse({ error: "Not found" }, 404);
    }
  },
};
