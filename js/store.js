// Everything stays in this browser (localStorage). No accounts, no servers.
const KEY = "fpl:v1";
export function load() { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } }
export function save(data) { try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch (e) { return false; } }
export function clearAll() { try { localStorage.removeItem(KEY); } catch (e) { /* storage unavailable */ } }
