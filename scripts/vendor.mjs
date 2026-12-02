// Vendor the installed @andojoks/folio-studio-js package into vendor/ so the
// studio can run as plain static files — no build step, no bundler, and the
// same layout locally and on Vercel (which does not serve node_modules as
// static assets). Runs on postinstall and as the Vercel build command.
import { cp, rm, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(import.meta.url)) + '/..';
const src = path.join(root, 'node_modules/@andojoks/folio-studio-js');
const dest = path.join(root, 'vendor/folio-studio-js');

await rm(dest, { recursive: true, force: true });
await mkdir(dest, { recursive: true });
for (const dir of ['src', 'templates', 'fonts']) {
  await cp(path.join(src, dir), path.join(dest, dir), { recursive: true });
}
console.log('vendored @andojoks/folio-studio-js -> vendor/folio-studio-js/');
