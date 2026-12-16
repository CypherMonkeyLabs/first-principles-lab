// First Principles Lab: UI layer. Plain ES modules, no build step, everything stored in this browser.
import * as S from "./state.js";
import { encodeShare, decodeShare } from "./share.js";
import * as R from "./review.js";
import { load, save, clearAll } from "./store.js";
import { sfx, setSound } from "./sound.js";
import { drawCard } from "./card.js";

const PUBLIC_URL = "cyphermonkeylabs.com/first-principles-lab/";
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const main = $("#main"), live = $("#live");
const THEMES = ["sunrise", "mint", "lavender", "peach"];
const CONF = [{ v: 0.6, label: "Unsure (60%)" }, { v: 0.75, label: "Fairly sure (75%)" }, { v: 0.9, label: "Very sure (90%)" }];
const VARIANT_LABEL = { worked: "📖 Worked example", faded: "🧩 Faded", solo: "🎯 Solo", timed: "⏱️ Timed solo" };
const VERDICT = {
  inherited: "🫧 Popped: an inherited habit, not a law.",
  partly: "⚠️ Partly true: a limit for now, not forever.",
  real: "🧱 Real limit: keep it and build around it.",
};

let db = fresh(load());
let missions = [], byId = {}, breakers = [], gallery = [], deck = [];
let timerId = null, lastConf = 0.75, reviewAnswers = {}, resetArmed = 0, booted = false;

function fresh(d) { d = d && typeof d === "object" ? d : {}; d.runs = d.runs || {}; d.done = d.done || {}; d.twins = d.twins || {}; d.practice = d.practice || 0; return d; }
function persist() { save(db); }
function announce(t) { live.textContent = ""; setTimeout(() => { live.textContent = t; }, 40); }
async function getJSON(p) { const r = await fetch(p); if (!r.ok) throw new Error("Could not load " + p); return r.json(); }
const kid = () => db.mode === "kid";

function render(html, focusSel) {
  main.innerHTML = html;
  if (!booted) { booted = true; if (!focusSel) return; }
  const f = (focusSel && $(focusSel, main)) || $("h1, h2", main);
  if (f) { if (!f.hasAttribute("tabindex") && /^H[12]$/.test(f.tagName)) f.setAttribute("tabindex", "-1"); f.focus({ preventScroll: !!focusSel }); }
}

/* ---------- Toolbar ---------- */
function applyTheme(name) {
  if (!THEMES.includes(name)) name = "sunrise";
  if (name === "sunrise") document.documentElement.removeAttribute("data-theme"); else document.documentElement.setAttribute("data-theme", name);
  document.querySelectorAll(".swatch").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.themeChoice === name)));
  db.theme = name; persist();
}
function applyMode() {
  const k = kid();
  if (k) document.documentElement.setAttribute("data-mode", "kid"); else document.documentElement.removeAttribute("data-mode");
  const b = $("#modeBtn"); b.setAttribute("aria-pressed", String(k)); b.textContent = k ? "🧑 Grown-up mode" : "🧒 Kid mode";
}
function applySound() {
  setSound(!!db.sound);
  const b = $("#soundBtn"); b.setAttribute("aria-pressed", String(!!db.sound)); b.textContent = db.sound ? "🔊 Sound on" : "🔇 Sound off";
}
document.querySelectorAll(".swatch").forEach((b) => b.addEventListener("click", () => applyTheme(b.dataset.themeChoice)));
$("#modeBtn").addEventListener("click", () => { db.mode = kid() ? "adult" : "kid"; persist(); applyMode(); announce(kid() ? "Kid mode on" : "Grown-up mode on"); if (!location.hash || location.hash === "#/") route(); else location.hash = "#/"; });
$("#soundBtn").addEventListener("click", () => { db.sound = !db.sound; persist(); applySound(); sfx.chime(); });
$("#resetBtn").addEventListener("click", (e) => {
  const b = e.currentTarget;
  if (Date.now() - resetArmed > 5000) { resetArmed = Date.now(); b.textContent = "⚠️ Tap again to clear all progress"; announce("Tap Reset again within 5 seconds to clear all progress."); setTimeout(() => { if (Date.now() - resetArmed >= 5000) b.textContent = "🔄 Reset"; }, 5100); return; }
  resetArmed = 0; b.textContent = "🔄 Reset";
  const keep = { theme: db.theme, mode: db.mode, sound: db.sound };
  clearAll(); db = fresh(keep); persist(); reviewAnswers = {};
  announce("All progress cleared."); if (location.hash && location.hash !== "#/") location.hash = "#/"; else route();
});

/* ---------- Router ---------- */
function stopTimer() { if (timerId) { clearInterval(timerId); timerId = null; } }
function route() {
  stopTimer();
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
  const [p0, p1, p2] = h.split("/");
  try {
    if (p0 === "start" && byId[p1]) { db.runs[p1] = S.newRun(byId[p1], p2); persist(); location.replace("#/m/" + p1); return; }
    if (p0 === "m" && byId[p1]) { if (!db.runs[p1]) { db.runs[p1] = S.newRun(byId[p1], "solo"); persist(); } return viewMission(byId[p1]); }
    if (p0 === "twin" && byId[p1] && byId[p1].twin) return render(viewTwin(byId[p1]));
    if (p0 === "sandbox") return viewSandbox();
    if (p0 === "review") return viewReview();
    if (p0 === "gallery") return viewGallery();
    if (p0 === "print") return viewPrint(p1 || "blank");
    if (p0 === "share") return viewShare(location.hash.slice("#/share/".length));
    return viewHome();
  } catch (err) { render('<div class="card"><h1>Something went sideways</h1><p>' + esc(err.message) + '</p><p><a class="btn" href="#/">🧅 Back to the lab</a></p></div>'); }
}

/* ---------- Home ---------- */
function viewHome() {
  const list = missions.filter((m) => m.audience === (kid() ? "kid" : "adult"));
  const inProgress = list.filter((m) => db.runs[m.id] && !db.runs[m.id].finishedAt && (db.runs[m.id].step > 0 || db.runs[m.id].goal !== null));
  const due = R.isDue(db.review);
  const first = list[0];
  const map = S.ALL_STEPS.filter((s) => !(kid() && s === "estimate")).map((s) => { const i = S.STEP_INFO[s]; return '<li><span class="e" aria-hidden="true">' + i.emoji + '</span><strong>' + i.name + '</strong><span class="h">' + i.hook + '</span></li>'; }).join("");
  const cards = list.map((m) => {
    const done = db.done[m.id];
    const vs = kid() ? ["worked", "solo"] : S.VARIANTS;
    return '<article class="card mission-card"><span class="emoji" aria-hidden="true">' + m.emoji + '</span>' +
      '<h3>' + esc(m.title) + '</h3><p class="muted">' + esc(m.domain) + ' · level ' + m.level + ' · about ' + m.minutes + ' min ' + (done ? '<span class="pill badge-done">✅ done</span>' : '') + '</p>' +
      '<p>' + esc(m.problem.split(". ")[0]) + '.</p>' +
      '<div class="variants" role="group" aria-label="Start ' + esc(m.title) + '">' + vs.map((v) => '<a class="btn' + (v === "worked" ? " primary" : "") + '" href="#/start/' + m.id + '/' + v + '">' + VARIANT_LABEL[v] + '</a>').join("") + '</div>' +
      (done && m.twin ? '<a class="btn soft" href="#/twin/' + m.id + '">🪞 Twin: ' + esc(m.twin.title) + '</a>' : '') + '</article>';
  }).join("");
  render(
    '<section class="card hero"><h1>' + (kid() ? "Be a problem detective 🕵️" : "Peel a problem down to what's true, then build back up.") + '</h1>' +
    '<p class="lead">' + (kid() ? "Peel the onion, pop the guesses, and build with what you really know." : "A free, open-source practice lab for first-principles thinking. Play short missions, sort facts from assumptions, crack the assumptions, and rebuild from bedrock. I'm exploring, learning, and sharing.") + '</p>' +
    '<div class="row"><a class="btn go" href="#/start/' + first.id + '/worked">▶️ Start: ' + esc(first.title) + '</a><a class="btn" href="#/sandbox">✍️ Try my own problem</a></div></section>' +
    (due ? '<section class="card banner"><h2>🔁 A quick review is due</h2><p>Three new mini-cases, about 2 minutes. Spacing practice out like this helps the questions stick.</p><a class="btn primary" href="#/review">Start review</a></section>' : '') +
    (inProgress.length ? '<section class="card"><h2>⏯️ Continue</h2><div class="row">' + inProgress.map((m) => '<a class="btn" href="#/m/' + m.id + '">' + m.emoji + ' ' + esc(m.title) + ' · step ' + (db.runs[m.id].step + 1) + '</a>').join("") + '</div></section>' : '') +
    '<section class="card"><h2>🗺️ The map: ' + (kid() ? "7" : "8") + ' moves</h2><p class="muted">Every mission walks the same path. A first principle is a starting point you can check, not something you copied.</p><ol class="map">' + map + '</ol></section>' +
    '<section class="card"><h2>🔨 The 5 hammer questions</h2><ol class="breaker-list">' + breakers.map((b) => '<li><span aria-hidden="true">' + b.emoji + '</span> <strong>' + esc(b.name) + ':</strong> ' + esc(b.q) + '</li>').join("") + '</ol></section>' +
    '<section aria-labelledby="mh"><h2 id="mh" class="sr-only">Missions</h2><p class="card muted">📈 <strong>Ladder:</strong> start with a worked example, then a faded one where you do half, then solo, then solo against a gentle clock. ' + (kid() ? "" : "Missions mix everyday topics on purpose; switching topics helps the skill transfer.") + '</p><div class="grid">' + cards + '</div></section>' +
    '<section class="card"><h2>🧰 More ways to practise</h2><div class="grid">' +
    '<a class="btn" href="#/sandbox">✍️ Sandbox: your own problem</a><a class="btn" href="#/review">🔁 Review deck' + (db.review ? " · next in " + (R.daysUntil(db.review) ?? "–") + " day(s)" : "") + '</a>' +
    '<a class="btn" href="#/gallery">🏛️ Thinkers\' gallery</a><a class="btn" href="#/print/blank">🖨️ Blank worksheet</a></div></section>' +
    '<section class="card"><h2>🌤️ When not to bother</h2><p>First principles is slow on purpose. Skip it for quick choices you can undo, for emergencies where a tested checklist exists, and when a good default is cheap and the cost of being wrong is small. Save it for problems that repeat, cost a lot, or where everyone copies everyone.</p></section>'
  );
}

/* ---------- Mission ---------- */
function dispatch(m, action, focusSel) {
  const before = db.runs[m.id];
  const after = S.reduce(m, before, action);
  if (after === before) return false;
  db.runs[m.id] = after;
  if (action.type === "NEXT" && after.finishedAt) onFinish(m, after);
  persist(); viewMission(m, focusSel); return true;
}
function onFinish(m, run) {
  const s = S.score(m, run);
  db.done[m.id] = { at: run.finishedAt, variant: run.variant, popped: s.popped, facts: s.facts };
  if (!db.review) db.review = R.startSchedule(run.finishedAt);
  sfx.chime();
}

function progressBar(m, run) {
  const steps = S.stepsFor(m), cur = run.finishedAt ? steps.length : run.step;
  return '<ol class="progress" aria-label="Mission steps">' + steps.map((s, i) => { const inf = S.STEP_INFO[s]; return '<li class="' + (i < cur ? "past" : i === cur ? "now" : "") + '"' + (i === cur ? ' aria-current="step"' : '') + '><span aria-hidden="true">' + inf.emoji + '</span><span class="sr-only">' + inf.name + (i < cur ? " (done)" : i === cur ? " (current)" : "") + '</span></li>'; }).join("") + '</ol>';
}

function viewMission(m, focusSel) {
  stopTimer();
  const run = db.runs[m.id];
  const steps = S.stepsFor(m), name = S.stepName(m, run);
  const info = S.STEP_INFO[name];
  let head = '<div class="mission-head"><p class="row" style="margin:0"><span class="pill">' + m.emoji + ' ' + esc(m.domain) + '</span><span class="pill">' + VARIANT_LABEL[run.variant] + '</span></p>' +
    (run.variant === "timed" && !run.finishedAt ? '<p class="pill timer" style="margin:0" id="timer" role="timer" aria-live="off">⏱️ --:--</p>' : '') + '</div>';
  head += '<h1 style="font-size:1.6rem;margin:8px 0">' + esc(m.title) + '</h1>' + progressBar(m, run);
  let body = "";
  if (name === "done") body = stepDone(m, run);
  else {
    body = '<h2 id="step-h">' + info.emoji + ' Step ' + (run.step + 1) + ' of ' + steps.length + ': ' + info.name + ' <span class="muted" style="font-weight:500">· ' + info.hook + '</span></h2>';
    body += { goal: stepGoal, peel: stepPeel, sort: stepSort, hammer: stepHammer, estimate: stepEstimate, rebuild: stepRebuild, ruler: stepRuler, postmortem: stepPostmortem }[name](m, run);
    const ok = S.canAdvance(m, run), last = run.step === steps.length - 1;
    body += '<div class="nav"><button class="btn" data-act="back" type="button"' + (run.step === 0 ? " disabled" : "") + '>← Back</button>' +
      '<button class="btn go" id="next" data-act="next" type="button"' + (ok ? "" : ' disabled aria-describedby="next-why"') + '>' + (last ? "🏁 Finish mission" : "Next →") + '</button></div>' +
      (ok ? "" : '<p id="next-why" class="muted" style="text-align:right">' + nextHint(name) + '</p>');
  }
  render('<section class="card" aria-labelledby="step-h">' + head + body + '</section>', focusSel || (name === "done" ? "h2" : "#step-h"));
  if (run.variant === "timed" && !run.finishedAt) startTimer(m, run);
}
function nextHint(name) {
  return { goal: "Pick the option that names the real goal.", peel: "Peel every layer of the onion first.", sort: "Sort every claim first.", hammer: "Swing a hammer at every bubble first.", estimate: "Enter a number and check it first.", rebuild: "Add at least one block to your tower." }[name] || "";
}
function startTimer(m, run) {
  const limit = m.minutes * 60 * 1000;
  const tick = () => { const el = $("#timer"); if (!el) return stopTimer(); const left = Math.max(0, limit - (Date.now() - run.startedAt)); const mm = Math.floor(left / 60000), ss = Math.floor((left % 60000) / 1000); el.textContent = left > 0 ? "⏱️ " + mm + ":" + String(ss).padStart(2, "0") + " left" : "⏰ Time! Finish at your pace."; };
  tick(); timerId = setInterval(tick, 1000);
}

function stepGoal(m, run) {
  const worked = run.variant === "worked" || run.variant === "faded";
  let h = '<p class="problem">' + esc(m.problem) + '</p><p><strong>' + esc(m.goal.prompt) + '</strong> ' + (kid() ? "" : "Some options are a fix in disguise or just a symptom.") + '</p>';
  if (worked) h += '<div class="worked">📖 <strong>Worked tip:</strong> a real goal names an outcome you could check later. A <em>solution</em> names a method; a <em>symptom</em> names a feeling or a signal.' + (run.variant === "worked" ? " The ⭐ marks the real goal; read why the others pop." : "") + '</div>';
  h += m.goal.options.map((o, i) => {
    const tried = run.goalTries.includes(i), isReal = o.kind === "real";
    const cls = tried ? (isReal ? " is-real" : " popped") : "";
    const tag = tried ? (isReal ? "🎯 Real goal" : o.kind === "solution" ? "🫧 A fix in disguise" : "🫧 A symptom") : "";
    return '<button type="button" class="choice' + cls + '" data-act="goal" data-i="' + i + '" id="goal-' + i + '">' + (run.variant === "worked" && isReal ? "⭐ " : "") + esc(o.text) + (tag ? '<br><strong>' + tag + ':</strong> ' + esc(o.why) : '') + '</button>';
  }).join("");
  return h;
}

function onionSVG(m, run) {
  const n = m.layers.length, cols = ["#f9c3d1", "#ffe0a8", "#dccdf6", "#c3dcf8"];
  let s = '<svg viewBox="0 0 200 210" role="img" aria-label="Onion with ' + (n - run.peeled) + ' of ' + n + ' layers left">';
  s += '<ellipse cx="100" cy="190" rx="70" ry="10" fill="#e9e3f5"/>';
  for (let i = 0; i < n; i++) { const r = 88 - i * (60 / n); s += '<ellipse class="layer' + (i < run.peeled ? " peeled" : "") + '" cx="100" cy="' + (112 + i * 3) + '" rx="' + r + '" ry="' + (r * 0.92) + '" fill="' + cols[i % 4] + '" stroke="#fff" stroke-width="3"/>'; }
  s += '<rect x="72" y="128" width="56" height="26" rx="6" fill="' + (run.peeled >= n ? "#ffd59a" : "#e8d9c4") + '"/><text x="100" y="147" text-anchor="middle" font-size="16" fill="#4a3b22">🪨</text>';
  s += '<path d="M100 22c-6 10 0 16 0 22" stroke="#7bc8a4" stroke-width="6" fill="none" stroke-linecap="round"/></svg>';
  return s;
}
function stepPeel(m, run) {
  const all = run.peeled >= m.layers.length;
  let h = '<p>' + (kid() ? "Tap the onion to ask <strong>why?</strong> Each layer shows what's underneath." : "Tap the onion to peel a layer. Each layer asks <strong>why?</strong> one level deeper. Causes can branch: real problems rarely have just one.") + '</p>';
  h += '<div class="onion-wrap"><div class="onion"><button type="button" class="onion-btn" id="onion" data-act="peel"' + (all ? " disabled" : "") + ' aria-label="' + (all ? "All layers peeled" : "Peel layer " + (run.peeled + 1) + " of " + m.layers.length) + '">' + onionSVG(m, run).replace('<svg ', '<svg aria-hidden="true" ') + '</button>' +
    (all ? '<p class="feedback good">🪨 You reached bedrock. Now let\'s sort what you found.</p>' : '<p class="muted" style="text-align:center">' + (m.layers.length - run.peeled) + ' layer(s) left</p>') + '</div>';
  h += '<ol class="tree" aria-label="Layers peeled">' + m.layers.slice(0, run.peeled).map((l, i) => '<li><span class="whyq">Layer ' + (i + 1) + ': ' + esc(l.why) + '</span><div class="branches">' + l.branches.map((b) => '<div class="branch"><strong>↳ ' + esc(b.text) + '</strong><ul>' + b.claims.map((c) => '<li>' + esc(S.claimById(m, c).text) + '</li>').join("") + '</ul></div>').join("") + '</div></li>').join("") + '</ol></div>';
  return h;
}

function stepSort(m, run) {
  const ids = S.revealedClaimIds(m, run);
  const pendingIdx = ids.findIndex((id) => !run.sorts[id]);
  const last = run.order[run.order.length - 1];
  let h = '<p>' + (kid() ? "Is it something we <strong>know</strong> (it falls and stacks like a brick 🧱) or a <strong>guess</strong> (it floats like a bubble 🫧)?" : "Fact or assumption? Pick how sure you are <em>before</em> you see the answer. Facts fall and stack into bedrock; assumptions float up as bubbles to crack next.") + '</p>';
  h += '<div class="sort-stage"><div class="sky"><p class="zone-title">🫧 Floating: assumptions</p><div class="bubbles">' + run.order.filter((id) => S.claimById(m, id).kind === "assumption").map((id) => '<span class="bubble">' + esc(S.claimById(m, id).text) + '</span>').join("") + '</div></div>';
  if (last) {
    const c = S.claimById(m, last), s = run.sorts[last];
    h += '<div class="feedback ' + (s.correct ? "good" : "warn") + '" role="status">' + (s.correct ? "✅ " : "🤔 ") + 'You said <strong>' + s.guess + '</strong>: it\'s ' + (c.kind === "fact" ? "a <strong>fact</strong>" : "an <strong>assumption</strong>") + '. ' + esc(c.why) +
      ' <button type="button" class="btn soft" data-act="undo" id="undo">↩️ Undo</button></div>';
  }
  if (pendingIdx >= 0) {
    const c = S.claimById(m, ids[pendingIdx]);
    const worked = S.isWorked(run.variant, pendingIdx, ids.length);
    h += '<div class="claim-card" aria-label="Claim to sort">' + (c.emoji ? '<span class="kid-emoji" aria-hidden="true">' + c.emoji + '</span>' : '') + '<p class="text">“' + esc(c.text) + '”</p>' +
      (worked ? '<div class="worked">📖 <strong>Worked:</strong> this is ' + (c.kind === "fact" ? "a fact" : "an assumption") + '. ' + esc(c.why) + '</div>' : '') +
      (kid() || worked ? '' : '<fieldset><legend>How sure are you?</legend><div class="conf">' + CONF.map((o) => '<label><input type="radio" name="conf" value="' + o.v + '"' + (o.v === lastConf ? " checked" : "") + '> ' + o.label + '</label>').join("") + '</div></fieldset>') +
      '<div class="sort-btns"><button type="button" class="btn assume" id="sort-assume" data-act="sort" data-id="' + c.id + '" data-g="assumption"' + (worked ? ' data-w="1"' : '') + '>🫧 ' + (kid() ? "A guess" : "Assumption") + (worked && c.kind === "assumption" ? " ⭐" : "") + '</button>' +
      '<button type="button" class="btn fact" id="sort-fact" data-act="sort" data-id="' + c.id + '" data-g="fact"' + (worked ? ' data-w="1"' : '') + '>🧱 ' + (kid() ? "We know it" : "Fact") + (worked && c.kind === "fact" ? " ⭐" : "") + '</button></div>' +
      '<p class="muted">Card ' + (pendingIdx + 1) + ' of ' + ids.length + '</p></div>';
  } else {
    const sc = S.score(m, run);
    h += '<div class="feedback info">🎉 All sorted.' + (sc.calibration ? ' You were ' + Math.round(sc.calibration.avgConf * 100) + '% sure on average and matched ' + Math.round(sc.calibration.accuracy * 100) + '% of the time: <strong>' + sc.calibration.label + '</strong>.' : '') + ' Some claims could be argued either way; the reasons matter more than the score.</div>';
  }
  h += '<div class="ground"><p class="zone-title">🧱 Bedrock: facts</p><div class="tiles">' + run.order.filter((id) => S.claimById(m, id).kind === "fact").map((id) => '<span class="tile">' + esc(S.claimById(m, id).text) + '</span>').join("") + '</div></div></div>';
  return h;
}

function stepHammer(m, run) {
  const list = S.assumptions(m);
  let h = '<p>' + (kid() ? "Tap a question to bonk each bubble. Does it pop?" : "Swing one of the 5 questions at each bubble. Any honest question helps; one is usually sharpest.") + '</p>';
  h += '<details><summary>🔨 The 5 hammer questions</summary><ol class="breaker-list">' + breakers.map((b) => '<li>' + b.emoji + ' <strong>' + esc(b.name) + ':</strong> ' + esc(b.q) + '</li>').join("") + '</ol></details>';
  h += list.map((c, i) => {
    const hit = run.cracks[c.id], best = c.crack.breaker, worked = S.isWorked(run.variant, i, list.length);
    if (hit !== undefined) {
      const b = breakers[hit];
      return '<div class="bubble-card cracked"><p><strong>“' + esc(c.text) + '”</strong></p><p>You asked ' + b.emoji + ' <em>' + esc(b.q) + '</em></p><p>' + esc(c.crack.finding) + '</p><p class="verdict">' + VERDICT[c.crack.verdict] + '</p>' +
        '<p class="muted">' + (hit === best ? "🎯 Sharpest hammer for this one." : "👍 Good swing. The sharpest one here was " + breakers[best].emoji + " " + esc(breakers[best].name) + ".") + '</p></div>';
    }
    return '<div class="bubble-card" id="bub-' + c.id + '"><p><strong>🫧 “' + esc(c.text) + '”</strong></p>' + (worked ? '<div class="worked">📖 <strong>Worked:</strong> try ' + breakers[best].emoji + ' ' + esc(breakers[best].name) + ': “' + esc(breakers[best].q) + '”</div>' : '') +
      '<div class="hammers" role="group" aria-label="Questions to ask">' + breakers.map((b, j) => '<button type="button" class="btn' + (worked && j === best ? " best" : "") + '" data-act="crack" data-id="' + c.id + '" data-b="' + j + '" title="' + esc(b.q) + '" aria-label="' + esc(b.name + ": " + b.q) + '">' + b.emoji + ' ' + esc(b.name) + '</button>').join("") + '</div></div>';
  }).join("");
  return h;
}

function fmt(n) { return Number.isInteger(n) ? n.toLocaleString("en-US") : n.toLocaleString("en-US", { maximumFractionDigits: 1 }); }
function stepEstimate(m, run) {
  const f = m.fermi, worked = run.variant === "worked";
  let h = '<p>Rough numbers beat vague feelings. Break the question into pieces you can guess, multiply, and see if the answer changes your view. Within 2–3× is a good estimate.</p>';
  h += '<p class="problem"><strong>' + esc(f.question) + '</strong></p>';
  if (worked) h += '<div class="worked">📖 <strong>Worked:</strong><ol class="steps-ol">' + f.steps.map((s) => '<li>' + esc(s) + '</li>').join("") + '</ol></div>';
  h += '<div class="est-row"><div class="field"><label for="est">Your estimate (' + esc(f.unit) + ')</label><input id="est" type="number" inputmode="decimal" min="' + f.min + '" max="' + f.max + '" step="' + f.step + '" value="' + (run.estimate ?? (worked ? f.answer : "")) + '"></div>' +
    '<button type="button" class="btn primary" data-act="estimate" id="est-check">🧮 Check my estimate</button></div>';
  if (run.estimateChecked) {
    const fb = S.estimateFeedback(run.estimate, f.answer);
    h += '<div class="feedback ' + (fb.band === "far" ? "warn" : "good") + '" role="status">' + (fb.band === "close" ? "🎯 Close: within 1.5×." : fb.band === "near" ? "👍 In the right range: within 3×." : "🤔 Off by about " + Math.round(fb.ratio) + "×. That's normal; look at which step surprised you.") +
      ' Your guess: <strong>' + fmt(run.estimate) + '</strong>, rough answer: <strong>' + fmt(f.answer) + ' ' + esc(f.unit) + '</strong>.</div>' +
      (worked ? '' : '<div class="worked"><strong>One way to break it down:</strong><ol class="steps-ol">' + f.steps.map((s) => '<li>' + esc(s) + '</li>').join("") + '</ol></div>');
  }
  return h;
}

function stepRebuild(m, run) {
  const worked = run.variant === "worked" || run.variant === "faded";
  let h = '<p>' + (kid() ? "Build your fix! Blocks that sit on a popped bubble will wobble." : "Snap blocks onto your bedrock of facts (up to " + S.MAX_TOWER + "). A block that rests on a popped assumption wobbles; one on a partly-true claim leans. Tap a block in the tower to remove it.") + '</p>';
  if (worked) h += '<div class="worked">📖 <strong>Worked tip:</strong> for each block, ask which claim it depends on. ⭐ marks blocks that rest only on facts.</div>';
  h += '<div class="build"><div><h3>🧩 Blocks</h3>' + m.blocks.map((b) => {
    const st = S.blockStatus(m, b).status, used = run.tower.includes(b.id);
    return '<button type="button" class="btn block-btn" data-act="add" data-id="' + b.id + '"' + (used || run.tower.length >= S.MAX_TOWER ? " disabled" : "") + '>' + (used ? "✔️ " : "➕ ") + esc(b.text) + (worked && st === "solid" ? " ⭐" : "") + '</button>';
  }).join("") + '</div><div><h3>🏗️ Your tower</h3><div class="tower"><div class="bedrock">🪨 Bedrock: ' + S.facts(m).length + ' facts</div>' + run.tower.map((id) => {
    const b = m.blocks.find((x) => x.id === id), st = S.blockStatus(m, b);
    const note = st.status === "wobbly" ? "🫧 Wobbles: sits on a popped bubble, “" + st.culprit.text + "”" : st.status === "caution" ? "⚠️ Leans on a partly-true claim, “" + st.culprit.text + "”" : "🧱 Solid: rests on facts.";
    return '<button type="button" class="brick ' + st.status + '" data-act="remove" data-id="' + id + '"><span class="sr-only">Remove block: </span><strong>' + esc(b.text) + '</strong><br>' + esc(note) + '</button>';
  }).join("") + '</div></div></div>';
  const wob = run.tower.filter((id) => S.blockStatus(m, m.blocks.find((b) => b.id === id)).status === "wobbly").length;
  if (wob) h += '<p class="feedback bad" role="status">🫧 ' + wob + ' block(s) rest on assumptions you already popped. You can keep them, but the tower will wobble.</p>';
  return h;
}

function stepRuler(m, run) {
  const min = m.minimum, mine = run.tower;
  const match = mine.filter((b) => min.blocks.includes(b)).length;
  const blk = (id) => m.blocks.find((b) => b.id === id);
  const max = Math.max(...min.bars.map((b) => b.value), 1);
  let h = '<p>Now hold your tower next to the <strong>ghost minimum 👻</strong>: the smallest build that still reaches the goal.</p>';
  h += '<div class="build"><div><h3>🏗️ Yours</h3><div class="tower">' + mine.map((id) => { const st = S.blockStatus(m, blk(id)).status; return '<div class="brick ' + st + '">' + (min.blocks.includes(id) ? "✓ " : "＋ ") + esc(blk(id).text) + '</div>'; }).join("") + '</div></div>' +
    '<div><h3>👻 Ghost minimum</h3><div class="tower">' + min.blocks.map((id) => '<div class="brick ghost">' + (mine.includes(id) ? "✓ " : "◌ ") + esc(blk(id).text) + '</div>').join("") + '</div></div></div>';
  h += '<p class="feedback info" role="status">📏 You matched <strong>' + match + ' of ' + min.blocks.length + '</strong> minimum blocks' + (mine.length > match ? ', plus ' + (mine.length - match) + ' extra' : '') + '. ' + esc(min.text) + '</p>';
  h += '<h3>📊 ' + esc(min.unit) + '</h3><div class="bars">' + min.bars.map((b) => '<div class="bar"><span>' + esc(b.label) + '</span><div class="track" role="img" aria-label="' + esc(b.label) + ': ' + fmt(b.value) + '"><div class="fill" style="width:' + Math.max(6, (b.value / max) * 100) + '%">' + fmt(b.value) + '</div></div></div>').join("") + '</div>';
  return h;
}

function stepPostmortem(m, run) {
  return '<p>' + esc(m.postmortem.prompt) + ' ' + (kid() ? "" : "Write it in your own words; explaining it to yourself is where the learning sticks.") + '</p>' +
    '<label for="pm"><strong>🪞 What fooled me</strong></label><textarea id="pm" data-input="pm" placeholder="I believed… but…">' + esc(run.postmortem) + '</textarea>' +
    '<details><summary>👀 Compare with example answers</summary><ul>' + m.postmortem.examples.map((e) => '<li>' + esc(e) + '</li>').join("") + '</ul></details>';
}

function stepDone(m, run) {
  const s = S.score(m, run), idx = missions.filter((x) => x.audience === m.audience).findIndex((x) => x.id === m.id);
  const next = missions.filter((x) => x.audience === m.audience)[idx + 1];
  let h = '<h2>🏁 Mission complete</h2><p class="lead">Popped <strong>' + s.popped + '</strong> assumption' + (s.popped === 1 ? "" : "s") + ', built on <strong>' + s.facts + '</strong> fact' + (s.facts === 1 ? "" : "s") + '.</p>';
  h += '<div class="stats"><div class="stat"><b>' + s.movesDone + '/' + s.moves.length + '</b>thinking moves</div><div class="stat"><b>' + s.sharp + '</b>sharpest hammers</div><div class="stat"><b>' + s.overlap + '/' + m.minimum.blocks.length + '</b>minimum matched</div>' +
    (s.calibration ? '<div class="stat"><b>' + Math.round(s.calibration.avgConf * 100) + '% / ' + Math.round(s.calibration.accuracy * 100) + '%</b>sure vs. right: ' + s.calibration.label + '</div>' : '') + '</div>';
  h += '<h3 style="margin-top:14px">✅ Moves</h3><ul class="clean">' + s.moves.map((x) => '<li>' + (x.done ? "✅ " : "⬜ ") + esc(x.label) + '</li>').join("") + '</ul>';
  h += '<p class="muted">There is no single right answer here. These count the thinking moves, not a grade.</p>';
  h += '<div class="row" style="margin-top:10px"><button type="button" class="btn primary" data-act="sharelink">🔗 Make a belief-diff link</button><button type="button" class="btn primary" data-act="png">🖼️ Make a share card</button><a class="btn" href="#/print/' + m.id + '">🖨️ Printable worksheet</a>' +
    (m.twin ? '<a class="btn go" href="#/twin/' + m.id + '">🪞 Twin: same shape, new surface</a>' : '') + '</div><div id="share-out"></div>';
  h += '<div class="nav"><button type="button" class="btn" data-act="back">← Back to postmortem</button><span class="row">' + (next ? '<a class="btn go" href="#/start/' + next.id + '/' + (run.variant === "timed" ? "timed" : "solo") + '">Next: ' + next.emoji + ' ' + esc(next.title) + ' →</a>' : '') + '<a class="btn" href="#/">🧅 All missions</a></span></div>';
  return h;
}

async function showShareLink(sum) {
  const code = await encodeShare(sum);
  const url = location.href.split("#")[0] + "#/share/" + code;
  $("#share-out").innerHTML = '<div class="feedback info"><label for="share-url"><strong>🔗 Your belief-diff link</strong> (everything is inside the link; nothing is uploaded)</label><input id="share-url" class="share-link" type="url" readonly value="' + esc(url) + '"><div class="row" style="margin-top:8px"><button type="button" class="btn" data-act="copy">📋 Copy</button><a class="btn" href="' + esc(url) + '">👀 Open preview</a></div></div>';
  $("#share-url").focus(); $("#share-url").select();
}
function showCard(sum) {
  const c = drawCard(document.createElement("canvas"), sum, PUBLIC_URL), url = c.toDataURL("image/png");
  $("#share-out").innerHTML = '<div class="feedback info"><p><strong>🖼️ Share card ready</strong> (1080 × 1350)</p><a class="btn primary" id="dl-png" download="first-principles-card.png" href="' + url + '">⬇️ Download PNG</a><img class="share-img" src="' + url + '" alt="Share card: popped ' + sum.n.popped + ' assumptions, built on ' + sum.n.facts + ' facts" width="540" height="675"></div>';
  $("#dl-png").focus(); sfx.chime();
}

/* ---------- Twin ---------- */
function viewTwin(m) {
  const t = m.twin, st = db.twins[m.id] || (db.twins[m.id] = { a: {} });
  const all = t.claims.every((_, i) => st.a[i]);
  let h = '<section class="card"><p class="pill">🪞 Same structure, new surface</p><h1 style="font-size:1.6rem">' + esc(t.title) + '</h1><p class="problem">' + esc(t.surface) + '</p><p>Quick round: fact or assumption? Watch for the same shape you saw in <strong>' + m.emoji + ' ' + esc(m.title) + '</strong>.</p>';
  h += t.claims.map((c, i) => {
    const a = st.a[i];
    return '<div class="claim-card" style="margin-bottom:10px"><p class="text">“' + esc(c.text) + '”</p>' + (a ? '<p class="feedback ' + (a === c.kind ? "good" : "warn") + '">' + (a === c.kind ? "✅ " : "🤔 ") + 'It\'s ' + (c.kind === "fact" ? "a fact" : "an assumption") + '. ' + esc(c.why) + '</p>' :
      '<div class="sort-btns"><button type="button" class="btn assume" data-act="twin" data-i="' + i + '" data-g="assumption">🫧 Assumption</button><button type="button" class="btn fact" data-act="twin" data-i="' + i + '" data-g="fact">🧱 Fact</button></div>') + '</div>';
  }).join("");
  if (all) h += '<div class="feedback info" id="twin-map" tabindex="-1"><strong>🔗 The shared skeleton:</strong> ' + esc(t.mapping) + '</div>';
  h += '<div class="nav"><a class="btn" href="#/m/' + m.id + '">← Back to the mission</a><a class="btn go" href="#/">🧅 All missions</a></div></section>';
  return h;
}

/* ---------- Sandbox ---------- */
function sb() { return db.sandbox || (db.sandbox = { problem: "", goal: "", whys: ["", "", ""], claims: [{ text: "", kind: "assumption", breaker: "", finding: "" }], estimate: "", rebuild: "", minimum: "", postmortem: "" }); }
function sandboxSummary() {
  const s = sb(); const cl = s.claims.filter((c) => c.text.trim());
  return { t: (s.problem.trim().split(/\n/)[0] || "My own problem").slice(0, 90), e: "✍️", p: s.problem, g: s.goal,
    a: cl.filter((c) => c.kind === "assumption").map((c) => c.text.trim()), f: cl.filter((c) => c.kind === "fact").map((c) => c.text.trim()),
    b: s.rebuild.split(/\n/).map((x) => x.trim()).filter(Boolean).slice(0, 4).map((x) => ({ x, s: "solid" })), w: s.postmortem,
    n: { popped: cl.filter((c) => c.kind === "assumption" && (c.breaker !== "" || c.finding.trim())).length, facts: cl.filter((c) => c.kind === "fact").length }, k: "sandbox" };
}
function viewSandbox(focusSel) {
  const s = sb();
  const ta = (id, label, hint, val, rows = 3) => '<div class="field" style="margin-bottom:12px"><label for="sb-' + id + '"><strong>' + label + '</strong></label>' + (hint ? '<span class="muted" id="sb-' + id + '-h">' + hint + '</span>' : '') + '<textarea id="sb-' + id + '" rows="' + rows + '" data-sb="' + id + '"' + (hint ? ' aria-describedby="sb-' + id + '-h"' : '') + '>' + esc(val) + '</textarea></div>';
  let h = '<section class="card"><h1 style="font-size:1.6rem">✍️ Sandbox: your own problem</h1><p class="muted">Same moves, your real situation. Everything saves in this browser only.</p>';
  h += ta("problem", "🧩 The problem", "Describe it plainly, with any numbers you have.", s.problem, 3);
  h += ta("goal", "🎯 The real goal", "An outcome you could check later, not a method or a feeling.", s.goal, 2);
  h += '<h2 style="font-size:1.2rem">🧅 Peel: ask why, three layers down</h2>' + s.whys.map((w, i) => '<div class="field" style="margin-bottom:8px"><label for="sb-why-' + i + '">Why #' + (i + 1) + '</label><input id="sb-why-' + i + '" type="text" data-sb="whys" data-i="' + i + '" value="' + esc(w) + '"></div>').join("");
  h += '<h2 style="font-size:1.2rem">🫧 Claims: fact or assumption?</h2>' + s.claims.map((c, i) => '<div class="claim-card" style="margin-bottom:10px"><div class="field"><label for="sb-c-' + i + '">Claim ' + (i + 1) + '</label><input id="sb-c-' + i + '" type="text" data-sb="claim" data-i="' + i + '" value="' + esc(c.text) + '"></div>' +
    '<div class="row" role="group" aria-label="Kind of claim ' + (i + 1) + '" style="margin-top:8px"><button type="button" class="tool-btn" data-act="sbkind" data-i="' + i + '" data-k="fact" aria-pressed="' + (c.kind === "fact") + '">🧱 Fact</button><button type="button" class="tool-btn" data-act="sbkind" data-i="' + i + '" data-k="assumption" aria-pressed="' + (c.kind === "assumption") + '">🫧 Assumption</button><button type="button" class="btn danger" data-act="sbdel" data-i="' + i + '" aria-label="Remove claim ' + (i + 1) + '">🗑️ Remove</button></div>' +
    (c.kind === "assumption" ? '<div class="field" style="margin-top:8px"><label for="sb-b-' + i + '">🔨 Hammer question</label><select id="sb-b-' + i + '" data-sb="breaker" data-i="' + i + '" style="min-height:48px;border-radius:12px;border:1.5px solid #b8c3e2;padding:8px"><option value="">Choose a question…</option>' + breakers.map((b, j) => '<option value="' + j + '"' + (String(c.breaker) === String(j) ? " selected" : "") + '>' + b.emoji + ' ' + esc(b.q) + '</option>').join("") + '</select><label for="sb-f-' + i + '">What the question revealed</label><input id="sb-f-' + i + '" type="text" data-sb="finding" data-i="' + i + '" value="' + esc(c.finding) + '"></div>' : '') + '</div>').join("");
  h += '<button type="button" class="btn" data-act="sbadd" id="sb-add">➕ Add a claim</button>';
  h += '<div style="margin-top:14px"></div>' + ta("estimate", "🧮 Estimate", "One rough number that matters, with its pieces (e.g. 50 min × 7 nights ≈ 350 min).", s.estimate, 2);
  h += ta("rebuild", "🧱 Rebuild", "One step per line, each resting on a fact. (Up to 4 lines appear on the share card.)", s.rebuild, 4);
  h += ta("minimum", "📏 The minimum", "What's the smallest version that still reaches the goal?", s.minimum, 2);
  h += ta("postmortem", "🪞 What fooled me", "What did you believe that turned out wrong?", s.postmortem, 2);
  h += '<div class="row"><button type="button" class="btn primary" data-act="sbshare">🔗 Belief-diff link</button><button type="button" class="btn primary" data-act="sbpng">🖼️ Share card</button><a class="btn" href="#/print/sandbox">🖨️ Printable worksheet</a></div><div id="share-out"></div></section>';
  render(h, focusSel);
}

/* ---------- Review ---------- */
function viewReview(focusSel) {
  const rev = db.review, due = R.isDue(rev), session = (rev ? rev.stage : 0) + db.practice;
  const cases = R.pickCases(deck, session);
  const all = cases.every((_, i) => reviewAnswers[i] !== undefined);
  let h = '<section class="card"><h1 style="font-size:1.6rem">🔁 Review deck</h1>';
  h += '<p>New little cases, same 5 hammers. Reviews are spaced at day ' + R.INTERVALS.join(", ") + ' after your first finished mission, because recalling something just as it starts to fade makes it stick.</p>';
  h += '<p class="pill">' + (!rev ? "📅 Finish any mission to start your schedule. Practice is open anytime." : rev.stage >= R.INTERVALS.length ? "🌟 All 5 spaced reviews done." : due ? "✅ Review " + (rev.stage + 1) + " of 5 is due now." : "📅 Review " + (rev.stage + 1) + " of 5 is due in " + R.daysUntil(rev) + " day(s). Extra practice is welcome.") + '</p>';
  h += cases.map((c, i) => {
    const a = reviewAnswers[i];
    return '<div class="bubble-card' + (a !== undefined ? " cracked" : "") + '"><p><strong>🫧 “' + esc(c.text) + '”</strong></p>' + (a !== undefined ? '<p>' + (a === c.best ? "🎯 Sharpest hammer!" : "👍 Fair swing. Sharpest: " + breakers[c.best].emoji + " " + esc(breakers[c.best].name) + ".") + ' ' + esc(c.insight) + '</p>' :
      '<div class="hammers" role="group" aria-label="Questions to ask">' + breakers.map((b, j) => '<button type="button" class="btn" data-act="rv" data-i="' + i + '" data-b="' + j + '" aria-label="' + esc(b.name + ": " + b.q) + '">' + b.emoji + ' ' + esc(b.name) + '</button>').join("") + '</div>') + '</div>';
  }).join("");
  if (all) h += '<div class="row">' + (due ? '<button type="button" class="btn go" data-act="rvdone" id="rv-done">✅ Mark this review done</button>' : '') + '<button type="button" class="btn" data-act="rvmore" id="rv-more">🔁 Three more cases</button></div>';
  h += '<div class="nav"><a class="btn" href="#/">🧅 All missions</a></div></section>';
  render(h, focusSel);
}

/* ---------- Gallery ---------- */
function viewGallery() {
  render('<section class="card"><h1 style="font-size:1.6rem">🏛️ Thinkers\' gallery</h1><p>People and moments that rebuilt from basics. Each card links its source; the summaries are in my own words, so please read the originals.</p></section><div class="grid">' +
    gallery.map((g) => '<article class="card g-card"><span class="e" aria-hidden="true">' + g.emoji + '</span><h2 style="font-size:1.2rem">' + esc(g.who) + ' <span class="muted" style="font-weight:500">· ' + esc(g.when) + '</span></h2><h3>' + esc(g.title) + '</h3><p>' + esc(g.body) + '</p><a class="src" href="' + esc(g.url) + '" rel="noopener" target="_blank">📚 ' + esc(g.source) + '</a></article>').join("") +
    '</div><p><a class="btn" href="#/">🧅 Back to the lab</a></p>');
}

/* ---------- Worksheet ---------- */
function viewPrint(src) {
  let s = null, m = byId[src];
  if (m && db.runs[m.id]) s = S.summary(m, db.runs[m.id]);
  else if (src === "sandbox") s = sandboxSummary();
  const list = (arr, n) => arr && arr.length ? '<ul>' + arr.map((x) => '<li>' + esc(typeof x === "string" ? x : x.x) + '</li>').join("") + '</ul>' : '<div class="lines"></div>'.repeat(n);
  const whys = m ? '<ol>' + m.layers.map((l) => '<li>' + esc(l.why) + ' ' + l.branches.map((b) => '<em>' + esc(b.text) + '</em>').join(" / ") + '</li>').join("") + '</ol>' : src === "sandbox" ? list(sb().whys.filter(Boolean), 3) : '<div class="lines"></div>'.repeat(3);
  const sandboxEx = src === "sandbox" ? sb() : null;
  const box = (t, inner, wide) => '<div class="box' + (wide ? " wide" : "") + '"><h3>' + t + '</h3>' + inner + '</div>';
  render('<section class="card sheet"><div class="row no-print" style="margin-bottom:10px"><button type="button" class="btn primary" data-act="print" id="print-btn">🖨️ Print or save as PDF</button><a class="btn" href="' + (m ? "#/m/" + m.id : src === "sandbox" ? "#/sandbox" : "#/") + '">← Back</a></div>' +
    '<h2>🧅 First Principles Worksheet' + (s ? ": " + esc(s.t) : "") + '</h2><div class="boxes">' +
    box("🧩 Problem", s && s.p ? '<p style="margin:0">' + esc(s.p) + '</p>' : '<div class="lines"></div>'.repeat(2), true) +
    box("🎯 Real goal (an outcome you can check)", s && s.g ? '<p style="margin:0">' + esc(s.g) + '</p>' : '<div class="lines"></div>'.repeat(2), true) +
    box("🧅 Peel: why? (branches allowed)", whys, true) +
    box("🧱 Facts (bedrock)", list(s && s.f, 4)) + box("🫧 Assumptions to crack", list(s && s.a, 4)) +
    box("🔨 Hammer questions", '<ol style="margin:0;padding-left:18px">' + breakers.map((b) => '<li>' + esc(b.q) + '</li>').join("") + '</ol>', true) +
    box("🧮 Estimate", m && m.fermi ? '<p style="margin:0">' + esc(m.fermi.question) + (db.runs[m.id] && db.runs[m.id].estimate !== null ? " → my guess: " + fmt(db.runs[m.id].estimate) + " " + esc(m.fermi.unit) : "") + '</p>' : sandboxEx && sandboxEx.estimate ? '<p style="margin:0">' + esc(sandboxEx.estimate) + '</p>' : '<div class="lines"></div>'.repeat(2)) +
    box("📏 The minimum", m ? '<p style="margin:0">' + esc(m.minimum.text) + '</p>' : sandboxEx && sandboxEx.minimum ? '<p style="margin:0">' + esc(sandboxEx.minimum) + '</p>' : '<div class="lines"></div>'.repeat(2)) +
    box("🏗️ Rebuild (each step rests on a fact)", list(s && s.b, 3), true) +
    box("🪞 What fooled me", s && s.w ? '<p style="margin:0">' + esc(s.w) + '</p>' : '<div class="lines"></div>'.repeat(2), true) +
    '</div><p class="print-foot">First Principles Lab · free practice worksheet · ' + PUBLIC_URL + '</p></section>', "#print-btn");
}

/* ---------- Shared belief diff ---------- */
async function viewShare(code) {
  render('<div class="card"><h1>Opening shared worksheet…</h1></div>');
  let s;
  try { s = await decodeShare(code); } catch (e) { render('<section class="card"><h1>🔗 That link looks incomplete</h1><p>The worksheet lives entirely inside the link, so a cut-off link can\'t be opened. Ask for the full link, or try a mission yourself.</p><a class="btn go" href="#/">🧅 Open the lab</a></section>'); return; }
  const li = (arr) => arr.length ? '<ul>' + arr.map((x) => '<li>' + esc(typeof x === "string" ? x : x.x) + '</li>').join("") + '</ul>' : '<p class="muted">(none)</p>';
  render('<section class="card"><p class="pill">🔗 Shared belief diff · read-only</p><h1 style="font-size:1.6rem">' + esc(s.e) + ' ' + esc(s.t) + '</h1>' + (s.p ? '<p class="problem">' + esc(s.p) + '</p>' : '') + (s.g ? '<p><strong>🎯 Goal:</strong> ' + esc(s.g) + '</p>' : '') +
    '<p class="lead">Popped <strong>' + s.n.popped + '</strong> assumption(s), built on <strong>' + s.n.facts + '</strong> fact(s).</p>' +
    '<div class="compare"><div class="sky"><h2 style="font-size:1.2rem">Before: what was assumed 🫧</h2>' + li(s.a) + '</div><div class="ground"><h2 style="font-size:1.2rem">After: built on facts 🧱</h2>' + li(s.f) + '<h3>🏗️ The rebuild</h3>' + li(s.b) + '</div></div>' +
    (s.w ? '<p class="feedback info"><strong>🪞 What fooled me:</strong> ' + esc(s.w) + '</p>' : '') +
    '<div class="row">' + (byId[s.k] ? '<a class="btn go" href="#/start/' + esc(s.k) + '/worked">▶️ Try this mission yourself</a>' : '<a class="btn go" href="#/sandbox">✍️ Try your own problem</a>') + '<a class="btn" href="#/">🧅 Open the lab</a></div></section>');
}

/* ---------- Events ---------- */
main.addEventListener("change", (e) => { const t = e.target; if (t.name === "conf") lastConf = Number(t.value); if (t.dataset.sb) onSandboxInput(t); });
main.addEventListener("input", (e) => {
  const t = e.target, mid = currentMissionId();
  if (t.dataset.input === "pm" && mid) { db.runs[mid] = S.reduce(byId[mid], db.runs[mid], { type: "POSTMORTEM", text: t.value }); persist(); }
  if (t.id === "est" && mid) { const r = S.reduce(byId[mid], db.runs[mid], { type: "ESTIMATE", value: t.value }); db.runs[mid] = r; persist(); }
  if (t.dataset.sb) onSandboxInput(t);
});
function onSandboxInput(t) {
  const s = sb(), i = Number(t.dataset.i), k = t.dataset.sb;
  if (k === "whys") s.whys[i] = t.value; else if (k === "claim") s.claims[i].text = t.value; else if (k === "breaker") s.claims[i].breaker = t.value; else if (k === "finding") s.claims[i].finding = t.value; else s[k] = t.value;
  persist();
}
function currentMissionId() { const m = location.hash.match(/^#\/m\/([a-z0-9-]+)/); return m && byId[m[1]] ? m[1] : null; }

main.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-act]"); if (!t || t.disabled) return;
  const act = t.dataset.act, mid = currentMissionId(), m = mid && byId[mid];
  switch (act) {
    case "goal": { const i = Number(t.dataset.i), real = m.goal.options[i].kind === "real"; if (real) sfx.chime(); else sfx.pop(); dispatch(m, { type: "GOAL", index: i }, real ? "#next" : "#goal-" + i); announce(real ? "That's the real goal." : "Popped: " + m.goal.options[i].why); break; }
    case "peel": sfx.pop(); dispatch(m, { type: "PEEL" }, db.runs[mid].peeled + 1 >= m.layers.length ? "#next" : "#onion"); announce("Layer peeled."); break;
    case "sort": {
      const conf = kid() || t.dataset.w ? 0.75 : lastConf, c = S.claimById(m, t.dataset.id);
      if (c.kind === "assumption") sfx.pop(); else sfx.click();
      const remaining = S.revealedClaimIds(m, db.runs[mid]).filter((id) => !db.runs[mid].sorts[id]).length;
      dispatch(m, { type: "SORT", id: t.dataset.id, guess: t.dataset.g, conf, worked: !!t.dataset.w }, remaining > 1 ? "#sort-" + (t.dataset.g === "fact" ? "fact" : "assume") : "#next");
      announce((t.dataset.g === c.kind ? "Matches. " : "Not quite. ") + "It's " + (c.kind === "fact" ? "a fact. " : "an assumption. ") + c.why); break;
    }
    case "undo": sfx.click(); dispatch(m, { type: "UNDO" }, "#sort-assume"); announce("Last sort undone."); break;
    case "crack": {
      sfx.crack(); setTimeout(sfx.pop, 120);
      const run = db.runs[mid], nextBub = S.assumptions(m).find((c) => c.id !== t.dataset.id && run.cracks[c.id] === undefined);
      dispatch(m, { type: "CRACK", id: t.dataset.id, breaker: Number(t.dataset.b) }, nextBub ? "#bub-" + nextBub.id + " button" : "#next");
      announce("Cracked. " + S.claimById(m, t.dataset.id).crack.finding); break;
    }
    case "estimate": {
      const v = $("#est").value;
      if (v === "" || !Number.isFinite(Number(v))) { announce("Type a number first."); $("#est").focus(); break; }
      db.runs[mid] = S.reduce(m, db.runs[mid], { type: "ESTIMATE", value: v });
      sfx.click(); dispatch(m, { type: "CHECK_ESTIMATE" }, "#next") || viewMission(m, "#next"); break;
    }
    case "add": sfx.click(); dispatch(m, { type: "ADD_BLOCK", id: t.dataset.id }, db.runs[mid].tower.length + 1 >= S.MAX_TOWER ? "#next" : '[data-act="add"]:not([disabled])'); break;
    case "remove": sfx.pop(); dispatch(m, { type: "REMOVE_BLOCK", id: t.dataset.id }, '[data-act="add"]:not([disabled])'); break;
    case "next": dispatch(m, { type: "NEXT", now: Date.now() }); window.scrollTo({ top: 0 }); break;
    case "back": dispatch(m, { type: "BACK" }); break;
    case "sharelink": await showShareLink(S.summary(m, db.runs[mid])); break;
    case "png": showCard(S.summary(m, db.runs[mid])); break;
    case "copy": { const v = $("#share-url").value; try { await navigator.clipboard.writeText(v); announce("Link copied."); t.textContent = "✅ Copied"; } catch (err) { $("#share-url").select(); announce("Select the link and copy it."); } break; }
    case "twin": {
      const id = location.hash.split("/")[2], tm = byId[id], st = db.twins[id] || (db.twins[id] = { a: {} });
      st.a[t.dataset.i] = t.dataset.g; persist(); if (t.dataset.g === "fact") sfx.click(); else sfx.pop();
      const all = tm.twin.claims.every((_, i) => st.a[i]); render(viewTwin(tm), all ? "#twin-map" : '[data-act="twin"]'); break;
    }
    case "sbadd": sb().claims.push({ text: "", kind: "assumption", breaker: "", finding: "" }); persist(); viewSandbox("#sb-c-" + (sb().claims.length - 1)); break;
    case "sbdel": sb().claims.splice(Number(t.dataset.i), 1); if (!sb().claims.length) sb().claims.push({ text: "", kind: "assumption", breaker: "", finding: "" }); persist(); viewSandbox("#sb-add"); break;
    case "sbkind": sb().claims[Number(t.dataset.i)].kind = t.dataset.k; persist(); viewSandbox('[data-act="sbkind"][data-i="' + t.dataset.i + '"][data-k="' + t.dataset.k + '"]'); break;
    case "sbshare": await showShareLink(sandboxSummary()); break;
    case "sbpng": showCard(sandboxSummary()); break;
    case "rv": reviewAnswers[t.dataset.i] = Number(t.dataset.b); sfx.pop(); viewReview('[data-act="rv"]') ; if (!$('[data-act="rv"]')) ($("#rv-done") || $("#rv-more")).focus(); break;
    case "rvdone": db.review = R.advance(db.review); persist(); reviewAnswers = {}; sfx.chime(); announce("Review done. See you at the next one."); location.hash = "#/"; break;
    case "rvmore": db.practice++; persist(); reviewAnswers = {}; viewReview('[data-act="rv"]'); break;
    case "print": window.print(); break;
  }
});

/* ---------- Boot ---------- */
async function boot() {
  applyTheme(db.theme || "sunrise"); applyMode(); applySound();
  const [idx, br, ga, rv] = await Promise.all([getJSON("missions/index.json"), getJSON("data/breakers.json"), getJSON("data/gallery.json"), getJSON("data/review.json")]);
  breakers = br; gallery = ga; deck = rv;
  missions = (await Promise.all(idx.missions.map((id) => getJSON("missions/" + id + ".json")))).sort((a, b) => a.order - b.order);
  missions.forEach((m) => { byId[m.id] = m; });
  for (const id of Object.keys(db.runs)) if (!byId[id]) delete db.runs[id];
  window.addEventListener("hashchange", route);
  route();
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("./sw.js").catch(() => { /* offline mode unavailable */ });
}
boot().catch((err) => render('<div class="card"><h1>Could not load the lab</h1><p>' + esc(err.message) + '. Please refresh.</p></div>'));
