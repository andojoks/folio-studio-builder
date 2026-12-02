# folio-studio-builder

Folio Studio — the sample document studio for the [Folio engine](https://github.com/andojoks/folio-studio-js). Library, Designer, SVG and Code modes, PDF/SVG/PNG export, all running on the engine package. No build step, no bundler: plain static files.

## Run it

```bash
npm install   # installs @andojoks/folio-studio-js from GitHub and vendors it (postinstall)
npm start     # node serve.js — http://localhost:5173
```

## Use it as a package

Mount the studio into any element on any page:

```html
<link rel="stylesheet" href="css/studio.css">
<script type="importmap">
{ "imports": {
  "@andojoks/folio-studio-js": "./vendor/folio-studio-js/src/index.js",
  "@andojoks/folio-studio-js/": "./vendor/folio-studio-js/"
} }
</script>
<div id="studio"></div>
<script type="module">
  import { createStudio } from './js/app.js';
  const studio = await createStudio('#studio');   // or an element, and { mode: 'designer' }
  studio.go('designer');                          // switch mode: library | designer | svg | code
</script>
```

`createStudio(mount, options)` returns `{ ctx, go, modes, stage, root }`. `options.mode` picks the starting mode (otherwise the last-used mode from localStorage, defaulting to `library`). One studio per page is supported: the modes keep their state in module singletons and the last-used mode is remembered in localStorage, so two instances on one page would share both.

## How the engine is wired

The studio does **not** contain the engine. It imports `@andojoks/folio-studio-js`, and `scripts/vendor.mjs` copies the installed package's `src/`, `templates/` and `fonts/` into `vendor/folio-studio-js/` — that copy is what the browser loads (see the import map in `index.html`). The vendor step runs on `postinstall`, so it also runs on Vercel, which does not serve `node_modules/` as static files. `vendor/` and `node_modules/` are git-ignored; the engine lives only in its own repo.

## Deploy (Vercel)

This repo is a static site. `vercel.json` sets the build command to `npm run vendor` (Vercel runs `npm install` first, which installs the engine package from GitHub — no registry token needed for a public repo). Point a Vercel project at this repo and deploy.

The engine dependency is declared as a `git+https://` URL pinned to a commit, and `package-lock.json` records the same HTTPS URL on purpose: Vercel installs with `npm ci`, which clones the recorded URL, and it has no SSH key for GitHub — an SSH URL there would fail the build. If you run `npm install` locally and it rewrites the lockfile entry back to SSH, restore the HTTPS form before committing.

## Testing

```bash
npm test   # syntax-checks every studio module, re-vendors, and runs test/smoke.mjs:
           # the vendored engine renders a PDF, no file references ../folio/,
           # and createStudio is exported with no window.studio global
```

## License

MIT. The bundled fonts are OFL-licensed (see the engine package).
