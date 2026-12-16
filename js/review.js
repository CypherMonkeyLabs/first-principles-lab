// Spaced review: breaker drills on new mini-cases at day 1, 2, 4, 8 and 16 after your first finished mission.
export const INTERVALS = [1, 2, 4, 8, 16];
const DAY = 86400000;
export function startSchedule(now = Date.now()) { return { stage: 0, due: now + INTERVALS[0] * DAY, started: now, history: [] }; }
export function isDue(rev, now = Date.now()) { return !!rev && rev.stage < INTERVALS.length && now >= rev.due; }
export function advance(rev, now = Date.now()) {
  const r = { ...rev, history: [...(rev.history || []), now], stage: rev.stage + 1 };
  r.due = r.stage < INTERVALS.length ? now + (INTERVALS[r.stage] - INTERVALS[r.stage - 1]) * DAY : Infinity;
  return r;
}
export function daysUntil(rev, now = Date.now()) { return rev && Number.isFinite(rev.due) ? Math.max(0, Math.ceil((rev.due - now) / DAY)) : null; }
// Three fresh cases per session, rotating through the deck so each review sees new surfaces.
export function pickCases(deck, session, n = 3) { const out = []; for (let i = 0; i < n; i++) out.push(deck[(session * n + i) % deck.length]); return out; }
