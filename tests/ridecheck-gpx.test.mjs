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
