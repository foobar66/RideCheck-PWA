// Zuivere GPX-geometrie- en Web Mercator-projectiehelpers.
// Geen afhankelijkheden van DOM, vertalingen, applicatiestatus of andere helpers.

function gpxHaversine(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = Math.PI / 180;
  const p1 = lat1 * toRad, p2 = lat2 * toRad;
  const dp = (lat2 - lat1) * toRad, dl = (lon2 - lon1) * toRad;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(Math.min(1, a)));
}

function gpxBearing(lat1, lon1, lat2, lon2) {
  const toRad = Math.PI / 180;
  const p1 = lat1 * toRad, p2 = lat2 * toRad, dl = (lon2 - lon1) * toRad;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return ((Math.atan2(y, x) * 180 / Math.PI) + 360) % 360;
}

function gpxLatToMercY(lat) {
  const clamped = Math.max(-85.0511, Math.min(85.0511, lat));
  return Math.log(Math.tan(Math.PI / 4 + (clamped * Math.PI) / 360)) / Math.PI;
}

function gpxMercYToLat(mercY) {
  return (Math.atan(Math.sinh(mercY * Math.PI)) * 180) / Math.PI;
}

function gpxProject(lat, lon, z) {
  const world = 256 * Math.pow(2, z);
  return {
    x: ((lon + 180) / 360) * world,
    y: ((1 - gpxLatToMercY(lat)) / 2) * world
  };
}

function gpxUnproject(px, py, z) {
  const world = 256 * Math.pow(2, z);
  const lon = (px / world) * 360 - 180;
  const mercY = 1 - (py / world) * 2;
  return { lat: gpxMercYToLat(mercY), lon };
}
