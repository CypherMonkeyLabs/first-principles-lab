// Unit tests: run with "node --test tests/" (Node 20+). No dependencies.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as S from "../js/state.js";
import { encodeShare, decodeShare } from "../js/share.js";
import * as R from "../js/review.js";
import { validateMission } from "../scripts/validate.mjs";

const root = new URL("../", import.meta.url);
const schema = JSON.parse(readFileSync(new URL("missions/schema.json", root)));
const ids = JSON.parse(readFileSync(new URL("missions/index.json", root))).missions;
const load = (id) => JSON.parse(readFileSync(new URL("missions/" + id + ".json", root)));
const missions = ids.map(load);

test("every listed mission passes schema + cross-checks", () => {
  for (const m of missions) assert.deepEqual(validateMission(m, schema), [], m.id);
  const files = readdirSync(new URL("missions/", root)).filter((f) => f.endsWith(".json") && !["schema.json", "index.json"].includes(f));
  assert.equal(files.length, ids.length, "every mission file is listed in index.json");
});

test("schema rejects broken missions", () => {
  const good = load("habit");
  const cases = [
    (m) => { delete m.goal; },
    (m) => { m.claims[1].kind = "maybe"; },
    (m) => { m.blocks[0].needs = ["nope"]; },
    (m) => { m.goal.options.forEach((o) => (o.kind = "symptom")); },
    (m) => { delete m.claims[1].crack; },
    (m) => { m.level = 9; },
    (m) => { m.extra = true; },
    (m) => { m.license = "proprietary"; },
  ];
  for (const breakIt of cases) { const m = structuredClone(good); breakIt(m); assert.ok(validateMission(m, schema).length > 0, breakIt.toString()); }
});

function playThrough(m, variant = "solo") {
  let r = S.newRun(m, variant, 1000);
  const real = m.goal.options.findIndex((o) => o.kind === "real");
  r = S.reduce(m, r, { type: "GOAL", index: (real + 1) % m.goal.options.length });
  assert.equal(S.canAdvance(m, r), false, "wrong goal blocks Next");
  r = S.reduce(m, r, { type: "GOAL", index: real }); r = S.reduce(m, r, { type: "NEXT" });
  while (r.peeled < m.layers.length) r = S.reduce(m, r, { type: "PEEL" });
  r = S.reduce(m, r, { type: "NEXT" });
  for (const c of m.claims) r = S.reduce(m, r, { type: "SORT", id: c.id, guess: c.kind, conf: 0.9 });
  r = S.reduce(m, r, { type: "NEXT" });
  for (const c of S.assumptions(m)) r = S.reduce(m, r, { type: "CRACK", id: c.id, breaker: c.crack.breaker });
  r = S.reduce(m, r, { type: "NEXT" });
  if (m.fermi) { r = S.reduce(m, r, { type: "ESTIMATE", value: m.fermi.answer }); r = S.reduce(m, r, { type: "CHECK_ESTIMATE" }); r = S.reduce(m, r, { type: "NEXT" }); }
  for (const b of m.minimum.blocks) r = S.reduce(m, r, { type: "ADD_BLOCK", id: b });
  r = S.reduce(m, r, { type: "NEXT" }); r = S.reduce(m, r, { type: "NEXT" });
  r = S.reduce(m, r, { type: "POSTMORTEM", text: "I believed effort was the bottleneck." });
  r = S.reduce(m, r, { type: "NEXT", now: 5000 });
  return r;
}

test("each mission can be completed and scores every move", () => {
  for (const m of missions) {
    const r = playThrough(m);
    assert.equal(r.finishedAt, 5000, m.id);
    const s = S.score(m, r);
    assert.equal(s.movesDone, s.moves.length, m.id + " all moves");
    assert.equal(s.popped, S.assumptions(m).length);
    assert.equal(s.overlap, m.minimum.blocks.length);
    assert.equal(s.wobbly, 0, m.id + ": minimum must rest only on solid/caution blocks");
  }
});

test("sort undo is one step and calibration is computed", () => {
  const m = load("budget");
  let r = S.newRun(m); r = S.reduce(m, r, { type: "PEEL" });
  r = S.reduce(m, r, { type: "SORT", id: "c1", guess: "assumption", conf: 0.9 });
  r = S.reduce(m, r, { type: "SORT", id: "c2", guess: "assumption", conf: 0.6 });
  assert.equal(r.order.length, 2);
  const u = S.reduce(m, r, { type: "UNDO" });
  assert.deepEqual(u.order, ["c1"]); assert.equal(u.sorts.c2, undefined); assert.ok(u.sorts.c1);
  const c = S.score(m, r).calibration;
  assert.equal(c.accuracy, 0.5); assert.ok(Math.abs(c.avgConf - 0.75) < 1e-9);
  assert.equal(S.reduce(m, S.newRun(m), { type: "SORT", id: "c7", guess: "fact" }).order.length, 0, "cannot sort unrevealed claim");
});

test("wobbly blocks are detected", () => {
  const m = load("techbug");
  assert.equal(S.blockStatus(m, m.blocks.find((b) => b.id === "b1")).status, "wobbly");
  assert.equal(S.blockStatus(m, m.blocks.find((b) => b.id === "b2")).status, "solid");
});

test("tower is capped and estimate feedback bands work", () => {
  const m = load("habit"); let r = S.newRun(m);
  for (const b of m.blocks) r = S.reduce(m, r, { type: "ADD_BLOCK", id: b.id });
  assert.equal(r.tower.length, S.MAX_TOWER);
  assert.equal(S.estimateFeedback(330, 350).band, "close");
  assert.equal(S.estimateFeedback(150, 350).band, "near");
  assert.equal(S.estimateFeedback(10, 350).band, "far");
});

test("share link round-trips (compressed and plain)", async () => {
  const m = load("career"); const sum = S.summary(m, playThrough(m));
  const code = await encodeShare(sum);
  assert.ok(code.startsWith("z"));
  const back = await decodeShare(code);
  assert.equal(back.t, sum.t); assert.deepEqual(back.a, sum.a); assert.deepEqual(back.f, sum.f); assert.deepEqual(back.n, sum.n);
  const plain = "j" + Buffer.from(JSON.stringify(sum)).toString("base64url");
  assert.equal((await decodeShare(plain)).w, sum.w);
  await assert.rejects(decodeShare("zAAAA"));
  await assert.rejects(decodeShare("x123"));
});

test("spaced review schedule is 1, 2, 4, 8, 16 days", () => {
  const D = 86400000; let r = R.startSchedule(0);
  const dues = [];
  for (let i = 0; i < 5; i++) { dues.push(r.due / D); assert.equal(R.isDue(r, r.due - 1), false); assert.equal(R.isDue(r, r.due), true); r = R.advance(r, r.due); }
  assert.deepEqual(dues, [1, 2, 4, 8, 16]);
  assert.equal(R.isDue(r, 1e15), false);
  const deck = Array.from({ length: 12 }, (_, i) => i);
  assert.deepEqual(R.pickCases(deck, 0), [0, 1, 2]); assert.deepEqual(R.pickCases(deck, 4), [0, 1, 2]); assert.deepEqual(R.pickCases(deck, 1), [3, 4, 5]);
});
