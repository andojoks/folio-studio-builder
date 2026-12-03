// Single source of truth for the example's cache-buster (?v= in
// example/index.html). The version is a plain integer string, bumped on
// every change to example/ or the core it loads; test/version-check.mjs
// fails if any ?v= in example/index.html diverges from this constant, so
// a stale script can never silently run against a new page again (P1-37).
export const VERSION = '8';
