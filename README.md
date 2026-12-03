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
studio.on('change', ({ project }) => refreshMyInspector(project));
studio.on('selection', ({ ids, elements }) => highlight(ids));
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
| `fonts` | `[]` | Custom fonts to preload: `[{ family, bytes }]` where `bytes` is a `Uint8Array`/`ArrayBuffer` or a base64 string |
| `autosave` | `false` | Persist the designer project to localStorage on change, restore it on load |
| `storageKey` | `'folio-studio-project'` | localStorage key for autosave |
| `on*` | — | Callbacks, e.g. `onChange`, `onError` (same events as `studio.on`) |

Returns `{ stage, designer, library, svg, code, modes, go, mode, on, off, destroy }`.

### Stage — `studio.stage`

| Method / getter | Meaning |
|---|---|
| `show(doc)` | Render a Folio doc (engine `Folio` document) in the viewport |
| `setPage(i)` / `page` / `pageCount` | Go to a page (0-based), current page, total pages |
| `setZoom(z)` / `zoom` | Zoom factor (0.1–8); `fit()` caps at 2× |
| `setView('design' \| 'pdf')` / `view` | Engine render vs the real PDF in an iframe |
| `fit()` | Zoom to fit the viewport |
| `toPage(ev)` | Page index under a pointer event (marquee/drag use) |
| `setLoading(text)` / `error(text)` | Loading cover / error banner inside the stage |

### Modes — `studio.go(id, payload)`, `studio.mode`, `studio.modes`

`go('library' | 'designer' | 'svg' | 'code' | 'spec', payload)` switches modes. Payloads: designer accepts `{ project | starter | json }`; code accepts `{ template, data, theme, source }`; svg accepts `{ source }`; spec accepts none (it always shows the Designer's current project). `modes` maps ids to `{ id, label }`.

### Designer — `studio.designer`

Project: `newProject()`, `loadProject(project)`, `loadStarter(name)`, `getProject()` (plain JSON), `toJSON()` / `loadProjectJSON(text)`, `setProjectName(name)`, `starterNames` (getter), `toProjectJSON()`.
Pages: `addPage()`, `duplicatePage()`, `deletePage()`, `setPageIndex(i)`, `pageIndex` / `pageCount` / `pages` (getters).
Elements: `addElement(type, over?)`, `addImageFile(file)` / `addImage(dataURL, name?, w?, h?)` (images: PNG/JPEG only, ≤8 MB, downscaled to 2048 px on a side), `replaceImage(id, dataURL)`, `updateElement(id, patch|fn)`, `deleteElements(ids)`, `duplicate()`, `order(kind)` (`front`/`back`/`up`/`forward`/`down`/`backward` — unknown values throw), `reorderElement(id, afterId)` (layers drag-reorder), `align(how)` (`left`/`center`/`hcenter`/`right`/`top`/`middle`/`vcenter`/`bottom` — unknown values throw), `copy()` / `paste()`, `elementById(id)`, `elements`, `selectedElements`, `boundsOf(el)`.
Document options: `getPreset()` / `setPreset(name)` (`strict` | `lenient` | `single-page` | `draft` — see [Document options & presets](#document-options--presets)), `getDocOptions()` / `setDocOption(key, value)` (one override on top of the preset), `scheduleCommit()` (debounced commit for Data-tab edits). `loadTemplate(name, data, theme)` returns the conversion stats and toasts a summary when anything was dropped (see below). `getCorruptAutosave()` / `discardCorruptAutosave()` (see [Autosave](#autosave)).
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
| `change` | `{ project }` (Designer), `{ template }` (Library), `{ label }` (Code/Spec), `{ name }` (SVG) | Any content/state change (rendered doc replaced) |
| `selection` | `{ ids, elements }` | Designer selection changed |
| `page` | `{ page, pageCount }` | Stage page changed |
| `zoom` | `{ zoom }` | Stage zoom changed |
| `view` | `{ view }` | Stage switched design ↔ PDF |
| `mode` | `{ mode }` | Mode switched |
| `history` | `{ canUndo, canRedo }` | Undo stack changed |
| `status` | `{ text }` | Status-line text |
| `toast` | `{ message }` | Core wants the UI to show a message |
| `error` | `{ error }` | Something failed (engine error, bad JSON…) |
| `render` | `{ page, pageCount, selection }` | The stage re-rendered (same doc, new geometry) |
| `elements` | `{ defs }` | A palette element def was registered / unregistered |
| `conversion` | `{ stats, template }` | A library template was converted into a Designer project |
| `requestImage` | `{ id }` | Designer wants an image file for an element (double-click on an image element) |
| `requestPaletteImage` | `{ def, x, y }` | A palette image def was dropped on the stage and needs a file |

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

Fidelity limits, stated honestly: pattern fills (texture tiles) and non-horizontal lines are dropped in conversion; paths and custom polygons are kept as shapes that scale and move with their bounding box (their point/path data is read-only in the inspector); tables arrive as separate shapes and texts, not as table elements; text that does not match any data value stays static. The studio says so when it happens: `designer.loadTemplate()` returns the conversion stats, emits a `conversion` event, and toasts a one-line summary (e.g. "Converted — dropped 3 non-horizontal lines; tables became separate shapes") once per load. The conversion is verified by `test/template-check.mjs` (see `npm test`): for every template it asserts the designer rebuild and the SVG round-trip reproduce the original's exact phrases and text positions (within 2px), so all four tabs render the same document.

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

## Document options & presets

Every document carries a preset plus optional overrides, stored on the project (`preset`, `docOptions`) so they persist in the project JSON and the Spec. The same names and values are used by the JS engine (`Folio` construction / `fromTemplate`) and the PHP port — all three agree.

| Option | Values | Default |
|---|---|---|
| `pagination` | `'auto'` \| `'off'` | `'auto'` |
| `onOverflow` | `'error'` \| `'warn'` \| `'clip'` | per preset |
| `validation` | `'strict'` \| `'lenient'` | `'strict'` |
| `missingFont` | `'error'` \| `'warn'` | per preset |

- `pagination: 'auto'` — content overflowing a page continues onto a new page (text blocks split at a line boundary; tables split between rows, header repeated). `'off'` — no automatic pagination; overflow is governed by `onOverflow`.
- `onOverflow` — what happens when content exceeds a page and pagination is off (or a single unbreakable element exceeds a page even with pagination on). `'error'` throws a named `FolioDocError`; `'warn'` renders what fits, warns, and marks the document overflowed; `'clip'` clips silently (the old behaviour, now explicit and only when chosen).
- `validation: 'strict'` — throws named errors on missing/null/NaN data bound into text, bad grade codes, and wrong option values. `'lenient'` coerces those to `''` with a warning and continues. A `null` bound only to an image (logo/photo/signature) means "no image" and never throws.
- `missingFont: 'error'` throws when the requested family is not registered; `'warn'` falls back to Poppins and warns.

Presets (an explicitly passed option always overrides the preset):

| Preset | Options | For |
|---|---|---|
| `strict` | `validation: strict, pagination: auto, onOverflow: error, missingFont: error` | Production default |
| `lenient` | `validation: lenient, pagination: auto, onOverflow: warn, missingFont: warn` | Forgiving previews |
| `single-page` | `validation: strict, pagination: off, onOverflow: error, missingFont: error` | Documents that must fit one page (certificates, ID cards) — overflow fails loudly instead of silently clipping |
| `draft` | `validation: lenient, pagination: off, onOverflow: clip, missingFont: warn` | Quick drafts |

Existing projects without a stored preset keep working — they get the `strict` default. In the example UI the preset picker and the pagination toggle live in the Designer › Project tab › Document section.

## Autosave

With `autosave: true`, the Designer restores the project from `localStorage` on load and saves on change. If the saved JSON is corrupt, the studio keeps the raw string aside under `<storageKey>.corrupt-<date>`, tells you (toast + a notice in the Project tab), and **pauses autosave** until you discard it — the old behaviour silently threw the corrupt save away and overwrote it on the next commit. The same applies to the example's saved-designs list (`folio-studio-saved`). Use `designer.getCorruptAutosave()` / `designer.discardCorruptAutosave()` to inspect and clear it.

## Library vs Designer data

The Library and the Designer each keep their own copy of a template's data, and they do not sync back. Library data and theme overrides are saved in the browser per template (`folio.library.v1`); opening a template in the Designer copies the Library data over once. Editing data in the Designer Data tab commits (debounced) and autosaves; editing in the Library does not touch the Designer project, and vice versa. The UI says so in both tabs.

## Security notes

- **SVG sanitising.** Engine-produced SVG can carry a user-supplied `<script>`, `<style>`, `<foreignObject>`, `on*` attribute or `javascript:` link verbatim (verified by PoC in `test/svg-sanitize.mjs`). Every SVG string is passed through `sanitizeSvg()` (exported from the public entry) before it reaches `innerHTML` — in the Stage, in SVG mode before parsing, and in the Library/Pages thumbnails.
- **Code tab.** Template modules run as JavaScript in the studio page, with its full privileges (localStorage, network). Only run modules you trust. Running user modules in a sandboxed iframe/worker is a planned follow-up, not yet implemented.
- **Exports after a failed run.** A failed run clears the last good document in Code/SVG/Spec/Designer mode, so exports refuse with a clear error instead of silently shipping stale output.

## Development

```sh
npm install   # also runs scripts/vendor.mjs (copies the pinned engine into vendor/)
npm test      # node --check on every core + example file, re-vendor, smoke test
npm start     # zero-dep static server on :5173, serves the example
```

## Deploying

**Hosting decision: GitHub Pages is the host.** The live site is deployed by `.github/workflows/pages.yml` (push to `main` or manual dispatch); `npm test` runs in that workflow before the staging step, so a failing test gates the deploy. There is no Vercel deployment — `vercel.json` was removed in 2.1.0 rather than left undecided.

The engine dependency is pinned over **HTTPS** in `package.json` (`git+https://github.com/andojoks/folio-studio-js.git#<commit>`) and `package-lock.json` — never let the lockfile revert to an SSH URL. To upgrade the engine, update the commit hash in both files (keep the `git+https://` prefix) and re-run `npm install`.

`npm test` is hermetic: it does not re-run `scripts/vendor.mjs` (the vendored engine comes from `npm ci` / `npm run vendor`). If `vendor/` is missing, the smoke test fails with a clear message telling you to run `npm run vendor` first.

### Rollback

There is no separate staging environment; rollback is a revert + push:

1. `git revert <bad-commit>` (or reset the file to the last good version) on `main`.
2. Push to `main`. The Pages workflow runs the tests, then deploys — a new build takes several minutes to reach the live site. Never re-run a failed Pages run; a manual dispatch works.
3. Verify the live site loads at <https://andojoks.github.io/folio-studio-builder/> and check the version in the page (the `?v=` cache-buster in `example/index.html` must match `VERSION` in `js/version.js` — `npm test` enforces this).
4. If the live site is broken for users in the meantime, the in-page error banner is the only error surface; there is no Sentry, analytics, or uptime check yet (a simple uptime check on the live URL is the next step, not yet set up).

### Cache-buster discipline

`example/index.html` carries `?v=<n>` on its CSS and on `main.js`; the value must equal the single `VERSION` constant in `js/version.js`, and `test/version-check.mjs` fails if it diverges. Bump `VERSION` (and the `?v=` values) on every change to `example/` or the core it loads. Modules `main.js` imports are fetched unversioned — the test is the enforcement until a build step generates the version from a content hash.

## Upgrading from v1

Breaking: `createStudio()` no longer injects the shell (topbar, panels, status bar, toast) and the return value is the API above, not `{ ctx, go, modes, stage, root }`. If you relied on the injected UI, run the [`example/`](./example/README.md) instead — it is the same UI, built on this API — or build your own UI against the API reference above. The localStorage keys `folio-studio-project` (autosave) and `folio-studio-mode` (example's last mode) are unchanged, so existing saved designs still open.

## License

MIT — see `LICENSE`.
