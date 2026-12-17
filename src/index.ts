type AssetsFetcher = { fetch(request: Request): Promise<Response> };

export interface Env {
  ASSETS: AssetsFetcher;
  ENABLE_BUIENRADAR?: string;
}

const USER_AGENT = "RideCheck-PWA/1.0 (https://github.com/foobar66/RideCheck-PWA)";

function jsonResponse(data: unknown, status = 200, cacheControl = "no-store"): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": cacheControl,
      "x-content-type-options": "nosniff",
    },
  });
}

function parseCoord(raw: string | null, min: number, max: number): number | null {
  if (!raw || raw.length > 32) return null;
  const n = Number(raw.trim());
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

function roundDec(val: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(val * f) / f;
}

function inBeneluxRadarZone(lat: number, lon: number): boolean {
  return lat >= 49.4 && lat <= 53.6 && lon >= 2.5 && lon <= 7.3;
}

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      headers: { "user-agent": USER_AGENT },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function handleBuienradar(url: URL, env: Env): Promise<Response> {
  if (env.ENABLE_BUIENRADAR === "0") {
    return jsonResponse({ enabled: false, lines: [] }, 200, "public, max-age=300");
  }
  const lat = parseCoord(url.searchParams.get("lat"), -90, 90);
  const lon = parseCoord(url.searchParams.get("lon"), -180, 180);
  if (lat === null || lon === null) {
    return jsonResponse({ error: "Ongeldige lat/lon parameters" }, 400);
  }
  if (!inBeneluxRadarZone(lat, lon)) {
    return jsonResponse({ in_zone: false, lines: [] }, 200, "public, max-age=3600");
  }

  const upstream = `https://gadgets.buienradar.nl/data/raintext/?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`;
  try {
    const resp = await fetchWithTimeout(upstream, 6000);
    if (!resp.ok) {
      return jsonResponse({ in_zone: true, lines: [], error: `Upstream HTTP ${resp.status}` }, 200, "no-store");
    }
    const text = await resp.text();
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => /^\d{1,3}\|\d{2}:\d{2}$/.test(l))
      .slice(0, 64);
    return jsonResponse({ in_zone: true, lines }, 200, "public, max-age=300");
  } catch (err) {
    console.warn(JSON.stringify({ event: "buienradar_error", lat: roundDec(lat, 2), lon: roundDec(lon, 2), message: String(err) }));
    return jsonResponse({ in_zone: true, lines: [], error: "Buienradar tijdelijk onbereikbaar" }, 200, "no-store");
  }
}

async function handleReverse(url: URL): Promise<Response> {
  const lat = parseCoord(url.searchParams.get("lat"), -90, 90);
  const lon = parseCoord(url.searchParams.get("lon"), -180, 180);
  if (lat === null || lon === null) {
    return jsonResponse({ error: "Ongeldige lat/lon parameters" }, 400);
  }

  const fallback = {
    name: `${lat.toFixed(3)}, ${lon.toFixed(3)}`,
    country_code: "",
    lat: roundDec(lat, 4),
    lon: roundDec(lon, 4),
  };

  const upstream = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&zoom=12&addressdetails=1`;
  try {
    const resp = await fetchWithTimeout(upstream, 8000);
    if (!resp.ok) return jsonResponse(fallback, 200, "no-store");
    const data = (await resp.json()) as {
      name?: string;
      address?: Record<string, string | undefined>;
    };
    const addr = data?.address || {};
    const name =
      addr.municipality ||
      addr.town ||
      addr.city ||
      addr.village ||
      addr.suburb ||
      addr.county ||
      data?.name ||
      fallback.name;
    const cc = (addr.country_code || "").toUpperCase();
    return jsonResponse(
      {
        name,
        country_code: cc,
        lat: roundDec(lat, 4),
        lon: roundDec(lon, 4),
      },
      200,
      "public, max-age=86400"
    );
  } catch (err) {
    console.warn(JSON.stringify({ event: "reverse_error", message: String(err) }));
    return jsonResponse(fallback, 200, "no-store");
  }
}

type CoordPair = { lat: number; lon: number };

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

function classifyValhallaSurface(surf: unknown): "onroad" | "offroad" | "unknown" {
  const s = String(surf ?? "").trim().toLowerCase();
  if (s === "paved_smooth" || s === "paved" || s === "paved_rough") return "onroad";
  if (s === "compacted" || s === "dirt" || s === "gravel" || s === "path" || s === "impassable") return "offroad";
  return "unknown";
}

async function handleSurface(url: URL): Promise<Response> {
  const segs = parseSurfaceSegments(url.searchParams.get("pts"));
  if (!segs) {
    return jsonResponse({ error: "Ongeldige pts-parameter (verwacht 1..12 segmenten van lat,lon paren)" }, 400);
  }

  let onKm = 0;
  let offKm = 0;
  let unkKm = 0;
  let nEdges = 0;

  try {
    for (const segPts of segs) {
      const payload = {
        shape: segPts,
        costing: "bicycle",
        shape_match: "map_snap",
        filters: {
          attributes: ["edge.length", "edge.surface"],
          action: "include",
        },
      };
      const upstream = `https://valhalla1.openstreetmap.de/trace_attributes?json=${encodeURIComponent(JSON.stringify(payload))}`;
      const resp = await fetchWithTimeout(upstream, 12000);
      if (!resp.ok) {
        throw new Error(`Valhalla HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as { edges?: Array<{ surface?: string; length?: number }> };
      const edges = Array.isArray(data?.edges) ? data.edges : [];
      nEdges += edges.length;
      for (const e of edges) {
        const len = Number.isFinite(Number(e?.length)) ? Number(e.length) : 0;
        const cls = classifyValhallaSurface(e?.surface);
        if (cls === "onroad") onKm += len;
        else if (cls === "offroad") offKm += len;
        else unkKm += len;
      }
    }

    const total = onKm + offKm + unkKm;
    if (total <= 0) {
      return jsonResponse({ onroad_pct: null, offroad_pct: null, unknown_pct: null, edges: nEdges }, 200, "public, max-age=3600");
    }

    const onPct = Math.round((100 * onKm) / total);
    const unkPct = unkKm <= 0 ? 0 : Math.round((100 * unkKm) / total);
    const offPct = Math.max(0, 100 - onPct - unkPct);

    return jsonResponse(
      {
        onroad_pct: onPct,
        offroad_pct: offPct,
        unknown_pct: unkPct,
        onroad_km: roundDec(onKm, 1),
        offroad_km: roundDec(offKm, 1),
        unknown_km: roundDec(unkKm, 1),
        edges: nEdges,
      },
      200,
      "public, max-age=86400"
    );
  } catch (err) {
    console.warn(JSON.stringify({ event: "surface_error", message: String(err) }));
    return jsonResponse({ error: "Wegdekanalyse tijdelijk niet beschikbaar" }, 502);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (!url.pathname.startsWith("/api/")) {
      return env.ASSETS.fetch(request);
    }

    if (request.method !== "GET") {
      return jsonResponse({ error: "Method not allowed" }, 405);
    }

    // Voorkom misbruik van de proxy vanaf vreemde websites
    const origin = request.headers.get("origin");
    if (origin && origin !== url.origin) {
      return jsonResponse({ error: "Cross-origin requests not allowed" }, 403);
    }

    switch (url.pathname) {
      case "/api/health":
        return jsonResponse({ status: "ok", mode: "cloudflare-hybrid" });
      case "/api/buienradar":
        return handleBuienradar(url, env);
      case "/api/reverse":
        return handleReverse(url);
      case "/api/surface":
        return handleSurface(url);
      default:
        return jsonResponse({ error: "Not found" }, 404);
    }
  },
};
