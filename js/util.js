// Pure helpers shared by the core. No DOM, no imports, no side effects.
export const debounce = (fn, ms = 120) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const clone = (o) => JSON.parse(JSON.stringify(o));
export const uid = () => Math.random().toString(36).slice(2, 9);

/** Deterministic JSON for any value (object keys sorted), so the same
 *  template + data + theme always produces the same string. */
export function stableKey(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(stableKey).join(',') + ']';
  return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + stableKey(value[k])).join(',') + '}';
}
/** Identity of a template selection: name + theme (the geometry-determining
 *  parts). Data syncs separately, so tweaking data never wipes element edits;
 *  an explicit reload (payload.force) re-converts from scratch. */
export const templateKey = (name, theme) => stableKey([name, theme]);
