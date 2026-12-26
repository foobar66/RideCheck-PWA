#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const swPath = resolve(root, "public/sw.js");
const htmlPath = resolve(root, "public/index.html");

const sw = readFileSync(swPath, "utf8");
const html = readFileSync(htmlPath, "utf8");

const swMatch = sw.match(/const CACHE_NAME = "ridecheck-public-v(\d+)";/);
const htmlMatch = html.match(/<small class="brand-version">v(\d+)<\/small>/);

if (!swMatch || !htmlMatch) {
  console.error("Could not find version strings in public/sw.js or public/index.html");
  process.exit(1);
}

const current = Math.max(Number(swMatch[1]), Number(htmlMatch[1]));
const next = current + 1;

writeFileSync(
  swPath,
  sw.replace(/const CACHE_NAME = "ridecheck-public-v\d+";/, `const CACHE_NAME = "ridecheck-public-v${next}";`),
  "utf8"
);
writeFileSync(
  htmlPath,
  html.replace(/<small class="brand-version">v\d+<\/small>/, `<small class="brand-version">v${next}</small>`),
  "utf8"
);

console.log(`Bumped PWA version: v${current} -> v${next}`);
