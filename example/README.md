# Folio Studio — example

The full studio UI, rebuilt on the headless core. It is the preview *and* the proof: every panel, button and editor here talks to the studio only through the public `createStudio()` API (see `../README.md` for the API reference). No core internals are imported — `npm test` greps for that.

## Run

```sh
npm install   # from the repo root; vendors the engine
npm start     # http://localhost:5173/example/
```

## Layout

- `index.html` — the shell markup (topbar with document name and panel toggles, side mode rail, left/right panels, stage bar, status bar, mobile bottom nav, toast) and the import map for the vendored engine.
- `css/studio.css` — the studio look: design tokens, dark topbar + mode rail, white panels, and the mobile rules (bottom nav, slide-over panels).
- `js/main.js` — boots `createStudio('#viewportHost', { autosave: true })`, builds the mode rail (vertical icon tabs) and the mobile bottom nav, wires the stage bar (view/pager/zoom), panel toggles and drawers, status bar and toast, mounts one mode UI at a time and remembers the last mode in localStorage (`folio-studio-mode`).
- `js/icons.js` — the icon library: Lucide-style inline SVGs (self-contained, no CDN), used by the rail, the panel tabs and every button.
- `js/ui.js` — the example's DOM/form toolkit (`h`, `btn`, `iconBtn`, `tabs` — one reusable component for the mode rail and every panel tab bar — `panelTabs`, `selectInput`, `dataForm`, `jsonDataForm`, `toast`, `download`, `pickFile`…).
- `js/designerUI.js` — Add palette, Layers, Pages, Project, inspector (Design/Data/Export). The Data tab is the template data as labelled form inputs (`dataForm`), not raw JSON.
- `js/libraryUI.js` — template gallery + Data/Theme/Export tabs (data as inputs too).
- `js/svgUI.js` — SVG source editor + Data/Export tabs (data as inputs via `jsonDataForm`).
- `js/codeUI.js` — template module editor + Data/Export tabs (data as inputs via `jsonDataForm`).
- `js/specUI.js` — spec (designer project JSON) editor + Export tab.
- `js/exportUI.js` — the shared export panel (PDF/SVG/PNG + extras per mode).

The example enables autosave (`storageKey: 'folio-studio-project'`) and keeps saved designs in localStorage under `folio-studio-saved`, exactly like v1.

On narrow screens (≤ 900px) the mode rail becomes a bottom navigation bar and the side panels become slide-over drawers, toggled from the top bar or by tapping a mode.

## Deploy note — cache-buster

`index.html` loads the stylesheet and `main.js` with a `?v=` query string. Bump it on every change to `example/`, or a browser can run a cached script against a new page (or the reverse) and the whole app breaks, because the shell ids the script expects no longer exist. (That is what happened on the 2 Dec redesign push: a cached old `main.js` ran against the new page, which has no `#modes` nav any more, and died at `nav.append`.)
