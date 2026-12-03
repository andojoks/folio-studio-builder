// Library UI for the example: template gallery + data/theme/export tabs.
// Driven entirely by the headless Library controller (studio.library).
import { h, clear, section, tabs, btn, row, dataForm, debounce, colorInput, toast, selectInput } from './ui.js';
import { sanitizeSvg } from '../../js/app.js';
import { exportPanel } from './exportUI.js';
import { ingestFile, ingestUrl, makeAsset, nameFromUrl, assetFormOpts } from './assets.js';

export function mountLibraryUI(studio, els) {
  const lib = studio.library;
  const { left, right, topActions, stageExtra } = els;
  let tab = 'data';
  const thumbs = new Map();
  const subs = [];
  const on = (ev, cb) => { studio.on(ev, cb); subs.push([ev, cb]); };

  stageExtra.append(h('span', { class: 'hint', style: { margin: 0 } }, 'Edit the data on the right — the preview updates live.'));

  const cards = h('div', { class: 'cards' });
  const drawCards = () => {
    if (!lib.getData()) return;
    clear(cards);
    for (const t of lib.getTemplates()) {
      const th = h('div', { class: 'thumb' }, thumbs.has(t.name) ? '' : h('span', { class: 'ph' }, 'Rendering…'));
      if (thumbs.has(t.name)) th.innerHTML = sanitizeSvg(thumbs.get(t.name));
      cards.append(h('button', { class: 'card' + (t.name === lib.getName() ? ' on' : ''), onclick: () => { lib.selectTemplate(t.name); drawCards(); drawRight(); } },
        th, h('div', { class: 'meta' }, h('b', null, t.title), h('span', null, t.description))));
      if (!thumbs.has(t.name)) setTimeout(() => {
        try { const svg = lib.templateSVG(t.name); thumbs.set(t.name, svg); th.innerHTML = sanitizeSvg(svg); }
        catch (e) { th.textContent = 'preview failed'; }
      }, 30);
    }
  };
  left.append(h('div', { class: 'p-head' }, 'Templates'), cards);

  const body = h('div');
  const drawBody = () => {
    if (!lib.getData()) return;
    clear(body);
    const t = lib.getTemplate(lib.getName());
    if (tab === 'data') {
      body.append(h('div', { class: 'p-body' },
        h('p', { class: 'hint' }, `Every field of the “${t.title}” template. Changes render instantly; nothing is uploaded anywhere.`),
        h('p', { class: 'hint' }, 'Library data is saved in this browser per template, so it survives a reload. It is a separate copy from the Designer’s data — opening this template in the Designer copies the data over once; later edits in either place do not sync back.'),
        dataForm(lib.getData(), () => lib.touch(), assetFormOpts(studio)),
        h('div', { class: 'btns' }, btn('Reset to sample data', () => { lib.resetData(); drawBody(); }, 'sm'))));
    } else if (tab === 'assets') {
      // The asset gallery: reusable images (school logos, profile photos,
      // signatures) that live in the designer project, so they persist and
      // travel with the Spec. External URLs are fetched and embedded at
      // ingest, so they work in the preview and in PDF export.
      const d = studio.designer;
      const assets = d.getAssets();
      const grid = h('div', { class: 'assets-grid' });
      if (!assets.length) grid.append(h('p', { class: 'hint' }, 'No assets yet. Upload a school logo, a profile photo or a signature — they are embedded in the project, so they work in the preview and in PDF export.'));
      for (const a of assets) {
        grid.append(h('div', { class: 'asset-card' },
          h('div', { class: 'asset-thumb' }, h('img', { src: a.src, alt: a.name })),
          h('div', { class: 'asset-meta' }, h('b', null, a.name), h('span', { class: 'kind' }, a.kind), h('span', { class: 'dims' }, `${a.w}×${a.h}`)),
          btn('Delete', () => { d.removeAsset(a.id); }, 'sm danger')));
      }
      const kindSel = selectInput('logo', [['logo', 'Logo'], ['photo', 'Photo'], ['signature', 'Signature'], ['other', 'Other']], () => {});
      const urlInput = h('input', { type: 'text', placeholder: 'https://…/logo.png' });
      const fileInput = h('input', { type: 'file', accept: 'image/png,image/jpeg', hidden: true, onchange: async () => {
        const f = fileInput.files[0]; if (!f) return;
        try {
          const { src, w, h } = await ingestFile(f);
          d.addAsset(makeAsset({ name: f.name.replace(/\.[^.]+$/, ''), kind: kindSel.value, src, url: '', w, h }));
        } catch (e) { toast(e.message, 4000); }
        fileInput.value = '';
      }});
      body.append(h('div', { class: 'p-body' },
        h('p', { class: 'hint' }, 'Reusable images for this project — school logos, profile photos, signatures. Pick them from any image field (Gallery…), or use them in the Designer.'),
        grid,
        h('div', { class: 'add-asset' },
          btn('Upload…', () => fileInput.click(), 'sm'),
          urlInput,
          btn('Add by URL', async () => {
            const u = urlInput.value.trim(); if (!u) return;
            try {
              const { src, w, h } = await ingestUrl(u);
              d.addAsset(makeAsset({ name: nameFromUrl(u), kind: kindSel.value, src, url: u, w, h }));
              urlInput.value = '';
            } catch (e) { toast(e.message, 4000); }
          }, 'sm'),
          kindSel),
        fileInput,
        h('p', { class: 'hint' }, 'Uploads and URLs are embedded as data — nothing is hot-linked, so exports keep working.')));
    } else if (tab === 'theme') {
      const names = Object.keys(t.themes || {});
      const custom = lib.getCustomThemes();
      const customNames = Object.keys(custom);
      const cur = lib.getTheme() || {};
      const isCustom = lib.isCustomTheme(lib.getThemeName());
      if (!names.length && !customNames.length) { body.append(h('div', { class: 'p-body' }, h('p', { class: 'hint' }, 'This template has no themes.'))); return; }
      const saveName = h('input', { type: 'text', placeholder: 'My theme name…' });
      body.append(section('Theme',
        h('div', { class: 'chips' }, names.map(n => h('button', { class: 'chip' + (n === lib.getThemeName() ? ' on' : ''), onclick: () => { lib.setTheme(n); drawBody(); } }, n))),
        customNames.length ? h('div', { class: 'chips' }, customNames.map(n => h('span', { class: 'chip-wrap' },
          h('button', { class: 'chip custom' + (n === lib.getThemeName() ? ' on' : ''), onclick: () => { lib.setTheme(n); drawBody(); } }, n),
          h('button', { class: 'chip-x', title: `Delete the custom theme “${n}”`, onclick: () => { if (lib.deleteCustomTheme(n)) { toast(`Deleted the custom theme “${n}”.`); drawBody(); } } }, '✕')))) : null,
        isCustom ? h('p', { class: 'hint' }, 'Custom theme — edits below are saved into it.') : null,
        h('div', { class: 'swatches' }, Object.keys(cur).filter(k => /^#/.test(cur[k])).map(k =>
          h('label', null, colorInput(cur[k], (v) => { lib.setThemeOverride(k, v); }), k))),
        h('p', { class: 'hint' }, isCustom ? 'Tweak individual colours; they are saved into this custom theme.' : 'Tweak individual colours; they override the selected preset.'),
        h('div', { class: 'btns' }, btn('Reset colours', () => { lib.resetTheme(); drawBody(); }, 'sm')),
        h('div', { class: 'sub' }, 'Save current colours as…'),
        h('div', { class: 'add-field' }, saveName, btn('Save', () => {
          const n = saveName.value.trim();
          if (!n) return;
          if (!lib.saveCustomTheme(n, lib.getTheme())) { toast('That name is already a preset theme — pick another name.', 3500); return; }
          saveName.value = '';
          drawBody();
        }, 'sm')),
        h('p', { class: 'hint' }, 'A custom theme is saved in this browser and appears for this template.')));
    } else {
      body.append(exportPanel({ exporter: lib, extras: [
        btn('Edit this template’s code →', () => studio.go('code', lib.getTemplateContext())),
        btn('Open in Designer →', () => studio.go('designer', { ...lib.getTemplateContext(), force: true })),
        btn('Open as SVG →', () => studio.go('svg', { ...lib.getTemplateContext(), force: true })),
        btn('Copy data as JSON', async () => { await navigator.clipboard.writeText(JSON.stringify(lib.getData(), null, 2)); toast('Data copied'); })] }),
      h('div', { class: 'p-body' }, h('p', { class: 'hint' }, 'Tip: the same data object works in Node: ', h('code', null, `Folio.fromTemplate('${lib.getName()}', data)`), '.')));
    }
  };
  const drawRight = () => {
    if (!lib.getData()) return;
    const bar = tabs([['data', 'Data', 'database'], ['assets', 'Assets', 'image'], ['theme', 'Theme', 'palette'], ['export', 'Export', 'download']], tab, (id) => { tab = id; drawBody(); });
    clear(right); right.append(bar, body); drawBody();
  };
  drawRight();

  on('change', () => {
    drawCards();
    // P1-26: never rebuild the right panel while the user is typing in
    // it — the rebuild destroys the focused input. (Code/SVG UIs already
    // guard the same way; Library and the Designer inspector did not.)
    if (!right.contains(document.activeElement)) drawRight();
  });

  drawCards();
  return () => { for (const [ev, cb] of subs) studio.off(ev, cb); };
}
