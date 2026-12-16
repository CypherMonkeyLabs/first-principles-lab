// Validates every mission against missions/schema.json (a small, dependency-free subset of JSON Schema)
// plus cross-reference checks (claim ids, block needs, minimum blocks). Usage: node scripts/validate.mjs [file...]
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export function validateSchema(value, schema, path = "$", errors = []) {
  if (schema.const !== undefined && value !== schema.const) errors.push(path + " must equal " + JSON.stringify(schema.const));
  if (schema.enum && !schema.enum.includes(value)) errors.push(path + " must be one of " + schema.enum.join(", "));
  const t = schema.type;
  if (t) {
    const ok = t === "integer" ? Number.isInteger(value) : t === "number" ? typeof value === "number" && Number.isFinite(value)
      : t === "array" ? Array.isArray(value) : t === "object" ? value !== null && typeof value === "object" && !Array.isArray(value) : typeof value === t;
    if (!ok) { errors.push(path + " must be " + t); return errors; }
  }
  if (typeof value === "string") {
    if (schema.minLength && value.trim().length < schema.minLength) errors.push(path + " is too short");
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) errors.push(path + " does not match " + schema.pattern);
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push(path + " < " + schema.minimum);
    if (schema.maximum !== undefined && value > schema.maximum) errors.push(path + " > " + schema.maximum);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) errors.push(path + " needs at least " + schema.minItems + " items");
    if (schema.maxItems !== undefined && value.length > schema.maxItems) errors.push(path + " allows at most " + schema.maxItems + " items");
    if (schema.items) value.forEach((v, i) => validateSchema(v, schema.items, path + "[" + i + "]", errors));
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const k of schema.required || []) if (!(k in value)) errors.push(path + "." + k + " is required");
    const props = schema.properties || {};
    for (const [k, v] of Object.entries(value)) {
      if (props[k]) validateSchema(v, props[k], path + "." + k, errors);
      else if (schema.additionalProperties === false) errors.push(path + "." + k + " is not allowed");
    }
  }
  return errors;
}

export function crossCheck(m) {
  const errors = [];
  const ids = new Set((m.claims || []).map(c => c.id));
  if (ids.size !== (m.claims || []).length) errors.push("duplicate claim ids");
  const inLayers = new Set();
  for (const l of m.layers || []) for (const b of l.branches || []) for (const c of b.claims || []) { if (!ids.has(c)) errors.push("layer references unknown claim " + c); inLayers.add(c); }
  for (const c of m.claims || []) {
    if (!inLayers.has(c.id)) errors.push("claim " + c.id + " is never revealed by a layer");
    if (c.kind === "assumption" && !c.crack) errors.push("assumption " + c.id + " needs a crack");
    if (c.kind === "fact" && c.crack) errors.push("fact " + c.id + " should not have a crack");
  }
  if (m.goal && m.goal.options.filter(o => o.kind === "real").length !== 1) errors.push("goal needs exactly one 'real' option");
  const bids = new Set((m.blocks || []).map(b => b.id));
  for (const b of m.blocks || []) for (const n of b.needs) if (!ids.has(n)) errors.push("block " + b.id + " needs unknown claim " + n);
  for (const b of (m.minimum && m.minimum.blocks) || []) if (!bids.has(b)) errors.push("minimum references unknown block " + b);
  if (m.audience === "adult" && !m.twin) errors.push("adult missions need a twin");
  if (m.audience === "adult" && !m.fermi) errors.push("adult missions need a fermi estimate");
  return errors;
}

export function validateMission(m, schema) { return [...validateSchema(m, schema), ...crossCheck(m)]; }

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const schema = JSON.parse(readFileSync(join(root, "missions/schema.json"), "utf8"));
  const files = process.argv.slice(2).length ? process.argv.slice(2)
    : readdirSync(join(root, "missions")).filter(f => f.endsWith(".json") && f !== "schema.json" && f !== "index.json").map(f => join(root, "missions", f));
  const index = JSON.parse(readFileSync(join(root, "missions/index.json"), "utf8"));
  let bad = 0;
  for (const f of files) {
    let m; try { m = JSON.parse(readFileSync(f, "utf8")); } catch (e) { console.log("FAIL " + f + ": invalid JSON"); bad++; continue; }
    const errs = validateMission(m, schema);
    if (!process.argv.slice(2).length && !index.missions.includes(m.id)) errs.push("not listed in missions/index.json");
    if (errs.length) { bad++; console.log("FAIL " + f.split("/").pop() + "\n  - " + errs.join("\n  - ")); }
    else console.log("ok   " + f.split("/").pop());
  }
  if (bad) { console.log(bad + " mission file(s) failed"); process.exit(1); }
  console.log("All " + files.length + " missions valid.");
}
