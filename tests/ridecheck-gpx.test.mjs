import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGpx } from './gpx.mjs';
const e=loadGpx();
const route=segs=>({segs,totalDistM:segs.reduce((n,s)=>n+s.d,0),totalDistKm:segs.reduce((n,s)=>n+s.d,0)/1000});
const slot=(from=0,speed=20)=>({time:'2026-06-01T10:00',wind:{from_deg:from,speed_kmh:speed},temp_c:15,precip_mm:0});
test('GPX: Haversine afstand in meters, symmetrie en nulafstand',()=>{
  assert.equal(e.gpxHaversine(50,4,50,4),0);assert.ok(Math.abs(e.gpxHaversine(0,0,0,1)-111194.9266)<0.1);
  assert.ok(Math.abs(e.gpxHaversine(50,4,51,5)-e.gpxHaversine(51,5,50,4))<1e-8);
});
test('GPX: hoofdwindrichtingen en passage over datumgrens',()=>{
  for(const [lat,lon,expected] of [[1,0,0],[0,1,90],[-1,0,180],[0,-1,270]]) assert.equal(e.gpxBearing(0,0,lat,lon),expected);
  assert.equal(e.gpxBearing(0,179,0,-179),90);
});
test('GPX (9a): Web Mercator projectie en inverse projectie (evenaar, negatieve coördinaten, ±85.0511° clamping, zoomniveaus)',()=>{
  // Evenaar (0, 0) ligt exact in het midden van de wereldkaart op elk zoomniveau
  assert.ok(Math.abs(e.gpxLatToMercY(0)) < 1e-12);
  assert.ok(Math.abs(e.gpxMercYToLat(0)) < 1e-12);
  for (const z of [0, 5, 12, 18]) {
    const world = 256 * Math.pow(2, z);
    const eq = e.gpxProject(0, 0, z);
    assert.ok(Math.abs(eq.x - world / 2) < 1e-9, `z=${z} equator x`);
    assert.ok(Math.abs(eq.y - world / 2) < 1e-9, `z=${z} equator y`);
    const eqBack = e.gpxUnproject(eq.x, eq.y, z);
    assert.ok(Math.abs(eqBack.lat) < 1e-9 && Math.abs(eqBack.lon) < 1e-9, `z=${z} equator round-trip`);
  }

  // Round-trip over noordelijke, zuidelijke, westelijke en oostelijke coördinaten op verschillende zoomniveaus
  const coords = [
    [50.934, 4.372],      // Grimbergen
    [-33.8688, -70.6693], // Santiago (zuid/west)
    [-33.8688, 151.2093], // Sydney (zuid/oost)
    [40.7128, -74.006],   // New York (noord/west)
    [85.0511, 180],       // Grens noord/oost
    [-85.0511, -180],     // Grens zuid/west
  ];
  for (const z of [0, 5, 12, 18]) {
    for (const [lat, lon] of coords) {
      const p = e.gpxProject(lat, lon, z);
      const back = e.gpxUnproject(p.x, p.y, z);
      assert.ok(Math.abs(back.lat - lat) < 1e-6, `z=${z} lat round-trip (${lat},${lon})`);
      assert.ok(Math.abs(back.lon - lon) < 1e-6, `z=${z} lon round-trip (${lat},${lon})`);
    }
  }

  // Mercator-begrenzing op ±85.0511°: extremen voorbij de poolgrens worden exact afgekapt
  assert.equal(e.gpxLatToMercY(90), e.gpxLatToMercY(85.0511));
  assert.equal(e.gpxLatToMercY(-90), e.gpxLatToMercY(-85.0511));
  const clampedN = e.gpxUnproject(e.gpxProject(90, 10, 8).x, e.gpxProject(90, 10, 8).y, 8);
  const clampedS = e.gpxUnproject(e.gpxProject(-90, -10, 8).x, e.gpxProject(-90, -10, 8).y, 8);
  assert.ok(Math.abs(clampedN.lat - 85.0511) < 1e-6);
  assert.ok(Math.abs(clampedS.lat + 85.0511) < 1e-6);

  // Zoomschaling: elk zoomniveau verdubbelt wereldpixels exact
  const p5 = e.gpxProject(50.934, 4.372, 5);
  const p6 = e.gpxProject(50.934, 4.372, 6);
  assert.ok(Math.abs(p6.x - p5.x * 2) < 1e-9);
  assert.ok(Math.abs(p6.y - p5.y * 2) < 1e-9);

  // Onafhankelijke analytische Web Mercator-referentiewaarden (geen round-trip):
  // (45° N, 90° O) op z=0 -> x = 192, mercY = ln(1 + √2) / π ≈ 0.2805499262, y ≈ 92.08960945
  const ref45 = e.gpxProject(45, 90, 0);
  assert.ok(Math.abs(ref45.x - 192) < 1e-9);
  assert.ok(Math.abs(ref45.y - 92.08960945) < 1e-6);
  // Brussel (50.8467° N, 4.3525° O) op z=10 valt in OSM slippy tile (524, 343)
  const bxl = e.gpxProject(50.8467, 4.3525, 10);
  assert.equal(Math.floor(bxl.x / 256), 524);
  assert.equal(Math.floor(bxl.y / 256), 343);
});
test('GPX: kompas en klok normaliseren negatieve waarden',()=>{
  assert.equal(e.gpxDegToCompass(-90),'W');assert.equal(e.gpxDegToCompass(360),'N');assert.equal(e.formatHmMinutes(-1),'23:59');assert.equal(e.formatHmMinutes(1440),'00:00');
});
for(const [bearing,kind] of [[0,'head'],[60,'head'],[61,'cross'],[119,'cross'],[120,'tail'],[180,'tail'],[359,'head']]) test(`GPX: windhoek ${bearing} correct geclassificeerd`,()=>{
  const result=e.computeGpxWindBreakdown(route([{d:1000,b:bearing,gain:0}]),0,[slot()],1);
  assert.equal(result[kind+'Km'],1);assert.equal(result[kind+'Pct'],100);assert.equal(result.unknownKm,0);
});
test('GPX: ontbrekende wind is onbekend, niet fictieve tegen- of rugwind',()=>{
  const result=e.computeGpxWindBreakdown(route([{d:1000,b:0,gain:0}]),0,[],1);
  assert.equal(result.unknownKm,1);assert.equal(result.hasWindCoverage,false);assert.equal(result.headPct,null);assert.ok(result.quarters.every(q=>!q.hasWind&&q.windDeg===null));
});
test('GPX: nul km/h is bekende wind, geen ontbrekende meting',()=>{
  const result=e.computeGpxWindBreakdown(route([{d:1000,b:0,gain:0}]),0,[slot(0,0)],1);assert.equal(result.hasWindCoverage,true);assert.equal(result.headBft,0);
});
test('GPX: afstand en hoogtemeters blijven behouden bij kwartgrenzen',()=>{
  const result=e.computeGpxWindBreakdown(route([{d:4000,b:0,gain:100}]),0,[slot()],1);
  assert.equal(result.quarters.length,4);for(const q of result.quarters){assert.equal(q.dist,1000);assert.equal(q.gain,25);}
  assert.equal(result.quarters.reduce((sum,q)=>sum+q.dist,0),4000);
});
test('GPX: wind wordt per rit-uur geselecteerd, niet overal uit vertrek genomen',()=>{
  const result=e.computeGpxWindBreakdown(route([{d:1000,b:0,gain:0},{d:1000,b:0,gain:0}]),0,[slot(0),slot(180)],2);
  assert.equal(result.headKm,1);assert.equal(result.tailKm,1);assert.equal(result.headPct,50);assert.equal(result.tailPct,50);
});
test('GPX: lang parcours krijgt 10-km-vakken zonder afstandsverlies',()=>{
  const result=e.computeGpxWindBreakdown(route([{d:45000,b:0,gain:90}]),0,[slot()],1);
  assert.equal(result.quarters.length,5);assert.equal(result.quarters.at(-1).dist,5000);assert.equal(result.quarters.reduce((n,q)=>n+q.dist,0),45000);
});
test('GPX (9c): computeGpxWindBreakdownPure werkt zelfstandig met expliciete stepKm, routeHourly, exactSegs en ontbrekende regen',()=>{
  // 1) Zelfstandig zonder callbacks: compass en Beaufort worden netjes null, expliciete stepKm=5 maakt 5 vakken op 25 km
  const r25 = route([{ d: 25000, b: 0, gain: 50 }]);
  const noCb = e.computeGpxWindBreakdownPure(r25, [slot(0, 20)], 1, { stepKm: 5 });
  assert.equal(noCb.quarters.length, 5);
  assert.equal(noCb.headKm, 25);
  assert.equal(noCb.headBft, null);
  assert.equal(noCb.quarters[0].windComp, null);
  assert.equal(noCb.quarters[0].windBft, null);

  // 2) totalsOnly + windBins + exactSegs rond 60° en 120° grenzen
  const binned = {
    totalDistM: 4000, totalDistKm: 4,
    segs: [
      { d: 1000, b: 59, gain: 0 }, { d: 1000, b: 61, gain: 0 },
      { d: 1000, b: 119, gain: 0 }, { d: 1000, b: 121, gain: 0 },
    ],
    windBins: [
      { d: 2000, b: 60, gain: 0, exactSegs: [{ d: 1000, b: 59 }, { d: 1000, b: 61 }] },
      { d: 2000, b: 120, gain: 0, exactSegs: [{ d: 1000, b: 119 }, { d: 1000, b: 121 }] },
    ],
  };
  const fullB = e.computeGpxWindBreakdownPure(binned, [slot(0, 25)], 1, { totalsOnly: false, kmhToBft: e.kmhToBft, degToCompass: e.gpxDegToCompass });
  const fastB = e.computeGpxWindBreakdownPure(binned, [slot(0, 25)], 1, { totalsOnly: true, kmhToBft: e.kmhToBft, degToCompass: e.gpxDegToCompass });
  assert.equal(fullB.headKm, 1); assert.equal(fullB.crossKm, 2); assert.equal(fullB.tailKm, 1);
  assert.equal(fastB.headKm, 1); assert.equal(fastB.crossKm, 2); assert.equal(fastB.tailKm, 1);
  assert.equal(fastB.headBft, fullB.headBft);
  assert.equal(fastB.quarters.every(q => q.dist === 0), true);

  // 3) Lokale routeHourly overschrijft wind/temp en neemt max van lokale regen (pIdx+1), terwijl ontbrekende neerslag rainMissing zet
  const localHourly = [{
    hourly: {
      time: ['2026-06-01T10:00', '2026-06-01T11:00'],
      wind_direction_10m: [180, 180],
      wind_speed_10m: [30, 30],
      temperature_2m: [11, 11],
      precipitation: [0, 1.4],
    },
  }];
  const withLocal = e.computeGpxWindBreakdownPure(
    route([{ d: 2000, b: 0, gain: 0 }]),
    [{ time: '2026-06-01T10:00', wind: { from_deg: 0, speed_kmh: 10 }, temp_c: 18, precip_mm: 0.2 }],
    1,
    { routeHourly: localHourly, kmhToBft: e.kmhToBft, degToCompass: e.gpxDegToCompass }
  );
  assert.equal(withLocal.tailKm, 2);
  assert.equal(withLocal.tailBft, 5);
  assert.equal(withLocal.quarters[0].windComp, 'Z');
  assert.equal(withLocal.quarters[0].tempC, 11);
  assert.equal(withLocal.quarters[0].rainMmH, 1.4);
  assert.equal(withLocal.quarters[0].rainMissing, false);

  const missingRain = e.computeGpxWindBreakdownPure(
    route([{ d: 2000, b: 0, gain: 0 }]),
    [{ time: '2026-06-01T10:00', wind: { from_deg: 0, speed_kmh: 15 }, temp_c: 16, precip_mm: null }],
    1,
    { rainSlots: [{ precip_mm: null }] }
  );
  assert.equal(missingRain.quarters[0].rainMmH, null);
  assert.equal(missingRain.quarters[0].rainMissing, true);
});
test('GPX (9d): gpx-route.js berekent segmenten, snelheid, hoogtemeters, klimmen, lussen, kaartpunten, windBins en afstandslimieten zelfstandig',()=>{
  // 1) Afstandslimiet gooit getypeerde GPX_TOO_LONG zonder vertaling
  assert.throws(
    () => e.computeGpxRouteCore([
      { lat: 0, lon: 0, ele: null, ts: null, newSeg: true, segIdx: 0 },
      { lat: 3, lon: 0, ele: null, ts: null, newSeg: false, segIdx: 0 },
    ]),
    err => err && err.code === 'GPX_TOO_LONG'
  );

  // 2) Multi-segment met ontbrekende hoogte, steile klim, dubbele punten en pauzes in tijdstempels
  const baseTs = Date.UTC(2026, 5, 15, 8, 0, 0);
  const pts = [];
  for (let i = 0; i <= 20; i++) {
    // Segment 0: ~2.2 km noordwaarts, klim van 40m -> 100m over i=0..10 (~1.1 km, ~5.4%), daarna hoogte-gat op i=13..15
    const ele = (i >= 13 && i <= 15) ? null : (i <= 10 ? 40 + i * 6 : 100);
    pts.push({ lat: 50.9 + i * 0.001, lon: 4.37, ele, ts: baseTs + i * 20000, newSeg: i === 0, segIdx: 0 });
  }
  // Dubbel trackpunt mag niets breken
  pts.push({ lat: 50.92, lon: 4.37, ele: 100, ts: baseTs + 21 * 20000, newSeg: false, segIdx: 0 });
  // Segment 1: nieuw segment met eigen hoogte
  for (let i = 0; i <= 5; i++) {
    pts.push({ lat: 50.93 + i * 0.001, lon: 4.38, ele: 50 + i * 2, ts: baseTs + (30 + i) * 20000, newSeg: i === 0, segIdx: 1 });
  }

  const core = e.computeGpxRouteCore(pts);
  assert.equal(core.hasElev, true);
  assert.equal(core.isLoop, false);
  assert.ok(core.totalDistKm > 2.5 && core.totalDistKm < 3.5);
  assert.ok(core.avgSpeedKmh > 15 && core.avgSpeedKmh < 30);
  assert.ok(core.climbs.length >= 1 && core.climbs[0].grad >= 4.5);
  // Profiel splitst bij zowel ontbrekende hoogte als nieuw segment (minstens 3 aparte segIdx-runs)
  const profRuns = new Set(core.profile.map(p => p.segIdx));
  assert.ok(profRuns.size >= 3, `verwacht >= 3 profielruns, kreeg ${profRuns.size}`);
  assert.equal(core.windBins, null);
  assert.equal(core.bbox.minLat, 50.9);
  assert.equal(core.bbox.maxLon, 4.38);

  // 3) Override-opties bij omkeren worden gerespecteerd (ook expliciete null)
  const overridden = e.computeGpxRouteCore(pts, { overrideAvgSpeedKmh: 24.5, overrideMovingHours: null });
  assert.equal(overridden.avgSpeedKmh, 24.5);
  assert.equal(overridden.movingHours, null);

  // 4) > 400 segmenten activeert windBins met behoud van exactSegs en totale afstand; >= 520 punten activeert mapPts-downsampling
  const manyPts = Array.from({ length: 600 }, (_, i) => ({
    lat: 50.9 + i * 0.0002,
    lon: 4.37 + (i % 2 === 0 ? 0 : 0.0001),
    ele: 20,
    ts: null,
    newSeg: i === 0,
    segIdx: 0,
  }));
  const longCore = e.computeGpxRouteCore(manyPts);
  assert.ok(Array.isArray(longCore.windBins) && longCore.windBins.length > 0);
  const binDist = longCore.windBins.reduce((s, b) => s + b.d, 0);
  assert.ok(Math.abs(binDist - longCore.totalDistM) < 1e-6);
  assert.ok(longCore.mapPts.length < manyPts.length && longCore.mapPts.length >= 260);
  assert.equal(longCore.mapPts[0].lat, manyPts[0].lat);
  assert.equal(longCore.mapPts.at(-1).lat, manyPts.at(-1).lat);
});
test('GPX (9e): encodePolyline6 en computeGpxSurfaceSampling behouden 250-puntenbudget, 12-segmentlimiet en begin-/eindpunten',()=>{
  // Eenvoudige onafhankelijke polyline6-decoder voor verificatie
  const decodePolyline6 = (str) => {
    const out = [];
    let idx = 0, lat = 0, lon = 0;
    while (idx < str.length) {
      let shift = 0, result = 0, b;
      do { b = str.charCodeAt(idx++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
      lat += (result & 1) ? ~(result >> 1) : (result >> 1);
      shift = 0; result = 0;
      do { b = str.charCodeAt(idx++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
      lon += (result & 1) ? ~(result >> 1) : (result >> 1);
      out.push([lat / 1e6, lon / 1e6]);
    }
    return out;
  };

  // 1) Positieve en negatieve coördinaten coderen exact op 1e-6 graad
  const sample = [{ lat: 50.934123, lon: 4.372456 }, { lat: -33.86882, lon: -151.209295 }];
  const decoded = decodePolyline6(e.encodePolyline6(sample));
  assert.equal(decoded.length, 2);
  assert.ok(Math.abs(decoded[0][0] - 50.934123) < 1e-6 && Math.abs(decoded[0][1] - 4.372456) < 1e-6);
  assert.ok(Math.abs(decoded[1][0] + 33.86882) < 1e-6 && Math.abs(decoded[1][1] + 151.209295) < 1e-6);

  // 2) 15 geldige segmenten (+ 1 eenpuntssegment dat genegeerd wordt) -> max 12 segmenten, surfaceTruncatedSegs=3, totaal <= 250 punten
  const multi = [];
  multi.push({ lat: 50.8, lon: 4.3, newSeg: true }); // eenpuntssegment -> wordt gefilterd
  for (let s = 0; s < 15; s++) {
    const len = s === 0 ? 400 : (s === 1 ? 2 : 30);
    for (let i = 0; i < len; i++) {
      multi.push({ lat: 50.9 + s * 0.01 + i * 0.0001, lon: 4.35 + i * 0.00005, newSeg: i === 0 });
    }
  }
  const sampled = e.computeGpxSurfaceSampling(multi);
  assert.equal(sampled.surfaceTruncatedSegs, 3);
  const segEncoded = sampled.surfacePts.split(',');
  assert.equal(segEncoded.length, 12);
  const segDecoded = segEncoded.map(decodePolyline6);
  const totalEncodedPts = segDecoded.reduce((sum, pts) => sum + pts.length, 0);
  assert.equal(totalEncodedPts, 250);
  // Elk segment heeft minstens 2 punten en behoudt exact begin- en eindpunt
  assert.equal(segDecoded[1].length, 2);
  assert.ok(segDecoded[0].length > segDecoded[2].length, 'lang segment krijgt proportioneel groter budget');
  assert.ok(Math.abs(segDecoded[0][0][0] - 50.9) < 1e-6);
  assert.ok(Math.abs(segDecoded[0].at(-1)[0] - (50.9 + 399 * 0.0001)) < 1e-6);
});
test('GPX (9f): gpx-mud.js berekent gemeenten, bodemdekking, modderankers (3..6) en modderprofiel zelfstandig',()=>{
  // 1) Dichtstbijzijnde gemeente binnen 12 km vs buiten dekkingsgebied
  const grimb = e.findNearestGpxSoilMunicipality(50.934, 4.372);
  assert.equal(grimb.name, 'Grimbergen');
  assert.equal(grimb.soil, 'zandleem');
  assert.equal(grimb.factor, 1.02);
  const aarschot = e.findNearestGpxSoilMunicipality(50.984, 4.837);
  assert.equal(aarschot.soil, 'zandgrond');
  assert.equal(aarschot.factor, 0.80);
  assert.equal(e.findNearestGpxSoilMunicipality(48.8566, 2.3522), null);

  // 2) Bodemdekking over gemengde segmenten (leem, zandleem, zandgrond en buiten Vlaams-Brabant)
  const cov = e.computeGpxSoilCoverage([
    { lat: 50.934, lon: 4.372, d: 2000 }, // Grimbergen (zandleem)
    { lat: 50.734, lon: 4.234, d: 3000 }, // Halle (leem)
    { lat: 50.984, lon: 4.837, d: 1000 }, // Aarschot (zandgrond)
    { lat: 48.856, lon: 2.352, d: 4000 }, // Parijs (buiten VB)
  ], 10000);
  assert.ok(Math.abs(cov.soilCoverage - 0.6) < 1e-9);
  assert.equal(cov.munis[0].name, 'Halle');
  assert.equal(cov.loamPct, 50);
  assert.equal(cov.sandyLoamPct, 33);
  assert.equal(cov.sandPct, 17);

  // 3) Modderankers: 3..6 segmenten afhankelijk van lengte, 4 decimalen, fallback zandleem/1.0/null buiten VB
  const shortGpx = { totalDistKm: 12, segs: [{ lat: 50.934123, lon: 4.372456, cum: 12000 }] };
  const shortAnchors = e.buildGpxMudAnchors(shortGpx);
  assert.equal(shortAnchors.length, 3);
  assert.equal(shortAnchors[0].lat, 50.9341);
  assert.equal(shortAnchors[0].lon, 4.3725);
  assert.equal(shortAnchors[0].muniName, 'Grimbergen');

  const outsideGpx = { totalDistKm: 90, segs: [{ lat: 48.8566, lon: 2.3522, cum: 90000 }] };
  const outsideAnchors = e.buildGpxMudAnchors(outsideGpx);
  assert.equal(outsideAnchors.length, 6);
  assert.equal(outsideAnchors[0].muniName, null);
  assert.equal(outsideAnchors[0].soilType, 'zandleem');
  assert.equal(outsideAnchors[0].soilFactor, 1.0);

  // 4) Modderprofiel via geïnjecteerde callback: tijdindexering, peakNote, ontbrekende data en <2 ankers
  const times = ['2026-06-15T09:00', '2026-06-15T10:00', '2026-06-15T11:00', '2026-06-15T12:00', '2026-06-15T13:00'];
  const anchors = [
    { kmStart: 0, kmEnd: 10, lat: 50.93, lon: 4.37, soilType: 'zandleem', soilFactor: 1.02, muniName: 'Grimbergen' },
    { kmStart: 10, kmEnd: 20, lat: 50.73, lon: 4.23, soilType: 'leem', soilFactor: 1.12, muniName: 'Halle' },
    { kmStart: 20, kmEnd: 30, lat: 50.98, lon: 4.83, soilType: 'zandgrond', soilFactor: 0.80, muniName: 'Aarschot' },
  ];
  const hourlyList = [
    { hourly: { time: times, tag: 'a0' } },
    { hourly: { time: times, tag: 'a1' } },
    { hourly: null }, // ontbrekende weerdata op anker 2 wordt veilig overgeslagen
  ];
  const calls = [];
  const fakeCompute = (h, idx, factor, soilType) => {
    calls.push({ tag: h.tag, idx, factor, soilType });
    const score = h.tag === 'a1' ? 42 : 20;
    return { score, color: score >= 40 ? '#facc15' : '#4ade80', rain_72h_mm: score / 10, frozen: true, thaw_mud: false };
  };
  const prof = e.computeGpxMudProfile(anchors, hourlyList, '2026-06-15T10:00', 3, fakeCompute);
  assert.equal(prof.segResults.length, 2);
  assert.equal(calls[0].idx, 2); // baseIdx=1 + round((0.5/3)*3)=1 -> 2
  assert.equal(calls[1].idx, 3); // baseIdx=1 + round((1.5/3)*3)=2 -> 3
  assert.equal(prof.worstSeg.muniName, 'Halle');
  assert.equal(prof.worstSeg.frozen, true);   // score 42 >= 35
  assert.equal(prof.segResults[0].frozen, false); // score 20 < 35
  assert.equal(prof.minScore, 20);
  assert.equal(prof.showPeakNote, true); // 42 - 20 = 22 >= 12
  assert.equal(e.computeGpxMudProfile(anchors.slice(0, 1), hourlyList, '2026-06-15T10:00', 2, fakeCompute), null);
  assert.equal(e.computeGpxMudProfile(anchors, hourlyList, '2026-06-15T10:00', 2, null), null);
});
