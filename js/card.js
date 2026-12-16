// 1080 × 1350 share card drawn on a canvas: "Popped N assumptions, built on M facts" + your tower.
const FONT = 'ui-rounded, "Segoe UI", system-ui, sans-serif';
function wrap(ctx, text, maxW) {
  const words = String(text).split(/\s+/), lines = []; let line = "";
  for (const w of words) { const t = line ? line + " " + w : w; if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line); return lines;
}
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

export function drawCard(canvas, s, url) {
  const W = 1080, H = 1350; canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, "#fff1f5"); g.addColorStop(0.5, "#f3f7ff"); g.addColorStop(1, "#f3fff8");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // soft bubbles (popped assumptions)
  const n = Math.min(s.n.popped, 9);
  for (let i = 0; i < n; i++) {
    const x = 120 + (i % 5) * 200 + (i > 4 ? 100 : 0), y = 300 + (i > 4 ? 90 : 0);
    ctx.beginPath(); ctx.arc(x, y, 34, 0, Math.PI * 2); ctx.fillStyle = "rgba(195, 220, 248, .55)"; ctx.fill();
    ctx.setLineDash([8, 8]); ctx.strokeStyle = "#8fb3e6"; ctx.lineWidth = 3; ctx.stroke(); ctx.setLineDash([]);
    ctx.font = "30px " + FONT; ctx.textAlign = "center"; ctx.fillStyle = "#5d7fb8"; ctx.fillText("✶", x, y + 10);
  }
  ctx.textAlign = "left"; ctx.fillStyle = "#1f2a40";
  ctx.font = "bold 44px " + FONT; ctx.fillText("🧅 First Principles Lab", 70, 110);
  ctx.font = "34px " + FONT; ctx.fillStyle = "#44506a";
  wrap(ctx, s.t, 940).slice(0, 2).forEach((l, i) => ctx.fillText(l, 70, 170 + i * 44));
  ctx.fillStyle = "#1f2a40"; ctx.font = "bold 64px " + FONT;
  const head = "Popped " + s.n.popped + " assumption" + (s.n.popped === 1 ? "" : "s") + ",";
  ctx.fillText(head, 70, 430);
  ctx.fillText("built on " + s.n.facts + " fact" + (s.n.facts === 1 ? "" : "s") + ".", 70, 505);
  // tower (bottom-up) on bedrock
  const baseY = 1150, bw = 860, bx = 110;
  ctx.fillStyle = "#e2d6c2"; rr(ctx, bx - 20, baseY, bw + 40, 56, 14); ctx.fill();
  ctx.fillStyle = "#5b4a30"; ctx.font = "bold 30px " + FONT; ctx.fillText("🪨 Bedrock: " + s.n.facts + " checked facts", bx, baseY + 38);
  const colors = { solid: ["#dff5ea", "#7fcaa5"], caution: ["#fff1d4", "#e2b66a"], wobbly: ["#ffe4ea", "#ec9fb3"] };
  let y = baseY - 14;
  (s.b.length ? s.b : [{ x: "(your rebuild goes here)", s: "solid" }]).slice(0, 4).forEach((b, i) => {
    ctx.font = "30px " + FONT; const lines = wrap(ctx, b.x, bw - 60).slice(0, 2); const h = 40 + lines.length * 38;
    y -= h; const [fill, stroke] = colors[b.s] || colors.solid;
    ctx.save(); ctx.translate(bx + bw / 2, y + h / 2); ctx.rotate(b.s === "wobbly" ? -0.03 : 0); ctx.translate(-(bx + bw / 2), -(y + h / 2));
    ctx.fillStyle = fill; rr(ctx, bx + (i % 2) * 14, y, bw - 28, h, 16); ctx.fill(); ctx.strokeStyle = stroke; ctx.lineWidth = 4; ctx.stroke();
    ctx.fillStyle = "#1f2a40"; lines.forEach((l, j) => ctx.fillText(l, bx + 30 + (i % 2) * 14, y + 50 + j * 38)); ctx.restore();
    y -= 12;
  });
  // popped assumptions, in the space left between the headline and the tower
  let py = 600; const top = y - 10;
  if (s.a.length && py + 60 < top) { ctx.font = "bold 30px " + FONT; ctx.fillStyle = "#5d7fb8"; ctx.fillText("🫧 Popped along the way", 70, py); py += 24; }
  for (const a of s.a) {
    ctx.font = "italic 28px " + FONT; const lines = wrap(ctx, a, 860).slice(0, 2); const h = 26 + lines.length * 34;
    if (py + h > top) break;
    ctx.fillStyle = "rgba(195, 220, 248, .45)"; rr(ctx, 70, py, 940, h, 26); ctx.fill(); ctx.setLineDash([10, 8]); ctx.strokeStyle = "#8fb3e6"; ctx.lineWidth = 3; ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = "#44506a"; lines.forEach((l, j) => ctx.fillText(l, 100, py + 40 + j * 34)); py += h + 12;
  }
  ctx.font = "28px " + FONT; ctx.fillStyle = "#44506a"; ctx.fillText("Free practice lab · exploring, learning, and sharing", 70, 1265);
  ctx.fillStyle = "#3a47b8"; ctx.font = "bold 30px " + FONT; ctx.fillText(url, 70, 1310);
  return canvas;
}
