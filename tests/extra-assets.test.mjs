import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const file = (path) => new URL(`../public/${path}`, import.meta.url);
const json = (path) => JSON.parse(readFileSync(file(path), "utf8"));

const keys = (value, prefix = "") =>
  value && typeof value === "object" && !Array.isArray(value)
    ? Object.entries(value).flatMap(([k, v]) => keys(v, `${prefix}/${k}`))
    : [prefix];

test("i18n: fr, de en es hebben dezelfde sleutels", () => {
  const reference = keys(json("i18n/fr.json")).sort();
  for (const lang of ["de", "es"]) {
    assert.deepEqual(keys(json(`i18n/${lang}.json`)).sort(), reference, lang);
  }
});

test("i18n: patronen zijn geldige regexen met kloppende $-verwijzingen", () => {
  for (const lang of ["fr", "de", "es"]) {
    for (const [source, replacement] of json(`i18n/${lang}.json`).patterns) {
      const groups = new RegExp(`${source}|`).exec("").length - 1;
      for (const [, n] of replacement.matchAll(/\$(\d)/g)) {
        assert.ok(Number(n) >= 1 && Number(n) <= groups, `${lang}: ${source} → $${n}`);
      }
    }
  }
});

test("service worker: gecachte bestanden bestaan", () => {
  const sw = readFileSync(file("sw.js"), "utf8");
  const list = sw.match(/STATIC_ASSETS = \[([\s\S]*?)\]/)[1];
  const assets = [...list.matchAll(/"\/([^"]*)"/g)].map((m) => m[1]);
  assert.ok(assets.length > 5);
  // Iconen zijn binair en worden hier niet gecontroleerd.
  for (const a of assets.filter((a) => a && !a.endsWith(".png"))) {
    assert.ok(existsSync(file(a.split("?")[0])), a);
  }
});

test("het publieke versielabel komt overeen met de service-workercache", () => {
  const html = readFileSync(file("index.html"), "utf8");
  const sw = readFileSync(file("sw.js"), "utf8");
  const label = html.match(/<small class="brand-version">(v\d+)<\/small>/);
  const cache = sw.match(/const CACHE_NAME = "ridecheck-public-(v\d+)"/);
  assert.ok(label, "versielabel ontbreekt");
  assert.ok(cache, "publieke cacheversie ontbreekt");
  assert.equal(label[1], cache[1]);
});

test("manifest: verplichte PWA-velden", () => {
  const m = json("manifest.json");
  assert.equal(m.start_url, "/");
  assert.equal(m.display, "standalone");
  assert.deepEqual(m.icons.map((i) => i.sizes), ["192x192", "512x512"]);
});
