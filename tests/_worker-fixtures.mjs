import { NominatimGate } from "../src/index.ts";

export function encodePolyline6(points) {
  let prev = [0, 0];
  return points.map(point => point.map((coord, idx) => {
    const n = Math.round(coord * 1e6);
    const delta = n - prev[idx];
    prev[idx] = n;
    let v = delta < 0 ? -2 * delta - 1 : 2 * delta;
    let out = "";
    while (v >= 32) {
      out += String.fromCharCode((v % 32 + 32) + 63);
      v = Math.floor(v / 32);
    }
    return out + String.fromCharCode(v + 63);
  }).join("")).join("");
}

export const VALID_POLY = encodePolyline6([[50.9, 4.3], [50.91, 4.31]]);
// String paths are ordinary API requests. A geometry object is a JSON POST.
export function apiRequest(origin, path, init = {}) {
  if (typeof path === "string") return new Request(origin + path, init);
  const headers = new Headers(init.headers);
  headers.set("content-type", "application/json");
  headers.set("origin", origin);
  return new Request(origin + "/api/surface", { ...init, method: "POST", headers, body: JSON.stringify(path) });
}

// Existing endpoint tests isolate individual calls; the global gate itself is
// separately tested with shared persistent state and concurrent requests.
export const mockBindings = () => ({
  API_LIMITER: { limit: async () => ({ success: true }) },
  SURFACE_LIMITER: { limit: async () => ({ success: true }) },
  UPSTREAM_LIMITER: { limit: async () => ({ success: true }) },
  NOMINATIM_GATE: {
    getByName: () => new NominatimGate({ storage: { get: async () => undefined, put: async () => {} } }),
  },
});
