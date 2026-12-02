// Pure helpers shared by the core. No DOM, no imports, no side effects.
export const debounce = (fn, ms = 120) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const clone = (o) => JSON.parse(JSON.stringify(o));
export const uid = () => Math.random().toString(36).slice(2, 9);
