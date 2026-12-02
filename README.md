# Folio Studio — headless document-studio builder

**Try it live:** [andojoks.github.io/folio-studio-builder](https://andojoks.github.io/folio-studio-builder/) — the full studio UI from [`example/`](./example/README.md), running in your browser.

The Folio Studio builder, v2. It is **headless**: `createStudio()` builds only the stage viewport inside the container you give it and hands you an API object. You bring your own UI — topbar, panels, buttons, inspector — and wire them to the API, Google Maps style. The full studio UI from v1 lives in [`example/`](./example/README.md) as the proof that every operation is supported by the public API.

## Install

```sh
npm install @andojoks/folio-studio-builder
```

Depends on `@andojoks/folio-studio-js` (the engine), pinned to a Git commit over HTTPS — see [Deploying](#deploying) before touching the dependency URL.

## Usage (Google-Maps style)

```js
import { createStudio } from '@andojoks/folio-studio-builder';

const studio = await createStudio(document.getElementById('viewport'), {
  mode: 'designer',          // 'library' | 'designer' | 'svg' | 'code'
  starter: 'Certificate',    // designer starter, or pass { project } instead
  autosave: true,            // opt-in localStorage restore/save (default false)
  storageKey: 'folio-studio-project'
});

// Your own UI, your own buttons:
document.getElementById('undo').onclick = () => studio.designer.undo();
document.getElementById('pdf').onclick = () => {
  const bytes = studio.designer.toPDF();          // Uint8Array — you decide what to do with it
  download('design.pdf', bytes, 'application/pdf');
};
studio.on('change', () => refreshMyInspector(studio.designer.getProject()));
studio.on('selection', ({ selection }) => highlight(selection));
```

Two `createStudio()` calls on one page are independent — all state is per-instance; nothing lives in module globals, and the core never touches your DOM outside the stage container.

## API reference

### `createStudio(container, options)` → `studio`

`container` is an element or selector. `options`:

| Option | Default | Meaning |
|---|---|---|
| `mode` | `'library'` | Mode to activate first |
| `project` | — | Designer project JSON to load |
| `starter` | — | Designer starter name (`Certificate`, `Invoice`…), used when no `project`/autosave |
| `fonts` | `[]` | Custom fonts to preload |
| `autosave` | `false` | Persist the designer project to localStorage on change, restore it on load |
| `storageKey` | `'folio-studio-project'` | localStorage key for autosave |
| `on*` | — | Callbacks, e.g. `onChange`, `onError` (same events as `studio.on`) |

Returns `{ stage, designer, library, svg, code, modes, go, mode, on, off, destroy }`.

### Stage — `studio.stage`

| Method / getter | Meaning |
|---|---|
| `show(doc)` | Render a Folio doc (engine `Folio` document) in the viewport |
| `setPage(i)` / `page` / `pageCount` | Go to a page (0-based), current page, total pages |
| `setZoom(z)` / `zoom` | Zoom factor (0.1–8) |
| `setView('design' \| 'pdf')` / `view` | Engine render vs the real PDF in an iframe |
| `fit()` | Zoom to fit the viewport |
| `toPage(ev)` | Page index under a pointer event (marquee/drag use) |
| `setLoading(text)` / `error(text)` | Loading cover / error banner inside the stage |

### Modes — `studio.go(id, payload)`, `studio.mode`, `studio.modes`

`go('library' | 'designer' | 'svg' | 'code' | 'spec', payload)` switches modes. Payloads: designer accepts `{ project | starter | json }`; code accepts `{ template, data, theme, source }`; svg accepts `{ source }`; spec accepts none (it always shows the Designer's current project). `modes` maps ids to `{ id, label }`.

### Designer — `studio.designer`

Project: `newProject()`, `loadProject(project)`, `loadStarter(name)`, `getProject()` (plain JSON), `toJSON()` / `loadProjectJSON(text)`, `setProjectName(name)`, `starterNames` (getter), `toProjectJSON()`.
Pages: `addPage()`, `duplicatePage()`, `deletePage()`, `setPageIndex(i)`, `pageIndex` / `pageCount` / `pages` (getters).
Elements: `addElement(type, over?)`, `addImageFile(file)` / `addImage(dataURL, name?, w?, h?)`, `replaceImage(id, dataURL)`, `updateElement(id, patch|fn)`, `deleteElements(ids)`, `duplicate()`, `order(kind)` (`front`/`back`/`forward`/`backward`), `reorderElement(id, afterId)` (layers drag-reorder), `align(how)` (`left`/`center`/`right`/`top`/`middle`/`bottom`), `copy()` / `paste()`, `elementById(id)`, `elements`, `selectedElements`, `boundsOf(el)`.
Selection & history: `select(ids)` / `selection` (getter), `undo()` / `redo()`, `canUndo` / `canRedo` (getters), `commit()` (record a history step after `updateElement` drags).
Project data & style: `setProjectData(data)` / `setData(data)` (alias) / `getData()`, `setPageSize(w, h)` / `pageSize` / `pagePresets` (e.g. `setPageSize(...pagePresets.A4)`), `swapOrientation()`, `setPageBackground(paint)` (current page), `setSnap(bool)` / `getSnap()`.
Fonts: `addCustomFont(name, bytes)` / `addFont(name, bytes)` (alias), `fontFamilies()` / `fontWeights(family)` (methods).
Exports (all return data — never download): `toPDF()`, `toSVG(page?, {live})`, `toSVGs({live})`, `toPNG(page, scale)`, `toTemplateModule()`, `toSvgTemplates()`, `slug` (getter).

### Library — `studio.library`

`selectTemplate(name)`, `getTemplates()` / `getTemplate(name)`, `templateSVG(name)` (thumbnail SVG), `getData()` / `setData(data)` / `touch()` / `resetData()`, `setTheme(name, overrides?)` / `setThemeOverride(key, value)` / `resetTheme()` / `getThemeName()` / `getThemeOverrides()`, `getDoc()`, `toPDF()` / `toSVG()` / `toSVGs()` / `toPNG()`.

### SVG mode — `studio.svg`

`setSource(svgText)`, `setData(jsonText)`, `loadBlank()`, `loadMenu()`, `loadFile(content, name?)`, `getSource()` / `getData()` / `getName()` / `getDoc()` / `getSvgSource()`, `toPDF()` / `toSVG()` / `toSVGs()` / `toPNG()`.

### Code mode — `studio.code`

`setSource(jsText)`, `setData(jsonText)`, `setOptions(jsonText)`, `run()`, `loadTemplate(name)`, `loadSource(name, source)`, `loadSkeleton()`, `getSource()` / `getLabel()` / `getData()` / `getOptions()` / `getTemplates()` / `getDoc()` / `getTemplateSource()`, `toPDF()` / `toSVG()` / `toSVGs()` / `toPNG()`.

### Spec mode — `studio.spec`

The designer project as JSON — the same spec the PHP port's `Spec::buildDoc` consumes. `setSource(jsonText)`, `run()`, `applyToDesigner()`, `getSource()` / `getName()` / `getDoc()`, `toPDF()` / `toSVG()` / `toSVGs()` / `toPNG()`. Activating the tab loads the Designer's current project; it reloads only when the project changed, so edits made in the Spec tab survive switching away and back. Editing the JSON and running previews it live (like the Code tab); `Apply to Designer` loads the spec into the Designer tab.

### Events — `studio.on(event, cb)` / `studio.off(event, cb)`

| Event | Payload | When |
|---|---|---|
| `change` | `{ mode }` | Any content/state change (rendered doc replaced) |
| `selection` | `{ selection }` | Designer selection changed |
| `page` | `{ page, pageCount }` | Stage page changed |
| `zoom` | `{ zoom }` | Stage zoom changed |
| `view` | `{ view }` | Stage switched design ↔ PDF |
| `mode` | `{ mode }` | Mode switched |
| `history` | `{ canUndo, canRedo }` | Undo stack changed |
| `status` | `{ text }` | Status-line text |
| `toast` | `{ message }` | Core wants the UI to show a message |
| `error` | `{ message }` | Something failed (engine error, bad JSON…) |
| `render` | `{ mode }` | The stage re-rendered (same doc, new geometry) |
| `requestImage` | `{ id }` | Designer wants an image file for an element (double-click on an image element) |

### IO boundary

Core methods take and return **data** — strings, plain JSON, data URLs, `Uint8Array`. `File` objects are accepted as input where sensible (`addImageFile`, `addFont`). The core never opens a file picker, never triggers a download, never calls `prompt()`/`confirm()`, and never writes to localStorage unless `autosave: true`. Your UI owns picking, downloading and confirming.

## The example

[`example/`](./example/README.md) recreates the full v1 studio UI — topbar, mode nav, Add palette, Layers (drag-reorder, hide/lock), Pages, Project (starters/open/save/save-in-browser), inspector tabs (Design/Data/Export), code/SVG editors, library gallery with data/theme tabs, stage bar, status bar, toast — using **only** the public entry (`createStudio`). It imports no core internals; `npm test` greps for that. Serve it with `npm start` (`http://localhost:5173/example/`) — the repo root redirects there — or try it live at [andojoks.github.io/folio-studio-builder](https://andojoks.github.io/folio-studio-builder/).

## Templates across modes

The Library selection is the current template. Switching tabs carries it into the other modes — or use the Export tab's **Open in Designer** / **Open as SVG** buttons (next to **Edit this template's code**):

- **Designer** — the template is converted into an editable project (`designer.loadTemplate(name, data, theme)`, via `projectFromTemplate` in `js/template-import.js`): the rendered document's element tree becomes designer elements, one page per document page, and text that matches a data value is rebound to `{{path}}` (or `{{path | upper|lower|title}}`), so editing data in the Data tab updates it.
- **SVG** — the template is rendered as live-text SVG with the same rebinding (`svg.loadTemplate(name, data, theme)`). SVG mode is single-page by design, so a multi-page template (e.g. transcript) shows page 0 only.
- **Code** — already received the template (`code.loadTemplate(name)`).

Switching away and back does not lose your work: Designer reloads the template only when the template or theme changes — a data change just syncs the data and keeps your element edits (rebound `{{...}}` texts update); SVG likewise keeps your source edits while the template is unchanged. The Export tab's **Open in Designer** / **Open as SVG** buttons always re-convert from scratch. Loading a starter, a blank, a menu or a file explicitly replaces the current document in that mode.

Fidelity limits, stated honestly: pattern fills (texture tiles) and non-horizontal lines are dropped in conversion; paths and custom polygons are kept as shapes that scale and move with their bounding box (their point/path data is read-only in the inspector); tables arrive as separate shapes and texts, not as table elements; text that does not match any data value stays static. The conversion is verified by `test/template-check.mjs` (see `npm test`): for every template it asserts the designer rebuild and the SVG round-trip reproduce the original's exact phrases and text positions (within 2px), so all four tabs render the same document.

## Operation checklist

Every operation the v1 studio offered, and the public-API call the example uses for it:

| Operation | API call |
|---|---|
| Switch mode (Library/Designer/SVG/Code) | `studio.go(id, payload?)` |
| Render the library template / open a template | `library.selectTemplate(name)` → `stage.show(doc)` |
| Edit library data live | mutate `library.getData()`, then `library.touch()` |
| Change theme / tweak a theme colour | `library.setTheme(name)` / `library.setThemeOverride(key, value)` |
| Reset library data / colours | `library.resetData()` / `library.resetTheme()` |
| Edit a template's code | `studio.go('code', { template, data, theme })` → `code.loadTemplate(name)` |
| Open a template in Designer | `studio.go('designer', library.getTemplateContext())` → `designer.loadTemplate(name, data, theme)` |
| Open a template as SVG | `studio.go('svg', library.getTemplateContext())` → `svg.loadTemplate(name, data, theme)` |
| Copy library data as JSON | `JSON.stringify(library.getData())` |
| Add an element (text/box/ellipse/line/star/image/table) | `designer.addElement(type, over?)` / `designer.addImageFile(file)` |
| Select / multi-select | `designer.select(ids)` (click on stage) |
| Drag / resize / rotate / marquee / snap | stage overlay (core) |
| Double-click text to edit | stage overlay (core) |
| Edit element properties | `designer.updateElement(id, patch)` + `designer.commit()` |
| Delete / duplicate / copy / paste | `designer.deleteElements(ids)` / `designer.duplicate()` / `designer.copy()` / `designer.paste()` |
| Bring forward / send backward / to front / to back | `designer.order(kind)` |
| Reorder layers by drag | `designer.reorderElement(id, afterId)` |
| Hide / lock a layer | `designer.updateElement(id, { hidden/locked })` + `commit()` |
| Align elements | `designer.align(how)` |
| Undo / redo | `designer.undo()` / `designer.redo()` (`canUndo`/`canRedo`) |
| Add / duplicate / delete / switch page | `designer.addPage()` / `duplicatePage()` / `deletePage()` / `setPageIndex(i)` |
| Change page size / orientation / background | `designer.setPageSize(w, h)` (preset via `pagePresets`, e.g. `setPageSize(...pagePresets.A4)`) / `swapOrientation()` / `setPageBackground(paint)` |
| Add a custom font | `designer.addFont(name, file)` |
| Edit project data (JSON) | `designer.setProjectData(data)` |
| Load a starter / new project | `designer.loadStarter(name)` / `designer.newProject()` |
| Open / save a project file | `designer.loadProjectJSON(text)` / `designer.toProjectJSON()` |
| Save in browser / open saved | localStorage `folio-studio-saved` (example-owned) + `designer.loadProject(saved)` |
| Export PDF / SVG / PNG / all pages | `designer.toPDF()` / `toSVG()` / `toPNG()` / `toSVGs()` |
| Export template.js / SVG templates / project JSON | `designer.toTemplateModule()` / `toSvgTemplates()` / `designer.toProjectJSON()` |
| View design / PDF | `stage.setView('design' \| 'pdf')` |
| Pager / zoom / fit | `stage.setPage(i)` / `stage.setZoom(z)` / `stage.fit()` |
| Edit SVG source / data | `svg.setSource(text)` / `svg.setData(json)` |
| Open .svg / Menu example / Blank | `svg.loadFile(content, name)` / `svg.loadMenu()` / `svg.loadBlank()` |
| Download SVG source | `svg.getSvgSource()` |
| Edit template module / data / options | `code.setSource(text)` / `code.setData(json)` / `code.setOptions(json)` |
| Load a library template into Code | `code.loadTemplate(name)` |
| New / Run template | `code.loadSkeleton()` / `code.run()` |
| Download template.js | `code.getTemplateSource()` |

## Development

```sh
npm install   # also runs scripts/vendor.mjs (copies the pinned engine into vendor/)
npm test      # node --check on every core + example file, re-vendor, smoke test
npm start     # zero-dep static server on :5173, serves the example
```

## Deploying

`vercel.json` runs `npm run vendor` at build time so the vendored engine exists in the deployment. The engine dependency is pinned over **HTTPS** in `package.json` (`git+https://github.com/andojoks/folio-studio-js.git#<commit>`) and `package-lock.json` — never let the lockfile revert to an SSH URL: Vercel installs with `npm ci` and has no SSH key, so an SSH URL breaks the build. To upgrade the engine, update the commit hash in both files (keep the `git+https://` prefix) and re-run `npm install`.

## Upgrading from v1

Breaking: `createStudio()` no longer injects the shell (topbar, panels, status bar, toast) and the return value is the API above, not `{ ctx, go, modes, stage, root }`. If you relied on the injected UI, run the [`example/`](./example/README.md) instead — it is the same UI, built on this API — or build your own UI against the API reference above. The localStorage keys `folio-studio-project` (autosave) and `folio-studio-mode` (example's last mode) are unchanged, so existing saved designs still open.

## License

MIT — see `LICENSE`.
