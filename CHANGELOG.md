# Changelog

## 2.1.0 — 2026-12-03

A production-readiness release: toggleable auto-pagination + document
presets (new feature, hence the minor bump), plus the fixes from the
production-readiness audit. No breaking API changes — existing projects
without a stored preset keep working (they get the `strict` default).

### New: document options & presets

Document options, identical in name and value in the JS engine, the
builder, and the PHP port: `pagination` (`'auto'` | `'off'`, default
`'auto'`), `onOverflow` (`'error'` | `'warn'` | `'clip'`), `validation`
(`'strict'` | `'lenient'`, default `'strict'`), `missingFont`
(`'error'` | `'warn'`). Presets — `strict` (production default),
`lenient`, `single-page` (must fit one page; overflow fails loudly),
`draft` — with any explicitly passed option overriding the preset.
Stored on the project (`preset`, `docOptions`), so they persist in the
project JSON and the Spec; picked in the Designer › Project tab ›
Document section. `buildDoc` honours them: auto-pagination splits text
blocks at a line boundary and tables between rows (header repeated);
`'off'` + `onOverflow` governs the rest; strict validation throws
named `FolioDocError`s on missing/null/NaN bound data and bad grade
codes; missing fonts throw or fall back to Poppins per `missingFont`.

### Fixed

- **P0-2** — `package.json` now has `main`, `exports` (`".": "./js/app.js"`)
  and `files`, and a publish workflow (`.github/workflows/publish.yml`,
  release/manual only, tests first). The README import now resolves.
  Nothing was published.
- **P0-8** — malformed/empty projects fail clearly instead of crashing
  the stage: `loadProject()` / `parseSpec()` validate the shape (object,
  non-empty `pages`, each page an `elements` array) and `stage.render()`
  guards against an empty document.
- **P0-9** — a corrupt autosave is kept aside under
  `<key>.corrupt-<date>`, the user is told, and autosave pauses until
  they discard it — it is never silently overwritten. Same for the
  corrupt saved-designs map in the example.
- **P0-10** — Data-tab edits are committed (debounced, via
  `scheduleCommit()`) so they autosave. Library data/theme overrides
  are now persisted per template (`folio.library.v1`); the Library /
  Designer data-copy split is documented in the UI and the README.
- **P1-18** — template-conversion fidelity loss is surfaced:
  `loadTemplate()` returns the stats, emits `conversion`, and toasts a
  one-line summary once per load; SVG mode toasts when a multi-page
  template loses pages 1+, and the SVG tab says so.
- **P1-19** — PoC confirmed the engine preserves `<script>`, `<style>`,
  `<foreignObject>`, `on*` and `javascript:` hrefs in exported SVG.
  `sanitizeSvg()` (one shared sanitiser, exported from the public
  entry) now strips them before every `innerHTML` assignment, in SVG
  mode before parsing, and in the Library/Pages thumbnails.
- **P1-20** — Code tab shows a visible warning that template modules
  run unsandboxed with the studio's privileges; `load()` checks the
  fetch status; `go()` surfaces mode-activation rejections via the
  banner + `error` event instead of an unhandled rejection. Sandboxed
  execution (iframe/worker) remains a follow-up.
- **P1-21** — `align` accepts `center`/`middle`, `order` accepts
  `forward`/`backward`, and both (plus `go()`) throw on unknown values.
  `createStudio()` now implements the documented `fonts` option and
  `on*` callbacks. The events table and payloads in the README and the
  `app.js` header now match what is actually emitted; `setZoom` clamps
  to 0.1–8 as documented. The example listens to `error` (toast).
- **P1-22** — codegen renders every filter the Designer previews
  (`title`, `fixed`, `number`, `currency`, `date` as well as
  `upper`/`lower`); `toTemplateModule()` re-measures from a fresh
  `buildDoc` instead of the last render's heights.
- **P1-23** — a failed run clears the last good document in
  Code/SVG/Spec/Designer mode, and exporters throw a clear error
  instead of shipping stale output. `SvgMode.getDoc()` wraps its
  JSON parse.
- **P1-24** — history snapshots store the page and selection, and
  undo restores them; consecutive arrow-key nudges coalesce into one
  history entry.
- **P1-25** — one shared image validation helper (PNG/JPEG, ≤8 MB,
  downscaled to 2048 px on a side) for the Designer path and asset
  ingest; decode failures are caught and toasted on drop/paste/
  palette-click; history is capped by bytes (8 MB total); autosave
  quota failure is surfaced once instead of swallowed.
- **P1-26** — the Library right panel (and the Designer inspector's
  Data tab) no longer rebuilds while the user is typing in it.
- **P1-27** — accessibility: `:focus-visible` outlines on buttons,
  tabs, palette, rail, layers/pages and drag handles; layers and pages
  are keyboard-operable (Enter/Space + Ctrl+Arrow reorder); drag
  handles are sliders with keyboard resize; icon buttons carry
  `aria-label`, tabs `aria-selected`, snap/toggles `aria-pressed`,
  toast `role="status"`, banner `role="alert"`, code editor labelled;
  Esc closes mobile drawers and the gallery modal (focus returned).
- **P1-28** — Pages thumbnails are cached per project revision
  (`toSVGsCached()`) and re-render on a slower cadence than the
  inspector; the code editor debounces highlighting for files over
  20 KB.
- **P1-31** — CI: a push/PR test workflow (`.github/workflows/test.yml`)
  and `npm test` in `pages.yml` before staging, gating the deploy.
- **P1-37** — `VERSION` in `js/version.js` is the single source for the
  `?v=` cache-buster (now v=8); `test/version-check.mjs` fails if any
  `?v=` in `example/index.html` diverges.
- **P1-38** — hosting decided: GitHub Pages is the host; `vercel.json`
  removed.
- **P1-40** — rollback procedure documented in the README (revert +
  push, verify live, never re-run a failed Pages run); no monitoring
  yet — a simple uptime check is noted as the next step.
- **P1-45** — tests added: `test/doc-options.mjs` (presets, pagination,
  validation, missing fonts), `test/svg-sanitize.mjs` (PoC + sanitiser),
  `test/production.mjs` (undo/page restore, arrow coalescing, corrupt
  autosave, stale-export guards, conversion stats, image validation),
  `test/version-check.mjs` (cache-buster, entry point, docs). `npm test`
  no longer re-runs the vendor step, so it is hermetic/offline-safe.
- The stray diagnostic `diag-theme-layout.mjs` moved to `scripts/`.
- The example's blocking `confirm()`/`prompt()` calls (replace starter,
  font family name, delete saved design) are replaced with inline
  two-step confirms and fields.

### Known issues / deliberately left out

- **"Page 1/2" status-bar bug — open, not fixed.** It was not located
  in static code (Designer status and pager derive from the same
  document); the most plausible live cause is `app.js` `go()` calling
  `stage.setView('design')`, which re-renders the previous mode's doc
  and emits `page` before the new mode's `activate()` renders — a
  transient stale count. No fix was guessed; it needs a live repro.
- **Sandboxed Code-tab execution** (iframe/worker) is documented as a
  follow-up, not implemented in this round.
- **No DOM/browser test harness.** There is no jsdom/happy-dom in this
  repo and `npm install` was out of scope, so the new tests use
  hand-rolled DOM stubs (Node-only, like the existing suite). Mobile
  layout and full keyboard flows are still only verified by hand.
- **No monitoring.** No Sentry/analytics/uptime check; the README
  records the rollback procedure and notes an uptime check as the next
  step.
- **No PR preview workflow** for Pages (push-to-main + dispatch only);
  unchanged from before.

## 2.0.0 — 2026-12-02

Headless builder v2: `createStudio()` builds only the stage viewport;
the full studio UI lives in `example/` on the public API. See the
README "Upgrading from v1".
