import test from "node:test";
import assert from "node:assert/strict";
import { loadAppRuntime } from "./_ridecheck-runtime-regression.mjs";

test("Slimme ritplanner (10g): renderPlannerControlsHtml en renderPlannerEmptyHtml renderen NL/EN en actieve knoppen", () => {
  const res = loadAppRuntime().run(`
    const depsNl = { tr: (nl) => nl };
    const depsEn = { tr: (_nl, en) => en };

    const ctrlNl = renderPlannerControlsHtml(
      { plannerType: "offroad", plannerDur: 3, plannerWhen: "weekend", hUnit: "u" },
      depsNl
    );
    const ctrlEn = renderPlannerControlsHtml(
      { plannerType: "best", plannerDur: 6, plannerWhen: "week", hUnit: "h" },
      depsEn
    );
    const emptyPadded = renderPlannerEmptyHtml("Geen ritvenster gevonden.");
    const emptyUnpadded = renderPlannerEmptyHtml("No forecast data available.", { padded: false });

    ({ ctrlNl, ctrlEn, emptyPadded, emptyUnpadded });
  `);

  assert.ok(res.ctrlNl.includes('class="planner-pill active" data-ptype="offroad">🌲 Offroad / Gravel</button>'));
  assert.ok(res.ctrlNl.includes('class="planner-pill " data-ptype="onroad">🛣️ Onroad / Weg</button>'));
  assert.ok(res.ctrlNl.includes('class="planner-pill active" data-pdur="3">3u</button>'));
  assert.ok(res.ctrlNl.includes('class="planner-pill active" data-pwhen="weekend">Weekend</button>'));
  assert.equal((res.ctrlNl.match(/data-pdur="/g) || []).length, 8);

  assert.ok(res.ctrlEn.includes('class="planner-pill active" data-ptype="best">✨ Best choice</button>'));
  assert.ok(res.ctrlEn.includes('class="planner-pill active" data-pdur="6">6h</button>'));
  assert.ok(res.ctrlEn.includes('class="planner-pill active" data-pwhen="week">5 days</button>'));

  assert.equal(res.emptyPadded, '<p class="modal-note" style="padding:0.4rem 0;">Geen ritvenster gevonden.</p>');
  assert.equal(res.emptyUnpadded, '<p class="modal-note">No forecast data available.</p>');
});

test("Slimme ritplanner (10g): renderPlannerResultsHtml verwerkt 1 optie, meerdere opties, =/≠-tags, is-best, ontbrekende data, noodweer en escaping", () => {
  const res = loadAppRuntime().run(`
    const depsNl = { tr: (nl) => nl, scoreColor, escapeHtml };
    const depsEn = { tr: (_nl, en) => en, scoreColor, escapeHtml };

    const singleOpt = [{
      opt: {
        startIdx: 4, startHm: "10:00", endHm: "12:00", effMode: "onroad", primaryScore: 92,
        weather: { icon: "☀️" }, rainComplete: true, rainTotal: 0, routeMatch: null
      },
      idx: 0, dayLbl: "za 13 jun", modeIcon: "🛣️", modeLbl: "Onroad",
      tempStr: "18.0–20.0°C", rainStr: "0.0 mm", bft: 2, windSpd: 10, windDir: "ZW",
      surfKey: "asphalt:dry", surfHtml: "🛣️ <strong>Droog</strong>", surfNum: 0,
      hasThunder: false, hasFreezing: false, tempAvg: 19, routeKey: ""
    }];
    const htmlSingle = renderPlannerResultsHtml(
      { prepared: singleOpt, adviceText: "Toprit vandaag", kmhUnit: "km/u" },
      depsNl
    );

    const multiOpts = [
      {
        opt: {
          startIdx: 2, startHm: "09:00", endHm: "11:00", effMode: "offroad", primaryScore: 86,
          weather: { icon: "⛅" }, rainComplete: true, rainTotal: 0,
          routeMatch: { route: { name: "Bos & <Heide>", distance_km: 42 } }
        },
        idx: 0, dayLbl: "zo <14>", modeIcon: "🌲", modeLbl: "Offroad",
        tempStr: "14.0–16.0°C", rainStr: "0.0 mm", bft: 3, windSpd: 14, windDir: "W",
        surfKey: "mud:12", surfHtml: "🟤 Modder: <strong>12/100</strong>", surfNum: 12,
        hasThunder: true, hasFreezing: true, tempAvg: 15, routeKey: "Bos & <Heide>|42"
      },
      {
        opt: {
          startIdx: 8, startHm: "15:00", endHm: "17:00", effMode: "offroad", primaryScore: 72,
          weather: { icon: "🌧️" }, rainComplete: false, rainTotal: 0.6,
          routeMatch: null
        },
        idx: 1, dayLbl: "ma 15", modeIcon: "🌲", modeLbl: "Offroad",
        tempStr: "—", rainStr: "0.6+ mm", bft: 3, windSpd: 14, windDir: "W",
        surfKey: "mud:28", surfHtml: "🟤 Modder: <strong>28/100</strong>", surfNum: 28,
        hasThunder: false, hasFreezing: true, tempAvg: null, routeKey: ""
      }
    ];
    const htmlMultiNl = renderPlannerResultsHtml(
      { prepared: multiOpts, adviceText: "Kies <optie 1> & vertrek vroeg", kmhUnit: "km/u" },
      depsNl
    );
    const htmlMultiEn = renderPlannerResultsHtml(
      { prepared: multiOpts, adviceText: "Pick option 1", kmhUnit: "km/h" },
      depsEn
    );

    ({ htmlSingle, htmlMultiNl, htmlMultiEn });
  `);

  // Enkele optie: geen legenda, geen =/≠ tags, geen is-best, geen Routerij
  assert.ok(res.htmlSingle.includes('class="planner-cmp-table cols-1"'));
  assert.ok(!res.htmlSingle.includes("planner-cmp-legend"));
  assert.ok(!res.htmlSingle.includes("planner-cmp-tag"));
  assert.ok(!res.htmlSingle.includes("is-best"));
  assert.ok(!res.htmlSingle.includes(">Route<"));
  assert.ok(res.htmlSingle.includes('data-plan-idx="4"'));
  assert.ok(res.htmlSingle.includes("🏆 Beste optie"));

  // Meerdere opties: cols-2, legenda, = en ≠, is-best op juiste cellen
  assert.ok(res.htmlMultiNl.includes('class="planner-cmp-table cols-2"'));
  assert.ok(res.htmlMultiNl.includes("planner-cmp-legend"));
  assert.ok(res.htmlMultiNl.includes('class="planner-col-btn is-top" data-plan-idx="2"'));
  assert.ok(res.htmlMultiNl.includes('class="planner-col-btn " data-plan-idx="8"'));
  assert.ok(res.htmlMultiNl.includes("Optie #2"));

  // Wind is identiek tussen beide opties -> is-same met "=" en geen is-best
  assert.match(res.htmlMultiNl, /<tr class="is-same">[\s\S]*?<span class="planner-cmp-tag same"[^>]*>=<\/span>Wind<\/td>/);
  // Score, Neerslag en Ondergrond verschillen -> is-diff met "≠" en is-best voor optie 1
  assert.match(res.htmlMultiNl, /<tr class="is-diff">[\s\S]*?<span class="planner-cmp-tag diff"[^>]*>≠<\/span>Score<\/td>\s*<td class="is-best">/);
  assert.match(res.htmlMultiNl, /<tr class="is-diff">[\s\S]*?<span class="planner-cmp-tag diff"[^>]*>≠<\/span>Neerslag<\/td>\s*<td class="is-best">/);
  assert.match(res.htmlMultiNl, /<tr class="is-diff">[\s\S]*?<span class="planner-cmp-tag diff"[^>]*>≠<\/span>Ondergrond<\/td>\s*<td class="is-best">/);

  // Temperatuur heeft slechts 1 eindige tempAvg (tweede is null) -> geen is-best highlighting
  const tempRowMatch = res.htmlMultiNl.match(/<tr class="is-diff">(?:(?!<\/tr>)[\s\S])*?Temperatuur<\/td>[\s\S]*?<\/tr>/);
  assert.ok(tempRowMatch, "Temperatuurrij moet aanwezig zijn");
  assert.ok(!tempRowMatch[0].includes('class="is-best"'), "Geen is-best wanneer minder dan 2 opties een temperatuur hebben");
  assert.ok(tempRowMatch[0].includes("<strong>—</strong>"));

  // Onvolledige neerslagtooltip in NL en EN
  assert.ok(res.htmlMultiNl.includes('title="Neerslagvoorspelling onvolledig"'));
  assert.ok(res.htmlMultiEn.includes('title="Incomplete precipitation forecast"'));
  assert.ok(res.htmlMultiEn.includes("14 km/h"));

  // Noodweerwaarschuwingen: onweer heeft voorrang op ijzel bij optie 1; optie 2 toont ijzel
  assert.ok(res.htmlMultiNl.includes("⛈️ Onweer verwacht — niet veilig om te fietsen"));
  assert.ok(res.htmlMultiNl.includes("🧊 Aanvriezende regen/ijzel verwacht — gevaarlijk glad"));
  assert.ok(res.htmlMultiEn.includes("⛈️ Thunderstorm expected — unsafe to ride"));
  assert.ok(res.htmlMultiEn.includes("🧊 Freezing rain/ice expected — hazardous roads"));

  // Route-rij + HTML-escaping
  assert.ok(res.htmlMultiNl.includes("Bos &amp; &lt;Heide&gt;"));
  assert.ok(res.htmlMultiNl.includes("zo &lt;14&gt; 09:00–11:00"));
  assert.ok(res.htmlMultiNl.includes("🏆 Kies &lt;optie 1&gt; &amp; vertrek vroeg"));
});

test("Slimme ritplanner (10g): renderPlannerModal verwerkt keuze van kolom en herstelt filterknoppen", () => {
  const app = loadAppRuntime();
  const res = app.run(`
    const dateStr = "2099-06-15";
    const mkSlot = (h, rain = 0, wind = 10) => ({
      time: dateStr + "T" + String(h).padStart(2, "0") + ":00",
      temp_c: 18,
      feels_like_c: 18,
      humidity_pct: 60,
      precip_mm: rain,
      precip_prob_pct: rain > 0 ? 60 : 5,
      solar_wm2: 450,
      visibility_m: 15000,
      wmo: rain > 0 ? 61 : 1,
      weather: { icon: rain > 0 ? "🌧️" : "☀️", label: rain > 0 ? "Regen" : "Zonnig" },
      wind: { speed_kmh: wind, gusts_kmh: wind + 5, bft: 2, deg: 220, compass: "ZW" },
      mud: { score: 8, soil_type: "leem" },
      ride_score: 90,
      onroad_score: 92
    });
    const slots = [];
    for (let h = 8; h <= 18; h++) slots.push(mkSlot(h, h >= 14 ? 0.8 : 0, h >= 14 ? 22 : 10));

    appData = {
      default_location: "grimbergen",
      locations: {
        grimbergen: {
          name: "Grimbergen",
          lat: 50.934,
          lon: 4.372,
          timezone: "Europe/Brussels",
          sunrise: "05:30",
          sunset: "21:55",
          daily_sun: { [dateStr]: { sunrise: "05:30", sunset: "21:55" } },
          slots
        }
      }
    };
    selectedLoc = "grimbergen";
    plannerType = "best";
    plannerDur = 2;
    plannerWhen = "week";
    selectedSlotIdx = 0;

    // Simuleer echte knoppen op plannerControls en plannerResults (inclusief focus-herstel en kolomselectie)
    const resEl = document.getElementById("plannerResults");
    const ctrlEl = document.getElementById("plannerControls");
    const modalEl = document.getElementById("plannerModal");
    modalEl.classList.add("open");

    const focusLog = [];
    const makeBtnMap = (el, attrName, datasetKey) => {
      const btns = [];
      const re = new RegExp(attrName + '="([^"]+)"', "g");
      let m;
      while ((m = re.exec(el.innerHTML))) {
        const val = m[1];
        const handlers = [];
        btns.push({
          dataset: { [datasetKey]: val },
          addEventListener(ev, fn) { if (ev === "click") handlers.push(fn); },
          click() { handlers.forEach(fn => fn()); },
          focus() { focusLog.push(attrName + "=" + val); }
        });
      }
      return btns;
    };

    let lastCtrlHtml = null;
    let lastResHtml = null;
    let ctrlButtons = {};
    let resButtons = [];
    const ensureCtrlButtons = () => {
      if (ctrlEl.innerHTML !== lastCtrlHtml) {
        lastCtrlHtml = ctrlEl.innerHTML;
        ctrlButtons = {
          "[data-ptype]": makeBtnMap(ctrlEl, "data-ptype", "ptype"),
          "[data-pdur]": makeBtnMap(ctrlEl, "data-pdur", "pdur"),
          "[data-pwhen]": makeBtnMap(ctrlEl, "data-pwhen", "pwhen")
        };
      }
    };
    const ensureResButtons = () => {
      if (resEl.innerHTML !== lastResHtml) {
        lastResHtml = resEl.innerHTML;
        resButtons = makeBtnMap(resEl, "data-plan-idx", "planIdx");
      }
    };

    ctrlEl.querySelectorAll = (sel) => {
      ensureCtrlButtons();
      return ctrlButtons[sel] || [];
    };
    ctrlEl.querySelector = (sel) => {
      ensureCtrlButtons();
      const m = sel.match(/^\\[(data-p\\w+)="([^"]+)"\\]$/);
      if (!m) return null;
      const list = ctrlButtons["[" + m[1] + "]"] || [];
      const key = m[1].replace("data-", "");
      return list.find(b => b.dataset[key] === m[2]) || null;
    };
    resEl.querySelectorAll = (sel) => {
      ensureResButtons();
      return sel === "[data-plan-idx]" ? resButtons : [];
    };

    renderPlannerModal();
    const renderedCtrl = ctrlEl.innerHTML;
    const renderedRes = resEl.innerHTML;
    const initialPlanIdxs = resButtons.map(b => Number(b.dataset.planIdx));

    // Klik op type=onroad, duur=3, periode=week
    ctrlButtons["[data-ptype]"].find(b => b.dataset.ptype === "onroad").click();
    ctrlButtons["[data-pdur]"].find(b => b.dataset.pdur === "3").click();
    const afterFilterType = plannerType;
    const afterFilterDur = plannerDur;

    // Klik op tweede optie (of eerste) in plannerResults
    const chosenBtn = resButtons[resButtons.length - 1];
    const chosenIdx = Number(chosenBtn.dataset.planIdx);
    chosenBtn.click();

    ({
      renderedCtrl,
      renderedRes,
      initialPlanIdxs,
      afterFilterType,
      afterFilterDur,
      chosenIdx,
      selectedSlotIdx,
      rideHours,
      storedDur: localStorage.getItem(DURATION_KEY),
      modalStillOpen: modalEl.classList.contains("open"),
      focusLog
    });
  `);

  assert.ok(res.renderedCtrl.includes('data-ptype="best"'));
  assert.ok(res.renderedCtrl.includes('data-pdur="2"'));
  assert.ok(res.renderedCtrl.includes('data-pwhen="week"'));
  assert.ok(res.renderedRes.includes("planner-cmp-table"));
  assert.ok(res.initialPlanIdxs.length >= 2, "Moet meerdere data-plan-idx knoppen renderen");
  assert.equal(res.afterFilterType, "onroad");
  assert.equal(res.afterFilterDur, 3);
  assert.equal(res.selectedSlotIdx, res.chosenIdx);
  assert.equal(res.rideHours, 3);
  assert.equal(res.storedDur, "3");
  assert.equal(res.modalStillOpen, false);
  assert.deepEqual(Array.from(res.focusLog), ["data-ptype=onroad", "data-pdur=3"]);
});
