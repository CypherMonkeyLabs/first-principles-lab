// Pure mission logic: a small reducer-style state machine. No DOM here, so it is easy to test.
export const STEP_INFO = {
  goal: { emoji: "🎯", name: "Goal", hook: "Aim first" },
  peel: { emoji: "🧅", name: "Peel", hook: "Onion" },
  sort: { emoji: "🫧", name: "Float or Fall", hook: "Fact or bubble?" },
  hammer: { emoji: "🔨", name: "Hammer", hook: "5 questions" },
  estimate: { emoji: "🧮", name: "Estimate", hook: "Rough numbers" },
  rebuild: { emoji: "🧱", name: "Rebuild", hook: "Lego" },
  ruler: { emoji: "📏", name: "Ruler", hook: "Ghost minimum" },
  postmortem: { emoji: "🪞", name: "Postmortem", hook: "What fooled me?" },
};
export const ALL_STEPS = ["goal", "peel", "sort", "hammer", "estimate", "rebuild", "ruler", "postmortem"];
export const VARIANTS = ["worked", "faded", "solo", "timed"];
export const MAX_TOWER = 4;

export function stepsFor(m) { return ALL_STEPS.filter((s) => s !== "estimate" || !!m.fermi); }
export function stepName(m, run) { return run.finishedAt ? "done" : stepsFor(m)[run.step]; }

export function newRun(m, variant = "solo", now = Date.now()) {
  if (!VARIANTS.includes(variant)) variant = "solo";
  return { v: 1, id: m.id, variant, step: 0, goal: null, goalTries: [], peeled: 0, sorts: {}, order: [], cracks: {},
    estimate: null, estimateChecked: false, tower: [], postmortem: "", startedAt: now, finishedAt: null };
}

export const claimById = (m, id) => m.claims.find((c) => c.id === id);
export function revealedClaimIds(m, run) {
  const out = [];
  m.layers.slice(0, run.peeled).forEach((l) => l.branches.forEach((b) => b.claims.forEach((c) => { if (!out.includes(c)) out.push(c); })));
  return out;
}
export const assumptions = (m) => m.claims.filter((c) => c.kind === "assumption");
export const facts = (m) => m.claims.filter((c) => c.kind === "fact");

// Is a given item a worked example in this variant? index = position within the step's list.
export function isWorked(variant, index, total) {
  if (variant === "worked") return true;
  if (variant === "faded") return index < Math.ceil(total / 2);
  return false;
}

export function blockStatus(m, block) {
  let status = "solid", culprit = null;
  for (const id of block.needs) {
    const c = claimById(m, id);
    if (!c || c.kind !== "assumption") continue;
    const v = c.crack ? c.crack.verdict : "inherited";
    if (v === "inherited") { status = "wobbly"; culprit = c; break; }
    if (v === "partly" && status === "solid") { status = "caution"; culprit = c; }
  }
  return { status, culprit };
}

export function canAdvance(m, run) {
  const s = stepName(m, run);
  switch (s) {
    case "goal": return run.goal !== null && m.goal.options[run.goal] && m.goal.options[run.goal].kind === "real";
    case "peel": return run.peeled >= m.layers.length;
    case "sort": return m.claims.every((c) => run.sorts[c.id]);
    case "hammer": return assumptions(m).every((c) => run.cracks[c.id] !== undefined);
    case "estimate": return run.estimateChecked;
    case "rebuild": return run.tower.length > 0;
    default: return true;
  }
}

const clone = (x) => JSON.parse(JSON.stringify(x));

export function reduce(m, run, a) {
  const r = clone(run);
  switch (a.type) {
    case "GOAL": {
      if (a.index < 0 || a.index >= m.goal.options.length) return run;
      r.goal = a.index; if (!r.goalTries.includes(a.index)) r.goalTries.push(a.index); return r;
    }
    case "PEEL": if (r.peeled < m.layers.length) r.peeled++; return r;
    case "SORT": {
      const c = claimById(m, a.id);
      if (!c || r.sorts[a.id] || !revealedClaimIds(m, r).includes(a.id)) return run;
      if (a.guess !== "fact" && a.guess !== "assumption") return run;
      const conf = Math.min(1, Math.max(0.5, Number(a.conf) || 0.75));
      r.sorts[a.id] = { guess: a.guess, conf, correct: a.guess === c.kind, worked: !!a.worked };
      r.order.push(a.id); return r;
    }
    case "UNDO": {
      const last = r.order.pop(); if (!last) return run;
      delete r.sorts[last]; return r;
    }
    case "CRACK": {
      const c = claimById(m, a.id);
      if (!c || c.kind !== "assumption" || !(a.breaker >= 0 && a.breaker <= 4)) return run;
      r.cracks[a.id] = a.breaker; return r;
    }
    case "ESTIMATE": { const v = Number(a.value); if (!Number.isFinite(v) || v < 0) return run; r.estimate = v; return r; }
    case "CHECK_ESTIMATE": if (r.estimate === null) return run; r.estimateChecked = true; return r;
    case "ADD_BLOCK": {
      if (!m.blocks.some((b) => b.id === a.id) || r.tower.includes(a.id) || r.tower.length >= MAX_TOWER) return run;
      r.tower.push(a.id); return r;
    }
    case "REMOVE_BLOCK": r.tower = r.tower.filter((x) => x !== a.id); return r;
    case "POSTMORTEM": r.postmortem = String(a.text || "").slice(0, 2000); return r;
    case "NEXT": {
      if (r.finishedAt || !canAdvance(m, r)) return run;
      if (r.step >= stepsFor(m).length - 1) { r.finishedAt = a.now || Date.now(); return r; }
      r.step++; return r;
    }
    case "BACK": if (r.finishedAt) { r.finishedAt = null; return r; } if (r.step > 0) r.step--; return r;
    default: return run;
  }
}

export function estimateFeedback(guess, answer) {
  if (!(guess > 0) || !(answer > 0)) return { ratio: Infinity, band: "far" };
  const ratio = Math.max(guess / answer, answer / guess);
  return { ratio, band: ratio <= 1.5 ? "close" : ratio <= 3 ? "near" : "far" };
}

export function score(m, run) {
  const sorted = Object.values(run.sorts);
  const judged = sorted.filter((s) => !s.worked);
  const avgConf = judged.length ? judged.reduce((t, s) => t + s.conf, 0) / judged.length : null;
  const accuracy = judged.length ? judged.filter((s) => s.correct).length / judged.length : null;
  const brier = judged.length ? judged.reduce((t, s) => t + Math.pow(s.conf - (s.correct ? 1 : 0), 2), 0) / judged.length : null;
  const popped = assumptions(m).filter((c) => run.cracks[c.id] !== undefined).length;
  const factCount = facts(m).filter((c) => run.sorts[c.id]).length;
  const sharp = assumptions(m).filter((c) => run.cracks[c.id] === (c.crack && c.crack.breaker)).length;
  const overlap = run.tower.filter((b) => m.minimum.blocks.includes(b)).length;
  const wobbly = run.tower.filter((id) => blockStatus(m, m.blocks.find((b) => b.id === id)).status === "wobbly").length;
  const moves = [
    { key: "goal", label: "Named the real goal", done: run.goal !== null && m.goal.options[run.goal].kind === "real" },
    { key: "peel", label: "Peeled every layer", done: run.peeled >= m.layers.length },
    { key: "sort", label: "Sorted every claim with a confidence", done: m.claims.every((c) => run.sorts[c.id]) },
    { key: "hammer", label: "Questioned every assumption", done: popped === assumptions(m).length },
    ...(m.fermi ? [{ key: "estimate", label: "Made a number estimate", done: run.estimateChecked }] : []),
    { key: "rebuild", label: "Built only on solid ground", done: run.tower.length > 0 && wobbly === 0 },
    { key: "ruler", label: "Compared with the minimum", done: run.step >= stepsFor(m).indexOf("ruler") || !!run.finishedAt },
    { key: "postmortem", label: "Wrote what fooled you", done: run.postmortem.trim().length >= 8 },
  ];
  let calibration = null;
  if (avgConf !== null) {
    const gap = avgConf - accuracy;
    calibration = { avgConf, accuracy, brier, label: Math.abs(gap) <= 0.1 ? "well calibrated" : gap > 0 ? "a little over-confident" : "a little under-confident" };
  }
  return { popped, facts: factCount, sharp, overlap, wobbly, moves, movesDone: moves.filter((x) => x.done).length, calibration };
}

// Compact, text-only summary used by the share link, PNG card and worksheet.
export function summary(m, run) {
  const s = score(m, run);
  return {
    t: m.title, e: m.emoji, p: m.problem,
    g: run.goal !== null ? m.goal.options[run.goal].text : "",
    a: assumptions(m).filter((c) => run.cracks[c.id] !== undefined).map((c) => c.text),
    f: facts(m).filter((c) => run.sorts[c.id]).map((c) => c.text),
    b: run.tower.map((id) => { const b = m.blocks.find((x) => x.id === id); return { x: b.text, s: blockStatus(m, b).status }; }),
    w: run.postmortem.trim(), n: { popped: s.popped, facts: s.facts }, k: m.id,
  };
}
