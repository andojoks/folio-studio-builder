# Folio Studio — example

The full studio UI, rebuilt on the headless core. It is the preview *and* the proof: every panel, button and editor here talks to the studio only through the public `createStudio()` API (see `../README.md` for the API reference). No core internals are imported — `npm test` greps for that.

## Run

```sh
npm install   # from the repo root; vendors the engine
npm start     # http://localhost:5173/example/
```

## Layout

- `index.html` — the shell markup (topbar, mode nav, left/right panels, stage bar, status bar, toast) and the import map for the vendored engine.
- `css/studio.css` — the studio look (moved from v1's `css/studio.css`).
- `js/main.js` — boots `createStudio('#viewportHost', { autosave: true })`, wires the stage bar (view/pager/zoom), status bar and toast, mounts one mode UI at a time and remembers the last mode in localStorage (`folio-studio-mode`).
- `js/ui.js` — the example's DOM/form toolkit (`h`, `btn`, `tabs`, `selectInput`, `dataForm`, `toast`, `download`, `pickFile`…).
- `js/designerUI.js` — Add palette, Layers, Pages, Project, inspector (Design/Data/Export).
- `js/libraryUI.js` — template gallery + Data/Theme/Export tabs.
- `js/svgUI.js` — SVG source editor + Data/Export tabs.
- `js/codeUI.js` — template module editor + Data/Export tabs.
- `js/exportUI.js` — the shared export panel (PDF/SVG/PNG + extras per mode).

The example enables autosave (`storageKey: 'folio-studio-project'`) and keeps saved designs in localStorage under `folio-studio-saved`, exactly like v1.
