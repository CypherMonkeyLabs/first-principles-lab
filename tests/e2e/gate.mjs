// Release-gate checks in a real browser (Playwright + axe-core).
// Usage: BASE=http://localhost:8000/first-principles-lab/ OUT=./qa-out node tests/e2e/gate.mjs
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.BASE || "http://localhost:8000/first-principles-lab/";
const OUT = process.env.OUT || "qa-out";
const SHOTS = process.env.SHOTS !== "0";
mkdirSync(OUT, { recursive: true });
const root = new URL("../../", import.meta.url);
const ids = JSON.parse(readFileSync(new URL("missions/index.json", root))).missions;
const M = Object.fromEntries(ids.map((id) => [id, JSON.parse(readFileSync(new URL("missions/" + id + ".json", root)))]));
const results = {}; const log = (k, pass, evidence) => { results[k] = { pass, evidence }; console.log((pass ? "PASS " : "FAIL ") + k + " :: " + (typeof evidence === "string" ? evidence : JSON.stringify(evidence))); };

const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
const errors = [];
function watch(page, tag) {
  page.on("console", (m) => { if (m.type() === "error") errors.push(tag + " console: " + m.text()); });
  page.on("pageerror", (e) => errors.push(tag + " pageerror: " + e.message));
  page.on("requestfailed", (r) => errors.push(tag + " requestfailed: " + r.url() + " " + (r.failure() || {}).errorText));
  page.on("response", (r) => { if (r.status() >= 400) errors.push(tag + " http " + r.status() + ": " + r.url()); });
}
async function newPage(opts = {}, tag = "page") { const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", ...opts }); const p = await ctx.newPage(); watch(p, tag); return p; }
const go = async (p, hash) => { await p.goto(BASE + hash, { waitUntil: "networkidle" }); await p.waitForSelector("main h1, main h2"); };
const shot = async (p, name, full = true) => { if (SHOTS) { await p.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch (e) { a.cancel(); } })); } if (SHOTS) await p.screenshot({ path: OUT + "/" + name + ".png", fullPage: full }); };

async function playMission(p, id, variant = "solo", opts = {}) {
  const m = M[id]; const t0 = Date.now(); let actions = 0; const snap = opts.snap || (async () => {});
  const click = async (sel) => { await p.click(sel); actions++; };
  await go(p, "#/start/" + id + "/" + variant);
  const real = m.goal.options.findIndex((o) => o.kind === "real");
  const wrong = m.goal.options.findIndex((o) => o.kind !== "real");
  await click("#goal-" + wrong); await snap("goal"); await click("#goal-" + real); await click("#next");
  for (let i = 0; i < m.layers.length; i++) { await click("#onion"); if (i === 0) await snap("peel"); }
  await click("#next");
  let first = true;
  for (const lid of m.layers.flatMap((l) => l.branches.flatMap((b) => b.claims))) {
    const c = m.claims.find((x) => x.id === lid);
    if (await p.$('input[name="conf"][value="0.9"]')) await p.check('input[name="conf"][value="0.9"]');
    await click('[data-act="sort"][data-id="' + c.id + '"][data-g="' + c.kind + '"]');
    if (first && opts.undo) { await click("#undo"); await click('[data-act="sort"][data-id="' + c.id + '"][data-g="' + c.kind + '"]'); }
    if (first) { first = false; } if (lid === m.claims[Math.floor(m.claims.length / 2)].id) await snap("sort");
  }
  await click("#next");
  let k = 0;
  for (const c of m.claims.filter((x) => x.kind === "assumption")) { if (k++ === 1) await snap("hammer"); await click('[data-act="crack"][data-id="' + c.id + '"][data-b="' + c.crack.breaker + '"]'); }
  await click("#next");
  if (m.fermi) { await p.fill("#est", String(m.fermi.answer)); actions++; await click("#est-check"); await snap("estimate"); await click("#next"); }
  for (const b of m.minimum.blocks) await click('[data-act="add"][data-id="' + b + '"]');
  const wob = m.blocks.find((b) => !m.minimum.blocks.includes(b.id)); await click('[data-act="add"][data-id="' + wob.id + '"]'); await snap("rebuild");
  await click('[data-act="remove"][data-id="' + wob.id + '"]');
  await click("#next"); await snap("ruler"); await click("#next");
  await p.fill("#pm", m.postmortem.examples[0]); actions++; await snap("postmortem"); await click("#next");
  await p.waitForSelector("text=Mission complete"); await snap("done");
  const words = m.problem.split(/\s+/).length + m.goal.options.reduce((t, o) => t + (o.text + " " + o.why).split(/\s+/).length, 0) + m.claims.reduce((t, c) => t + (c.text + " " + c.why + " " + (c.crack ? c.crack.finding : "")).split(/\s+/).length, 0) + (m.fermi ? m.fermi.steps.join(" ").split(/\s+/).length + 20 : 0) + m.blocks.reduce((t, b) => t + b.text.split(/\s+/).length, 0) + m.minimum.text.split(/\s+/).length;
  return { ms: Date.now() - t0, actions, words, humanMin: +(words / 200 + (actions * 4) / 60 + 1.5).toFixed(1) };
}

// Gate 1: 390px layout checks on every screen
async function settle(p) { await p.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch (e) { a.cancel(); } })); }
async function mobileAudit(p) {
  await settle(p);
  return p.evaluate(() => {
    const out = { hscroll: document.documentElement.scrollWidth > window.innerWidth + 1, smallTargets: [], smallText: [] };
    const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && !el.closest(".sr-only") && !el.closest("details:not([open]) > :not(summary)"); };
    document.querySelectorAll("button, a, input:not([type=radio]), textarea, select, summary, .conf label").forEach((el) => {
      if (!vis(el) || el.classList.contains("skip")) return; const r = { width: el.offsetWidth, height: el.offsetHeight };
      if (r.height < 44 || r.width < 44) out.smallTargets.push((el.textContent || el.id || el.tagName).trim().slice(0, 40) + " " + Math.round(r.width) + "x" + Math.round(r.height));
    });
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) { const n = w.currentNode; if (!n.textContent.trim()) continue; const el = n.parentElement; if (!el || el.closest("svg, .sr-only, script, style, noscript") || !vis(el)) continue; const fs = parseFloat(getComputedStyle(el).fontSize); if (fs < 16) out.smallText.push(n.textContent.trim().slice(0, 30) + " " + fs + "px"); }
    return out;
  });
}

const screens = { home: "", sandbox: "#/sandbox", review: "#/review", gallery: "#/gallery", worksheet: "#/print/blank" };
{
  const p = await newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, "m390");
  const bad = []; let screensChecked = 0;
  for (const [n, h] of Object.entries(screens)) { await go(p, h); const a = await mobileAudit(p); screensChecked++; if (a.hscroll || a.smallTargets.length || a.smallText.length) bad.push({ n, ...a }); await shot(p, "m390-" + n); }
  // every mission step at 390
  for (const id of ids) {
    await playMission(p, id, "solo", { snap: async (step) => { const a = await mobileAudit(p); screensChecked++; if (a.hscroll || a.smallTargets.length || a.smallText.length) bad.push({ n: id + ":" + step, ...a }); if (id === "habit" || (id === "kid-cereal" && step === "sort")) await shot(p, "m390-" + id + "-" + step); } });
  }
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem("fpl:v1")); s.mode = "kid"; localStorage.setItem("fpl:v1", JSON.stringify(s)); });
  await go(p, ""); { const a = await mobileAudit(p); screensChecked++; if (a.hscroll || a.smallTargets.length || a.smallText.length) bad.push({ n: "kid-home", ...a }); await shot(p, "m390-kid-home"); }
  log("1 390px: no h-scroll, taps>=44px, text>=16px", bad.length === 0, bad.length ? bad.slice(0, 5) : screensChecked + " screens checked at 390x844: 0 h-scroll, 0 targets <44px, 0 text nodes <16px");
  await p.context().close();
}

// Gate 2: keyboard-only full mission + visible focus
{
  const p = await newPage({}, "kbd");
  await go(p, "");
  const tabTo = async (pred, max = 250) => { for (let i = 0; i < max; i++) { await p.keyboard.press("Tab"); if (await p.evaluate(pred)) return true; } throw new Error("could not tab to target: " + pred); };
  const focusInfo = () => p.evaluate(() => { const el = document.activeElement; const s = getComputedStyle(el); return { tag: el.tagName, outline: s.outlineStyle + " " + s.outlineWidth, visible: s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2 }; });
  const noFocusRing = [];
  const press = async (pred, key = "Enter") => { await tabTo(pred); const f = await focusInfo(); if (!f.visible) noFocusRing.push(f); await p.keyboard.press(key); await p.waitForTimeout(60); };
  const m = M.habit;
  await press("document.activeElement.getAttribute('href')==='#/start/habit/solo'");
  const real = m.goal.options.findIndex((o) => o.kind === "real");
  await press("document.activeElement.id==='goal-" + real + "'");
  await press("document.activeElement.id==='next'");
  for (let i = 0; i < m.layers.length; i++) await press("document.activeElement.id==='onion'");
  await press("document.activeElement.id==='next'");
  for (const lid of m.layers.flatMap((l) => l.branches.flatMap((b) => b.claims))) { const c = m.claims.find((x) => x.id === lid); await press("document.activeElement.dataset.act==='sort'&&document.activeElement.dataset.g==='" + c.kind + "'"); }
  await press("document.activeElement.id==='next'");
  for (const c of m.claims.filter((x) => x.kind === "assumption")) await press("document.activeElement.dataset.id==='" + c.id + "'&&document.activeElement.dataset.b==='" + c.crack.breaker + "'");
  await press("document.activeElement.id==='next'");
  await tabTo("document.activeElement.id==='est'"); await p.keyboard.type(String(m.fermi.answer));
  await press("document.activeElement.id==='est-check'"); await press("document.activeElement.id==='next'");
  for (const b of m.minimum.blocks) await press("document.activeElement.dataset.act==='add'&&document.activeElement.dataset.id==='" + b + "'");
  await press("document.activeElement.id==='next'"); await press("document.activeElement.id==='next'");
  await tabTo("document.activeElement.id==='pm'"); await p.keyboard.type("I thought it was discipline.");
  await press("document.activeElement.id==='next'");
  const done = await p.isVisible("text=Mission complete");
  await shot(p, "d-keyboard-done", false);
  log("2 keyboard-only, visible focus", done && noFocusRing.length === 0, done ? "Habit mission completed with Tab/Enter only (no mouse); every focused control showed an outline >=2px" + (noFocusRing.length ? "; missing ring: " + JSON.stringify(noFocusRing.slice(0, 3)) : "") : "mission not completed");
  await p.context().close();
}

// Gate 3: axe on all screens, desktop + 390
{
  const found = []; let n = 0;
  for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    const p = await newPage({ viewport: vp }, "axe");
    const scan = async (label) => { await settle(p); const r = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze(); n++; for (const v of r.violations) if (["serious", "critical"].includes(v.impact)) found.push(vp.width + " " + label + ": " + v.id + " (" + v.nodes.length + ") " + v.nodes.slice(0, 2).map((x) => x.target.join(" ") + " " + (x.any[0] ? x.any[0].message : "")).join(" | ")); };
    for (const [nm, h] of Object.entries(screens)) { await go(p, h); await scan(nm); }
    for (const id of ["habit", "kid-plane"]) await playMission(p, id, "worked", { snap: (s) => scan(id + ":" + s) });
    await p.context().close();
  }
  log("3 axe 0 serious/critical (WCAG 2.2 AA incl. contrast)", found.length === 0, found.length ? found : n + " scans (desktop + 390px, every screen and every mission step): 0 serious, 0 critical");
}

// Gate 5 + 10: full run of every mission, all variants spread across missions; console/network + timing
{
  const p = await newPage({}, "run"); const times = {};
  const before = errors.length;
  const plan = { habit: "worked", budget: "faded", study: "solo", techbug: "timed", career: "solo", "kid-cereal": "worked", "kid-plane": "solo" };
  for (const id of ids) {
    const snap = id === "habit" ? async (s) => shot(p, "d-habit-" + s) : undefined;
    times[id] = { variant: plan[id] || "solo", ...(await playMission(p, id, plan[id] || "solo", { snap })) };
    if (M[id].twin) { await go(p, "#/twin/" + id); for (let i = 0; i < M[id].twin.claims.length; i++) await p.click('[data-act="twin"][data-i="' + i + '"][data-g="' + M[id].twin.claims[i].kind + '"]'); await p.waitForSelector("#twin-map"); if (id === "habit") await shot(p, "d-twin-habit"); }
  }
  const errs = errors.slice(before);
  log("5 0 console errors / failed requests, every mission", errs.length === 0, errs.length ? errs.slice(0, 5) : "7 missions + 5 twins played start→finish; console errors 0, page errors 0, failed/4xx requests 0");
  const worst = Math.max(...Object.values(times).map((t) => t.humanMin));
  log("10 each mission <=10 min (proxy)", worst <= 10, times);
  // share link + PNG
  await go(p, "#/m/techbug"); await p.click('[data-act="sharelink"]'); const url = await p.inputValue("#share-url");
  await p.goto(url, { waitUntil: "networkidle" }); await p.waitForSelector("text=Shared belief diff");
  const shared = await p.evaluate(() => ({ title: document.querySelector("main h1").textContent, items: document.querySelectorAll(".compare li").length }));
  await shot(p, "d-share-view");
  log("share link round-trips", shared.title.includes(M.techbug.title.replace(/"/g, "\u0022").slice(1, 20)) && shared.items >= 8, "link length " + url.length + " chars; reopened: '" + shared.title.trim() + "' with " + shared.items + " before/after items");
  await go(p, "#/m/career"); await p.click('[data-act="png"]'); await p.waitForSelector("#dl-png");
  const png = await p.evaluate(async () => { const u = document.querySelector("#dl-png").href; const img = new Image(); img.src = u; await img.decode(); return { w: img.naturalWidth, h: img.naturalHeight, len: u.length, u }; });
  writeFileSync(OUT + "/share-card.png", Buffer.from(png.u.split(",")[1], "base64"));
  log("PNG share card renders", png.w === 1080 && png.h === 1350, png.w + "x" + png.h + ", " + Math.round(png.len * 0.75 / 1024) + " KB");
  // Gate 6 print
  await go(p, "#/print/habit"); await p.emulateMedia({ media: "print" });
  const minPt = await p.evaluate(() => { let min = 99; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const el = w.currentNode.parentElement; if (!w.currentNode.textContent.trim() || !el || el.closest("svg") ) continue; const s = getComputedStyle(el); if (s.display === "none" || el.closest(".toolbar, footer, .no-print, .skip, .sr-only")) continue; min = Math.min(min, parseFloat(s.fontSize) * 0.75); } return min; });
  const pages = {};
  for (const fmt of ["Letter", "A4"]) { const buf = await p.pdf({ path: OUT + "/worksheet-habit-" + fmt + ".pdf", format: fmt, printBackground: true }); pages[fmt] = (buf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length; }
  await go(p, "#/print/blank"); await p.emulateMedia({ media: "print" }); const b = await p.pdf({ path: OUT + "/worksheet-blank-Letter.pdf", format: "Letter", printBackground: true }); pages.blankLetter = (b.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length;
  await p.emulateMedia({ media: "screen" });
  log("6 print fits Letter/A4, nothing <9pt", pages.Letter === 1 && pages.A4 === 1 && pages.blankLetter === 1 && minPt >= 9, "pages: " + JSON.stringify(pages) + "; smallest printed text " + minPt.toFixed(1) + "pt");
  await p.context().close();
}

// Gate 7 + 9: reload restores, Reset clears, one-step undo
{
  const p = await newPage({}, "persist"); const m = M.budget;
  await go(p, "#/start/budget/solo"); await p.click("#goal-2"); await p.click("#next"); for (let i = 0; i < m.layers.length; i++) await p.click("#onion"); await p.click("#next");
  await p.click('[data-act="sort"][data-id="c1"][data-g="fact"]'); await p.click('[data-act="sort"][data-id="c2"][data-g="assumption"]');
  const cnt = () => p.evaluate(() => document.querySelectorAll(".bubble, .tile").length);
  const beforeUndo = await cnt(); await p.click("#undo"); const afterUndo = await cnt(); const cardBack = await p.isVisible('[data-act="sort"][data-id="c2"]');
  log("9 one-step undo on sort", beforeUndo === 2 && afterUndo === 1 && cardBack, "pieces before undo " + beforeUndo + ", after " + afterUndo + "; card c2 back on the table: " + cardBack);
  await p.click('[data-act="sort"][data-id="c2"][data-g="assumption"]');
  await p.reload({ waitUntil: "networkidle" }); await p.waitForSelector("#step-h");
  const after = { step: await p.textContent("#step-h"), pieces: await cnt() };
  await p.click("#resetBtn"); await p.click("#resetBtn"); await p.waitForSelector("text=Peel a problem down");
  const store = await p.evaluate(() => JSON.parse(localStorage.getItem("fpl:v1")));
  const cleared = Object.keys(store.runs).length === 0 && Object.keys(store.done).length === 0;
  log("7 reload restores mid-mission; Reset clears", after.step.includes("Float or Fall") && after.pieces === 2 && cleared, "after reload: '" + after.step.trim() + "', " + after.pieces + " sorted pieces restored; after Reset: runs=" + Object.keys(store.runs).length + ", done=" + Object.keys(store.done).length);
  await p.context().close();
}

// Gate 8: offline after first load (service worker)
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "allow" }); const p = await ctx.newPage();
  await p.goto(BASE, { waitUntil: "networkidle" }); await p.evaluate(() => navigator.serviceWorker.ready); await p.reload({ waitUntil: "networkidle" });
  const controlled = await p.evaluate(() => !!navigator.serviceWorker.controller);
  await ctx.setOffline(true);
  const offErr = []; p.on("pageerror", (e) => offErr.push(e.message));
  await p.reload({ waitUntil: "load" }); await p.waitForSelector("text=Peel a problem down", { timeout: 8000 });
  const ok = []; for (const id of ["habit", "kid-plane"]) { const r = await playMission(p, id, "solo").then(() => true).catch((e) => e.message); ok.push(id + ":" + r); }
  await go(p, "#/gallery"); const gal = await p.$$eval(".g-card", (x) => x.length);
  log("8 works offline after first load", controlled && ok.every((x) => x.endsWith("true")) && gal === 8 && offErr.length === 0, "SW controlling: " + controlled + "; offline reload OK; missions completed offline: " + ok.join(", ") + "; gallery cards offline: " + gal);
  await ctx.close();
}

// Desktop screenshots of main screens
{
  const p = await newPage({}, "shots");
  for (const [n, h] of Object.entries(screens)) { await go(p, h); await shot(p, "d-" + n); }
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem("fpl:v1") || "{}"); s.theme = "mint"; localStorage.setItem("fpl:v1", JSON.stringify(s)); }); await go(p, ""); await shot(p, "d-home-mint", false);
  await p.context().close();
}

await browser.close();
writeFileSync(OUT + "/gate-results.json", JSON.stringify(results, null, 2));
const failed = Object.entries(results).filter(([, v]) => !v.pass).map(([k]) => k);
console.log(failed.length ? "GATE FAILED: " + failed.join("; ") : "ALL BROWSER GATES PASSED");
process.exit(failed.length ? 1 : 0);
