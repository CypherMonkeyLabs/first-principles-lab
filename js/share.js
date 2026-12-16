// "Belief diff" share links: the worksheet summary is compressed into the URL hash. Nothing goes to a server.
const toB64Url = (bytes) => { let s = ""; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const fromB64Url = (str) => { const b = atob(str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4)); const out = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i); return out; };
async function pipe(bytes, stream) { const s = new Blob([bytes]).stream().pipeThrough(stream); return new Uint8Array(await new Response(s).arrayBuffer()); }

export async function encodeShare(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream === "function") {
    try { return "z" + toB64Url(await pipe(bytes, new CompressionStream("deflate-raw"))); } catch (e) { /* fall back to plain */ }
  }
  return "j" + toB64Url(bytes);
}

export async function decodeShare(code) {
  if (!code || code.length < 2 || code.length > 20000) throw new Error("empty or too long");
  const kind = code[0], body = fromB64Url(code.slice(1));
  let bytes;
  if (kind === "z") bytes = await pipe(body, new DecompressionStream("deflate-raw"));
  else if (kind === "j") bytes = body;
  else throw new Error("unknown format");
  const obj = JSON.parse(new TextDecoder().decode(bytes));
  if (!obj || typeof obj !== "object" || typeof obj.t !== "string") throw new Error("not a worksheet");
  const arr = (x) => (Array.isArray(x) ? x.map((v) => (typeof v === "string" ? v : v && typeof v.x === "string" ? v : "")).filter(Boolean).slice(0, 20) : []);
  return { t: obj.t.slice(0, 200), e: String(obj.e || "🧅").slice(0, 8), p: String(obj.p || "").slice(0, 1200), g: String(obj.g || "").slice(0, 400),
    a: arr(obj.a), f: arr(obj.f), b: arr(obj.b), w: String(obj.w || "").slice(0, 1200),
    n: { popped: Number(obj.n && obj.n.popped) || 0, facts: Number(obj.n && obj.n.facts) || 0 }, k: String(obj.k || "") };
}
