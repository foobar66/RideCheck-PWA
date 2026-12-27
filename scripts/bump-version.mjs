#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = resolve(root, "public");
const swPath = resolve(publicDir, "sw.js");
const htmlPath = resolve(publicDir, "index.html");
const privateRoot = resolve(root, "..");
const privateSwPath = resolve(privateRoot, "sw.js");

const syncOnly = process.argv.includes("--sync-hashes");

let sw = readFileSync(swPath, "utf8");
let html = readFileSync(htmlPath, "utf8");

const swMatch = sw.match(/const CACHE_NAME = "ridecheck-public-v(\d+)";/);
const htmlMatch = html.match(/<small class="brand-version">v(\d+)<\/small>/);

if (!swMatch || !htmlMatch) {
  console.error("Could not find version strings in public/sw.js or public/index.html");
  process.exit(1);
}

const current = Math.max(Number(swMatch[1]), Number(htmlMatch[1]));
const next = syncOnly ? current : current + 1;
const appVersion = `v${next}`;

// Compute SHA-256 hashes for every static asset declared in public/sw.js
const assetsBlock = sw.match(/const STATIC_ASSETS = \[([\s\S]*?)\];/);
if (!assetsBlock) {
  console.error("Could not find STATIC_ASSETS in public/sw.js");
  process.exit(1);
}
const assetPaths = [...assetsBlock[1].matchAll(/"([^"]+)"/g)].map(m => m[1]);
const hashes = {};
for (const assetPath of assetPaths) {
  const cleanRel = assetPath.split("?")[0].replace(/^\/+/, "");
  if (!cleanRel || cleanRel === "index.html") continue;
  const fullPath = resolve(publicDir, cleanRel);
  if (!existsSync(fullPath)) {
    console.error(`Static asset missing on disk: ${assetPath} (${fullPath})`);
    process.exit(1);
  }
  const digest = createHash("sha256").update(readFileSync(fullPath)).digest("hex");
  hashes[assetPath] = digest;
}

const hashesLiteral = JSON.stringify(hashes, null, 2);

function updateSwManifest(source, { cacheNameLine } = {}) {
  let out = source;
  if (cacheNameLine) {
    out = out.replace(/const CACHE_NAME = "[^"]+";/, cacheNameLine);
  }
  if (/const APP_VERSION = "[^"]+";/.test(out)) {
    out = out.replace(/const APP_VERSION = "[^"]+";/, `const APP_VERSION = "${appVersion}";`);
  }
  if (/const ASSET_HASHES = \{[\s\S]*?\};/.test(out)) {
    out = out.replace(/const ASSET_HASHES = \{[\s\S]*?\};/, `const ASSET_HASHES = ${hashesLiteral};`);
  }
  return out;
}

function readGitHeadPrivateCacheVer() {
  try {
    const headSrc = execFileSync("git", ["-C", privateRoot, "show", "HEAD:sw.js"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    const m = headSrc.match(/const CACHE_NAME = "ridecheck-v(\d+)";/);
    return m ? Number(m[1]) : null;
  } catch {
    return null;
  }
}

sw = updateSwManifest(sw, {
  cacheNameLine: `const CACHE_NAME = "ridecheck-public-${appVersion}";`,
});
html = html.replace(
  /<small class="brand-version">v\d+<\/small>/,
  `<small class="brand-version">${appVersion}</small>`
);

writeFileSync(swPath, sw, "utf8");
writeFileSync(htmlPath, html, "utf8");

let privBumpMsg = "";
if (existsSync(privateSwPath)) {
  const privSw = readFileSync(privateSwPath, "utf8");
  let updatedPrivSw = updateSwManifest(privSw);
  const privCurMatch = updatedPrivSw.match(/const CACHE_NAME = "ridecheck-v(\d+)";/);
  if (privCurMatch) {
    const privCur = Number(privCurMatch[1]);
    const privHead = readGitHeadPrivateCacheVer();
    const manifestChanged = updatedPrivSw !== privSw;
    // Waarborg dat elke gewijzigde private release altijd een unieke CACHE_NAME krijgt
    // (ook bij handmatige publieke versie-bump + --sync-hashes).
    const needsUniquePrivBump =
      (!syncOnly && (privHead === null || privCur <= privHead)) ||
      (syncOnly && manifestChanged && privHead !== null && privCur <= privHead);
    if (needsUniquePrivBump) {
      const privNext = Math.max(privCur, privHead ?? privCur) + 1;
      updatedPrivSw = updatedPrivSw.replace(
        /const CACHE_NAME = "ridecheck-v\d+";/,
        `const CACHE_NAME = "ridecheck-v${privNext}";`
      );
      privBumpMsg = ` | private sw.js: ridecheck-v${privCur} -> ridecheck-v${privNext}`;
    }
  }
  if (updatedPrivSw !== privSw) {
    writeFileSync(privateSwPath, updatedPrivSw, "utf8");
  }
}

if (syncOnly) {
  console.log(`Synced SW asset hashes for ${appVersion} (${Object.keys(hashes).length} assets)${privBumpMsg}`);
} else {
  console.log(`Bumped PWA version: v${current} -> ${appVersion} (${Object.keys(hashes).length} hashed assets)${privBumpMsg}`);
}
