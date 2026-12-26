import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {loadAppRuntime} from "./_ridecheck-runtime-regression.mjs";
const todo={};
for(const lang of ["fr","de","es"]){
  test(`i18n ${lang}: nieuwe waarschuwingen vallen niet terug op Engels`,todo,()=>{
    const app=loadAppRuntime();
    const dict=JSON.parse(readFileSync(new URL(`../public/i18n/${lang}.json`,import.meta.url),"utf8"));
    app.set("lang",lang);
    app.set("activeDict",dict);
    app.ctx.__dict=dict;
    app.run("activePatterns=__dict.patterns.map(([s,r])=>[new RegExp(s),r])");
    const cases=[
      "Thunderstorm expected — unsafe to ride",
      "Freezing rain/ice expected — hazardous roads",
      "Insufficient data to evaluate your weather limits",
      "No suitable daylight ride window for this route",
      "Incomplete precipitation forecast"
    ];
    const missing=[];
    for(const en of cases){
      app.ctx.__en=en;
      if(app.run('tr("",__en)')===en) missing.push(en);
    }
    assert.deepEqual(missing,[],"Ontbrekende waarschuwingvertalingen");
  });
}
