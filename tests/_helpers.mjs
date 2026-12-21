import fs from "node:fs";
import path from "node:path";

export function extractScriptTags(html) {
  const lower = html.toLowerCase();
  const tags = [];
  let pos = 0;
  while (true) {
    const open = lower.indexOf("<script", pos);
    if (open === -1) break;
    const nextChar = lower[open + 7];
    if (nextChar && !/[\s>/]/.test(nextChar)) {
      pos = open + 7;
      continue;
    }
    const openEnd = html.indexOf(">", open + 7);
    if (openEnd === -1) break;
    const close = lower.indexOf("</script", openEnd + 1);
    if (close === -1) break;
    const closeEnd = html.indexOf(">", close + 8);
    if (closeEnd === -1) break;
    tags.push({
      attrs: html.slice(open + 7, openEnd),
      body: html.slice(openEnd + 1, close),
    });
    pos = closeEnd + 1;
  }
  return tags;
}

export function loadFrontendScripts(htmlPath) {
  const html = fs.readFileSync(htmlPath, "utf8");
  const baseDir = path.dirname(htmlPath);
  return extractScriptTags(html)
    .map(({ attrs, body }) => {
      const srcMatch = attrs.match(/\bsrc="(\/[^"]+)"/i);
      if (srcMatch) return fs.readFileSync(path.join(baseDir, srcMatch[1].slice(1)), "utf8");
      return body;
    })
    .filter((s) => s.trim().length > 0);
}
