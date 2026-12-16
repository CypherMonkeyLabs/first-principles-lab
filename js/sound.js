// Tiny WebAudio sound effects. Muted by default; turned on only by the user.
let ctx = null, on = false;
export function setSound(v) { on = !!v; }
export function soundOn() { return on; }
function tone(freqA, freqB, dur, type = "sine", vol = 0.18) {
  if (!on) return;
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freqA, t); o.frequency.exponentialRampToValueAtTime(freqB, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur + 0.02);
  } catch (e) { /* audio unavailable */ }
}
export const sfx = {
  pop: () => tone(900, 240, 0.12, "sine", 0.22),
  click: () => tone(320, 180, 0.07, "triangle", 0.25),
  chime: () => { tone(660, 660, 0.25); setTimeout(() => tone(990, 990, 0.35), 120); },
  crack: () => tone(180, 60, 0.15, "square", 0.08),
};
