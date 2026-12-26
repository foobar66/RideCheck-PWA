// Anders dan de bestaande upstream-tests komt hier de HTTP-header wél meteen.
// De body blijft hangen. Test offline op de echte Worker-endpoints (Node >=22.18).
import test from "node:test";
import assert from "node:assert/strict";
import { VALID_POLY, apiRequest, mockBindings } from "./_worker-fixtures.mjs";
const worker=(await import("../src/index.ts")).default;
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function setup(t,fetch) {
  const calls=[],writes=[],pending=[];
  t.mock.method(globalThis,"fetch",async(url,init)=>{calls.push({url,init});return fetch(url,init)});
  t.mock.method(console,"warn",()=>{});
  const original=Object.getOwnPropertyDescriptor(globalThis,"caches");
  Object.defineProperty(globalThis,"caches",{configurable:true,value:{default:{
    match:async()=>undefined,put:async(...a)=>{writes.push(a)}
  }}});
  t.after(()=>original ? Object.defineProperty(globalThis,"caches",original) : delete globalThis.caches);
  const call=path=>worker.fetch(apiRequest("https://ridecheck.test", path),
    {...mockBindings(),ASSETS:{fetch:async()=>new Response("asset")}}, {waitUntil:p=>pending.push(p)});
  return {calls,writes,call,flush:()=>Promise.all(pending)};
}
for(const [path,ms,status,bodyMethod] of [
  ["/api/buienradar?lat=50.9&lon=4.3",6000,200,"text"],
  ["/api/reverse?lat=50.9&lon=4.3",8000,200,"json"],
  ["/api/kmi-obs?lat=50.8&lon=4.36",6500,200,"json"],
  [{ poly: VALID_POLY },12000,502,"json"]
]){
  test(`body-timeout: ${(typeof path === "string" ? path.split("?")[0] : "/api/surface")} breekt hangende ${bodyMethod} af na ${ms} ms`,async t=>{
    t.mock.timers.enable({apis:["setTimeout"]});
    let reading=false, finish;
    const s=setup(t,async(_url,{signal})=>new Response(new ReadableStream({
      pull(controller) {
        reading=true;
        return new Promise(resolve => {
          finish=()=>{try{controller.error(new Error("cleanup"));}catch{} resolve();};
          signal.addEventListener("abort",()=>{controller.error(new DOMException("Aborted","AbortError"));resolve();},{once:true});
        });
      }
    })));
    const response=s.call(path);
    try {
      for(let i=0;i<100 && !reading;i++) await tick();
      assert.equal(reading,true);
      assert.equal(s.calls.length,1);
      t.mock.timers.tick(ms-1);
      assert.equal(s.calls[0].init.signal.aborted,false);
      t.mock.timers.tick(1);
      assert.equal(s.calls[0].init.signal.aborted,true,"timeout moet ook tijdens body-lezen actief zijn");
      assert.equal((await response).status,status);
      await s.flush();assert.equal(s.writes.length,0,"foutresponse niet cachen");
    } finally { finish?.(); await response; }
  });
}
test("coördinaten: spaties, tab en newline worden op alle endpoints geweigerd vóór upstream",async t=>{
  const s=setup(t,async()=>{throw new Error("Onverwachte upstream-call")});
  for(const endpoint of ["buienradar","reverse","kmi-obs","pois"]){
    for(const blank of [" ","\t"," \n "]) {
      for(const [lat,lon] of [[blank,"4"],["50",blank]]){
        const q=new URLSearchParams({lat,lon});
        const r=await s.call(`/api/${endpoint}?${q}`);
        assert.equal(r.status,400,`${endpoint}?${q}`);
      }
    }
  }
  assert.equal(s.calls.length,0);assert.equal(s.writes.length,0);
});
test("coördinaten: witruimte rondom geldige getallen blijft toegestaan",async t=>{
  const s=setup(t,async()=>new Response(JSON.stringify({name:"Test"}),{status:200}));
  const r=await s.call("/api/reverse?"+new URLSearchParams({lat:" 50.9 ",lon:" 4.3 "}));
  assert.equal(r.status,200);assert.equal(s.calls.length,1);
  assert.equal((await r.json()).name,"Test");
});
