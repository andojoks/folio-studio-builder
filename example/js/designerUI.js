// Designer UI for the example: palette, layers, pages, project, inspector.
// Renders into the shell panels the example owns, driven entirely by the
// headless Designer controller (studio.designer) and its events. Nothing here
// touches the engine or the core internals — every operation goes through the
// controller's public API.
import { h, clear, section, tabs, panelTabs, btn, iconBtn, ic, row, selectInput, toast, download, pickFile, clone, toHex6, dataForm, galleryPickerEl, debounce } from './ui.js';
import { filterElements, groupElements, sanitizeSvg } from '../../js/app.js';
import { exportPanel } from './exportUI.js';
import { assetFormOpts } from './assets.js';

const round = (n, d = 2) => +(+n).toFixed(d);
const ACCENT = '#4f46e5';

export function mountDesignerUI(studio, els) {
  const d = studio.designer;
  const { left, right, topActions, stageExtra } = els;
  let tab = 'design';
  let fields = [];
  let dom = {};
  const subs = [];
  const on = (ev, cb) => { studio.on(ev, cb); subs.push([ev, cb]); };

  // ---- inspector field helpers (live inputs bound to the project) ----
  const live = (el, get) => { fields.push([el, get]); return el; };
  function syncFields() {
    for (const [el, get] of fields) {
      if (document.activeElement === el || !el.isConnected) continue;
      const v = get();
      if (el.type === 'checkbox') el.checked = !!v; else if (el.value !== String(v)) el.value = v;
    }
  }
  const nf = (get, set, a = {}) => {
    const el = h('input', { type: 'number', step: a.step ?? 1, min: a.min, max: a.max, value: round(get()) });
    el.addEventListener('input', () => { if (el.value !== '') { set(parseFloat(el.value)); d.touch(); } });
    el.addEventListener('change', () => d.commit());
    return live(el, () => round(get()));
  };
  const tf = (get, set, a = {}) => {
    const el = a.area ? h('textarea', { rows: a.rows || 3, value: get() }) : h('input', { type: 'text', value: get(), placeholder: a.placeholder });
    el.addEventListener('input', () => { set(el.value); d.touch(); });
    el.addEventListener('change', () => d.commit());
    return live(el, get);
  };
  const cf = (get, set) => {
    const el = h('input', { type: 'color', value: toHex6(get()) });
    el.addEventListener('input', () => { set(el.value); d.touch(); });
    el.addEventListener('change', () => d.commit());
    return live(el, () => toHex6(get()));
  };
  const sf = (get, opts, set) => { const el = selectInput(get(), opts, (v) => { set(v); d.commit(); d.touch(); }); return live(el, get); };
  const cb = (get, set) => { const el = h('input', { type: 'checkbox', checked: get() }); el.addEventListener('change', () => { set(el.checked); d.commit(); d.touch(); }); return live(el, get); };
  const rf = (get, set, a) => {
    const el = h('input', { type: 'range', min: a.min, max: a.max, step: a.step, value: get() });
    el.addEventListener('input', () => { set(parseFloat(el.value)); d.touch(); });
    el.addEventListener('change', () => d.commit());
    return live(el, get);
  };

  function gradCss(pt) { const st = pt.stops.map(s => `${s.c} ${Math.round(s.o * 100)}%`).join(','); return `linear-gradient(90deg,${st})`; }
  const solid = (color) => ({ type: 'solid', color });
  function paintEditor(label, get, set, { none = true } = {}) {
    const wrap = h('div', { class: 'paint' });
    const draw = () => {
      clear(wrap); const pt = get(), type = pt ? pt.type : 'none';
      const change = (v) => {
        if (v === 'none') set(null);
        else if (v === 'solid') set(solid(pt?.type === 'solid' ? pt.color : pt?.stops?.[0]?.c ?? '#4f46e5'));
        else { const a = pt?.type === 'solid' ? pt.color : pt?.stops?.[0]?.c ?? '#4f46e5', b = pt?.stops?.[1]?.c ?? '#a855f7'; set({ type: v, angle: pt?.angle ?? 135, stops: pt?.stops ?? [{ o: 0, c: a, a: 1 }, { o: 1, c: b, a: 1 }] }); }
        d.commit(); draw(); d.touch();
      };
      wrap.append(row(label, selectInput(type, [...(none ? [['none', 'None']] : []), ['solid', 'Solid colour'], ['linear', 'Linear gradient'], ['radial', 'Radial gradient']], change)));
      if (type === 'solid') wrap.append(row('Colour', cf(() => get()?.color ?? '#000000', (v) => { get().color = v; })));
      if (type === 'linear' || type === 'radial') {
        wrap.append(h('div', { class: 'swatch-prev', style: { background: gradCss(pt) } }));
        if (type === 'linear') wrap.append(row('Angle', rf(() => get().angle ?? 180, (v) => { get().angle = v; }, { min: 0, max: 360, step: 1 })));
        pt.stops.forEach((s, i) => {
          wrap.append(h('div', { class: 'stop' },
            cf(() => s.c, (v) => { s.c = v; }),
            rf(() => s.o, (v) => { s.o = v; get().stops.sort((x, y) => x.o - y.o); }, { min: 0, max: 1, step: 0.01 }),
            nf(() => s.a ?? 1, (v) => { s.a = Math.max(0, Math.min(1, v)); }, { step: 0.1, min: 0, max: 1 }),
            pt.stops.length > 2 ? btn('✕', () => { pt.stops.splice(i, 1); d.commit(); draw(); d.touch(); }, 'sm icon') : h('span')));
        });
        wrap.append(h('div', { class: 'btns' }, btn('+ Stop', () => { pt.stops.push({ o: 0.5, c: pt.stops[pt.stops.length - 1].c, a: 1 }); pt.stops.sort((x, y) => x.o - y.o); d.commit(); draw(); d.touch(); }, 'sm'),
          h('span', { class: 'hint', style: { margin: 0 } }, 'colour · position · opacity')));
      }
    };
    draw();
    return wrap;
  }
  const strokeEditor = (e) => {
    const w = h('div', { class: 'paint' });
    const draw = () => {
      clear(w);
      w.append(row('Stroke', selectInput(e.stroke ? 'on' : 'off', [['off', 'None'], ['on', 'Line']], (v) => { e.stroke = v === 'on' ? { color: '#111827', width: 2, dash: '' } : null; d.commit(); draw(); d.touch(); })));
      if (e.stroke) {
        w.append(row('Colour', cf(() => e.stroke.color, (v) => { e.stroke.color = v; })), row('Width', nf(() => e.stroke.width, (v) => { e.stroke.width = Math.max(0, v); }, { step: 0.5, min: 0 })),
          row('Dash', tf(() => e.stroke.dash || '', (v) => { e.stroke.dash = v; }, { placeholder: 'e.g. 6 3' })));
      }
    };
    draw(); return w;
  };

  // ---- inspector ----
  function fontOptions() { return d.fontFamilies().map(f => [f, f]); }
  function textProps(e) {
    const t = e.text, box = h('div');
    const keys = Object.keys(d.getData() || {});
    box.append(section('Text',
      row('Content', tf(() => t.content, (v) => { t.content = v; }, { area: true, rows: 3 })),
      keys.length ? row('Insert field', selectInput('', [['', 'Insert {{field}}…'], ...keys.map(k => [k, k])], (v) => { if (v) { t.content += `{{${v}}}`; d.commit(); buildInspector(); } })) : null,
      h('p', { class: 'hint' }, 'Double-click the text on the canvas to edit in place. Use ', h('code', null, '{{name}}'), ' to bind data; filters: ', h('code', null, '{{name | upper}}'), '.'),
      row('Font', sf(() => t.font, fontOptions(), (v) => { t.font = v; const ws = d.fontWeights(v); if (!ws.includes(t.weight)) t.weight = ws.includes(400) ? 400 : ws[0]; buildInspector(); })),
      row('Weight', sf(() => t.weight, d.fontWeights(t.font).map(w => [w, w]), (v) => { t.weight = +v; })),
      row('Size', nf(() => t.size, (v) => { t.size = Math.max(1, v); }, { min: 1 }), h('label', { style: { display: 'flex', gap: '4px', alignItems: 'center', fontSize: '12px' } }, cb(() => t.italic, (v) => { t.italic = v; }), 'Italic')),
      paintEditor('Colour', () => e.fill, (v) => { e.fill = v; }, { none: false }),
      row('Text align', textAlignBar(e)),
      row('Line height', nf(() => t.lineHeight, (v) => { t.lineHeight = Math.max(0.5, v); }, { step: 0.05 })),
      row('Letter space', nf(() => t.letterSpacing, (v) => { t.letterSpacing = v; }, { step: 0.5 })),
      row('Case', sf(() => t.transform, [['none', 'As typed'], ['uppercase', 'UPPERCASE'], ['lowercase', 'lowercase'], ['capitalize', 'Capitalize']], (v) => { t.transform = v; })),
      row('Underline', cb(() => t.underline, (v) => { t.underline = v; })),
      row('Auto height', cb(() => e.autoH, (v) => { e.autoH = v; if (!v) e.h = Math.max(e.h, d.boundsOf(e).h); buildInspector(); })),
      e.autoH ? null : row('Vertical', sf(() => t.valign, [['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']], (v) => { t.valign = v; }))));
    return box;
  }
  const csvOf = (e) => e.rows.map(r => e.columns.map(c => { const v = String(r[c.key] ?? ''); return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; }).join(',')).join('\n');
  function parseCsv(txt, cols) {
    return txt.split('\n').filter(l => l.trim()).map(line => {
      const cells = []; let cur2 = '', q = false;
      for (let i = 0; i < line.length; i++) { const ch = line[i]; if (q) { if (ch === '"' && line[i + 1] === '"') { cur2 += '"'; i++; } else if (ch === '"') q = false; else cur2 += ch; } else if (ch === '"') q = true; else if (ch === ',') { cells.push(cur2); cur2 = ''; } else cur2 += ch; }
      cells.push(cur2);
      return Object.fromEntries(cols.map((c, i) => [c.key, cells[i] ?? '']));
    });
  }
  function tableProps(e) {
    const box = h('div');
    const colsEl = h('div');
    const drawCols = () => {
      clear(colsEl);
      e.columns.forEach((c, i) => colsEl.append(h('div', { class: 'tuple', style: { gridTemplateColumns: '1fr 1.2fr 0.7fr 0.8fr 24px' } },
        tf(() => c.key, (v) => { c.key = v; }, { placeholder: 'key' }), tf(() => c.title, (v) => { c.title = v; }, { placeholder: 'title' }), tf(() => c.width, (v) => { c.width = v; }, { placeholder: '1*' }),
        sf(() => c.align, [['left', 'L'], ['center', 'C'], ['right', 'R']], (v) => { c.align = v; }),
        btn('✕', () => { e.columns.splice(i, 1); d.commit(); buildInspector(); }, 'sm icon danger'))));
    };
    drawCols();
    box.append(section('Table',
      h('div', { class: 'hint' }, 'Columns: key · title · width (px or 1*) · align'), colsEl,
      h('div', { class: 'btns' }, btn('+ Column', () => { e.columns.push({ key: 'col' + (e.columns.length + 1), title: 'Column', width: '1*', align: 'left' }); d.commit(); buildInspector(); }, 'sm')),
      row('Rows from data', tf(() => e.rowsKey, (v) => { e.rowsKey = v.trim(); }, { placeholder: 'data key, e.g. items' })),
      e.rowsKey ? h('p', { class: 'hint' }, `Rows come from the “${e.rowsKey}” array in the Data tab (objects keyed by column key).`) : row('Rows (CSV)', tf(() => csvOf(e), (v) => { e.rows = parseCsv(v, e.columns); }, { area: true, rows: 5 })),
      row('Font', sf(() => e.font, fontOptions(), (v) => { e.font = v; })),
      row('Size', nf(() => e.fontSize, (v) => { e.fontSize = Math.max(6, v); }), cf(() => e.color, (v) => { e.color = v; })),
      row('Header', cf(() => e.headerFill, (v) => { e.headerFill = v; }), cf(() => e.headerColor, (v) => { e.headerColor = v; })),
      row('Zebra / line', cf(() => e.zebra || '#ffffff', (v) => { e.zebra = v; }), cf(() => e.border, (v) => { e.border = v; })),
      row('Padding', nf(() => e.padding, (v) => { e.padding = Math.max(0, v); }))));
    return box;
  }
  // Alignment toolbar: one compact row of 6 icon buttons (Figma-style),
  // grouped into horizontal (left / centre / right) then vertical
  // (top / middle / bottom). Same buttons for single and multi selection.
  const ALIGN_BTNS = [
    ['left', 'alignLeft', 'Align left'],
    ['hcenter', 'alignHorizontalCenter', 'Align horizontal centre'],
    ['right', 'alignRight', 'Align right'],
    ['top', 'alignTop', 'Align top'],
    ['vcenter', 'alignVerticalCenter', 'Align vertical centre'],
    ['bottom', 'alignBottom', 'Align bottom'],
  ];
  const alignBar = () => h('div', { class: 'align-bar' },
    h('div', { class: 'align-group' }, ALIGN_BTNS.slice(0, 3).map(([k, icon, title]) => iconBtn(icon, () => d.align(k), { title }))),
    h('div', { class: 'align-group' }, ALIGN_BTNS.slice(3).map(([k, icon, title]) => iconBtn(icon, () => d.align(k), { title }))));
  // Text alignment (aligns the text WITHIN its box — left / centre / right /
  // justify). Distinct from alignBar above, which moves the whole element on
  // the page. The active button is marked 'on' and the inspector rebuilds
  // after a click so it moves.
  const TEXT_ALIGN_BTNS = [
    ['left', 'textAlignLeft', 'Align text left'],
    ['center', 'textAlignCenter', 'Centre text'],
    ['right', 'textAlignRight', 'Align text right'],
    ['justify', 'textAlignJustify', 'Justify text (block)'],
  ];
  const textAlignBar = (e) => h('div', { class: 'align-bar' },
    h('div', { class: 'align-group' }, TEXT_ALIGN_BTNS.map(([k, icon, title]) =>
      iconBtn(icon, () => { e.text.align = k; d.commit(); d.touch(); buildInspector(); }, { title, cls: (e.text.align || 'left') === k ? 'on' : '' }))));
  // Compact position/size field: a tiny label + number input (Figma-style).
  const posField = (label, input) => h('div', { class: 'pos-field' }, h('span', { class: 'pos-label' }, label), input);

  function elementInspector(e) {
    const root = h('div');
    root.append(section(e.type[0].toUpperCase() + e.type.slice(1),
      row('Name', tf(() => e.name, (v) => { e.name = v; }))));
    // Position: every control that moves or sizes the element on the page
    // lives here, separate from the text-formatting controls. The align
    // buttons move the element on the page — they do NOT align the text
    // inside its box (that is the 'Text align' control in the Text section).
    root.append(section('Position',
      h('div', { class: 'pos-grid' },
        posField('X', nf(() => e.x, (v) => { e.x = v; })),
        posField('Y', nf(() => e.y, (v) => { e.y = v; })),
        posField('W', nf(() => e.w, (v) => { e.w = Math.max(1, v); })),
        e.type === 'line' || (e.type === 'text' && e.autoH) ? h('span') : posField('H', nf(() => e.h, (v) => { e.h = Math.max(1, v); }))),
      h('div', { class: 'sub' }, 'Align on page'),
      alignBar(),
      row('Rotate', nf(() => e.rotate || 0, (v) => { e.rotate = v; }, { step: 1 })),
      row('Opacity', rf(() => e.opacity, (v) => { e.opacity = v; }, { min: 0, max: 1, step: 0.01 }))));
    if (e.type === 'text') root.append(textProps(e));
    else if (e.type === 'table') root.append(tableProps(e));
    else if (e.type === 'image') {
      // Replace from a file, or from the gallery (logos, photos, signatures).
      const aOpts = assetFormOpts(studio);
      const imgPicker = galleryPickerEl(aOpts.assets, (a) => { d.replaceImage(e.id, a.src); imgPicker.hidden = true; }, aOpts.addAssetUrl, 'image');
      imgPicker.hidden = true;
      root.append(section('Image',
        h('div', { class: 'btns' },
          btn('Replace image…', async () => { const r = await pickFile('image/png,image/jpeg'); if (r) d.replaceImage(e.id, r.data); }, 'sm'),
          btn('Gallery…', () => { if (imgPicker.hidden) { imgPicker.refresh(); imgPicker.hidden = false; } else imgPicker.hidden = true; }, 'sm')),
        imgPicker,
        row('Data field', tf(() => e.src && /^\{\{/.test(e.src) ? e.src : '', (v) => { if (v.trim()) e.src = v.trim(); }, { placeholder: '{{photo}}' })),
        row('Fit', sf(() => e.fit, [['contain', 'Contain'], ['cover', 'Cover (crop)'], ['fill', 'Stretch']], (v) => { e.fit = v; })),
        row('Mask', sf(() => (e.clip === 'circle' ? 'circle' : +e.clip > 0 ? 'round' : 'none'), [['none', 'None'], ['circle', 'Circle'], ['round', 'Rounded']], (v) => { e.clip = v === 'circle' ? 'circle' : v === 'round' ? 12 : 0; buildInspector(); })),
        +e.clip > 0 ? row('Radius', nf(() => +e.clip, (v) => { e.clip = Math.max(1, v); })) : null));
    } else {
      if (e.type !== 'line') root.append(section('Fill', paintEditor('Fill', () => e.fill, (v) => { e.fill = v; })));
      if (e.type === 'rect') root.append(section('Corners', row('Radius', nf(() => e.radius || 0, (v) => { e.radius = Math.max(0, v); }, { min: 0 }))));
      if (e.type === 'polygon') {
        if (e.points) root.append(section('Shape', h('p', { class: 'hint' }, 'Custom shape from template — points are fixed; move and resize it with its bounding box.')));
        else root.append(section('Shape', row('Sides', nf(() => e.sides, (v) => { e.sides = Math.max(3, Math.min(60, Math.round(v))); }, { min: 3, max: 60 })), row('Star depth', rf(() => e.inner ?? 1, (v) => { e.inner = v; }, { min: 0.2, max: 1, step: 0.01 })), h('p', { class: 'hint' }, '1 = regular polygon; lower = star.')));
      }
      if (e.type === 'path') root.append(section('Shape',
        h('textarea', { rows: 3, readonly: true, value: e.d || '', style: { width: '100%' } }),
        h('p', { class: 'hint' }, 'Custom shape from template — the path data is read-only; move and resize it with its bounding box.')));
      root.append(section(e.type === 'line' ? 'Line' : 'Stroke', strokeEditor(e)));
    }
    root.append(section('Arrange', h('div', { class: 'btns' },
      btn('Forward', () => d.order('up'), 'sm'), btn('Backward', () => d.order('down'), 'sm'), btn('To front', () => d.order('front'), 'sm'), btn('To back', () => d.order('back'), 'sm'),
      btn(e.locked ? 'Unlock' : 'Lock', () => { d.updateElement(e.id, (el) => { el.locked = !el.locked; }); d.commit(); buildInspector(); }, 'sm'),
      btn('Duplicate', () => d.duplicate(), 'sm'), btn('Delete', () => d.deleteElements(), 'sm danger'))));
    return root;
  }
  function pageInspector() {
    const root = h('div');
    const presetNames = Object.keys(d.pagePresets);
    const [pw, ph] = d.pageSize;
    const match = presetNames.find(n => Math.abs(d.pagePresets[n][0] - pw) < 1 && Math.abs(d.pagePresets[n][1] - ph) < 1) || 'custom';
    root.append(section('Page',
      row('Design name', tf(() => d.name, (v) => { d.setProjectName(v); })),
      row('Size', selectInput(match, [...presetNames.map(n => [n, n]), ['custom', 'Custom…']], (v) => { if (v !== 'custom') { const [w2, h2] = d.pagePresets[v]; d.setPageSize(w2, h2); } })),
      h('div', { class: 'two-col' }, row('Width', nf(() => d.pageSize[0], (v) => { d.setPageSize(Math.max(50, v), d.pageSize[1]); })), row('Height', nf(() => d.pageSize[1], (v) => { d.setPageSize(d.pageSize[0], Math.max(50, v)); }))),
      h('div', { class: 'btns' }, btn('Swap orientation', () => d.swapOrientation(), 'sm')),
      h('p', { class: 'hint' }, 'Units are CSS px (96 per inch). All pages share this size.')));
    const pg = d.pages[d.pageIndex];
    root.append(section('Background', paintEditor('Background', () => pg.background, (v) => { d.setPageBackground(v); })));
    // Document options (presets + overrides, stored on the project so
    // they persist in the project JSON / Spec — see js/doc-options.js).
    // The preset picker and the pagination toggle live here, in the
    // Project tab's document settings.
    const presetSel = selectInput(d.getPreset(), [['strict', 'Strict (production default)'], ['lenient', 'Lenient'], ['single-page', 'Single-page'], ['draft', 'Draft']], (v) => { d.setPreset(v); buildInspector(); });
    const opts = d.getDocOptions();
    const optSel = (key, choices) => selectInput(opts[key] ?? '', [['', `Preset default`], ...choices], (v) => { d.setDocOption(key, v || undefined); buildInspector(); });
    root.append(section('Document',
      row('Preset', presetSel),
      h('p', { class: 'hint' }, 'Strict: overflow and missing data fail loudly. Single-page: the document must fit one page (certificates, ID cards). Draft: clip silently. An option below overrides the preset.'),
      row('Pagination', optSel('pagination', [['auto', 'Auto — continue onto new pages'], ['off', 'Off — no automatic pagination']])),
      row('On overflow', optSel('onOverflow', [['error', 'Error — fail loudly'], ['warn', 'Warn — render what fits'], ['clip', 'Clip silently']])),
      row('Validation', optSel('validation', [['strict', 'Strict — missing/null/NaN data throws'], ['lenient', 'Lenient — coerce to empty with a warning']])),
      row('Missing font', optSel('missingFont', [['error', 'Error — throw'], ['warn', 'Warn — fall back to Poppins']])),
      Object.keys(opts).length ? h('div', { class: 'btns' }, btn('Reset overrides to preset', () => { for (const k of Object.keys(d.getDocOptions())) d.setDocOption(k, undefined); buildInspector(); }, 'sm')) : null));
    const fl = h('div');
    const drawFonts = () => { clear(fl); fl.append(h('p', { class: 'hint' }, d.fontFamilies().join(' · '))); };
    drawFonts();
    // The family name is an inline field, not a prompt() — the browser
    // auto-dismisses blocking dialogs in some contexts (the same hazard
    // that forced the custom-theme-delete fix).
    const famInput = h('input', { type: 'text', placeholder: 'Family name…', 'aria-label': 'Font family name' });
    root.append(section('Fonts', fl, h('div', { class: 'btns' }, btn('Add font file (.ttf)…', async () => {
      const r = await pickFile('.ttf,.otf', 'buffer'); if (!r) return;
      famInput.value = famInput.value.trim() || r.file.name.replace(/\.[^.]+$/, '').replace(/[-_](Regular|Bold|Italic|Light|Medium).*$/i, '');
      const fam = famInput.value.trim();
      if (!fam) { toast('Enter a family name first.', 3000); return; }
      try { const bytes = new Uint8Array(r.data); const f = d.addFont(fam, bytes); toast(`Added ${fam} (${f.weight}${f.style === 'italic' ? ' italic' : ''})`); drawFonts(); d.touch(); }
      catch (e) { toast('Font error: ' + e.message, 4000); }
    }, 'sm'), famInput), h('p', { class: 'hint' }, 'Custom fonts are embedded in saved projects and in exported PDFs (as subsets).')));
    return root;
  }
  function multiInspector() {
    return h('div', null, section(`${d.selection.length} objects selected`,
      h('div', { class: 'sub' }, 'Align on page'),
      alignBar(),
      h('div', { class: 'btns' }, btn('Duplicate', () => d.duplicate(), 'sm'), btn('Delete', () => d.deleteElements(), 'sm danger'), btn('To front', () => d.order('front'), 'sm'), btn('To back', () => d.order('back'), 'sm'))));
  }
  function dataTab() {
    // The template data as real labelled inputs (not raw JSON) — the same
    // dataForm the Library uses. Edits re-render live; nothing is uploaded.
    // P1-10: edits are committed (debounced) so they autosave — they used
    // to be lost on tab close. Library data and Designer data are separate
    // copies: editing here does not change the Library, and vice versa.
    return h('div', null, section('Sample data',
      h('p', { class: 'hint' }, 'Placeholders like ', h('code', null, '{{name}}'), ' in text, ', h('code', null, '{{photo}}'), ' in images and “rows from data” in tables read from these fields. They are saved as the template’s sample data.'),
      h('p', { class: 'hint' }, 'This data lives in the Designer project only — the Library keeps its own copy, so changes here do not carry back to the Library (and Library edits do not overwrite this).'),
      dataForm(d.getData(), () => { d.touch(); d.scheduleCommit(); }, assetFormOpts(studio))));
  }
  function exportTab() {
    const extras = [
      btn('Template .js', () => download(`${d.slug}.js`, d.toTemplateModule(), 'text/javascript')),
      btn('Open code in Code tab →', () => studio.go('code', { source: d.toTemplateModule(), label: d.name, data: d.getData() })),
      btn('SVG template(s)', () => d.toSvgTemplates().forEach((s, i) => setTimeout(() => download(`${d.slug}-${i + 1}.template.svg`, s, 'image/svg+xml'), i * 250))),
      btn('Project .json', () => download(`${d.slug}.folio.json`, d.toProjectJSON(), 'application/json'))
    ];
    return h('div', null, exportPanel({ exporter: d, extras }),
      section('About these files',
        h('p', { class: 'hint' }, h('b', null, 'Template .js'), ' = a Folio template module (register it with Folio.registerTemplate). ',
          h('b', null, 'SVG template'), ' = plain SVG with {{placeholders}} for Folio.fromSVG(svg, data) (tables are baked in).')));
  }
  function buildInspector() {
    fields = [];
    const body = dom.body; if (!body || !d.project) return;
    // P1-26 (Designer side): never rebuild the inspector while the user
    // is typing in the Data tab — the rebuild destroys the focused input.
    // The data object is mutated in place, so nothing is lost by skipping.
    if (tab === 'data' && body.contains(document.activeElement)) return;
    clear(body);
    if (tab === 'design') {
      const sel = d.selection;
      if (sel.length === 1 && d.elementById(sel[0])) body.append(elementInspector(d.elementById(sel[0])));
      else if (sel.length > 1) body.append(multiInspector());
      else body.append(pageInspector());
    } else if (tab === 'data') body.append(dataTab());
    else body.append(exportTab());
  }

  // ---- left panel: Elements / Layers / Pages / Project ----
  // The Elements tab renders the palette DYNAMICALLY from the Designer's
  // registry (designer.listElements()) — built-ins plus any custom defs an
  // importer registered. Grouped by category, searchable by label +
  // keywords + category; re-renders when the registry changes ('elements'
  // event) and when the tab is shown.
  let leftTab = 'elements';
  let searchQuery = '';
  const paletteBox = h('div', { class: 'elements-palette' });
  const searchInput = h('input', { type: 'text', placeholder: 'Search elements…', 'aria-label': 'Search elements' });
  searchInput.addEventListener('input', () => { searchQuery = searchInput.value; drawPalette(); });
  const elementsBox = h('div', { class: 'elements' },
    h('div', { class: 'element-search' }, ic('search'), searchInput), paletteBox);
  function drawPalette() {
    clear(paletteBox);
    const groups = groupElements(filterElements(d.listElements(), searchQuery));
    if (!groups.length) {
      paletteBox.append(h('p', { class: 'empty-note' }, `No elements match “${searchQuery.trim()}”.`));
      return;
    }
    for (const [cat, items] of groups) {
      paletteBox.append(h('div', { class: 'palette-cat' }, cat));
      const grid = h('div', { class: 'palette' });
      for (const def of items) {
        grid.append(h('button', {
          title: `Add ${def.label}`,
          draggable: 'true',
          ondragstart: (ev) => {
            ev.dataTransfer.setData('application/x-folio-element', def.id);
            ev.dataTransfer.effectAllowed = 'copy';
          },
          onclick: async () => {
            // Image defs open a file picker (an image with no source renders
            // nothing); the def's fit/clip still apply — circle-crop defs
            // (Photo, Avatar) are squared to the smaller side.
            if (def.type === 'image') {
              const r = await pickFile('image/png,image/jpeg');
              if (!r) return;
              let e;
              try { e = await d.addImageFile(r.file); }
              catch (err) { toast(err.message, 4000); return; }
              const upd = {};
              if (def.defaults?.fit) upd.fit = def.defaults.fit;
              if (def.defaults?.clip !== undefined) upd.clip = def.defaults.clip;
              if (def.defaults?.clip === 'circle') { const s = Math.min(e.w, e.h); upd.w = s; upd.h = s; }
              if (Object.keys(upd).length) { d.updateElement(e.id, upd); d.commit(); }
              return;
            }
            d.addElementFromDef(def.id);
          }
        }, ic(def.icon || 'square'), def.label));
      }
      paletteBox.append(grid);
    }
  }
  function drawLeftTab(body) {
    clear(body);
    if (leftTab === 'elements') { body.append(elementsBox); drawPalette(); }
    else if (leftTab === 'layers') { body.append(dom.layers); drawLayers(); }
    else if (leftTab === 'pages') { body.append(dom.pages); drawPages(); }
    else if (leftTab === 'project') { body.append(dom.project); drawLeftParts(); }
  }
  const LAYER_ICON = { text: 'text', rect: 'square', ellipse: 'circle', line: 'line', polygon: 'star', path: 'svg', image: 'image', table: 'table' };
  function drawLayers() {
    const box = dom.layers; if (!box || !d.project) return;
    clear(box);
    const els = d.elements, sel = d.selection;
    [...els].reverse().forEach((e) => {
      const row2 = h('div', { class: 'layer' + (sel.includes(e.id) ? ' on' : ''), draggable: 'true', role: 'button', tabindex: '0', 'aria-label': `Layer ${e.name}`,
        onclick: (ev) => d.select(ev.shiftKey ? (sel.includes(e.id) ? sel.filter(i => i !== e.id) : [...sel, e.id]) : [e.id]) },
        h('span', { class: 'ty' }, ic(LAYER_ICON[e.type] || 'square')),
        h('span', { class: 'nm', title: e.name }, e.name),
        h('button', { class: e.hidden ? '' : 'on', title: 'Show / hide', 'aria-label': e.hidden ? `Show ${e.name}` : `Hide ${e.name}`, onclick: (ev) => { ev.stopPropagation(); d.updateElement(e.id, (el) => { el.hidden = !el.hidden; }); d.commit(); d.touch(); } }, ic(e.hidden ? 'eyeOff' : 'eye')),
        h('button', { class: e.locked ? 'on' : '', title: 'Lock', 'aria-label': e.locked ? `Unlock ${e.name}` : `Lock ${e.name}`, onclick: (ev) => { ev.stopPropagation(); d.updateElement(e.id, (el) => { el.locked = !el.locked; }); d.commit(); } }, ic(e.locked ? 'lock' : 'unlock')));
      // P1-27: layers are keyboard-operable — Enter/Space selects,
      // Ctrl+ArrowUp/Down reorders (drag is mouse-only).
      row2.onkeydown = (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); d.select(ev.shiftKey ? (sel.includes(e.id) ? sel.filter(i => i !== e.id) : [...sel, e.id]) : [e.id]); }
        else if (ev.ctrlKey && (ev.key === 'ArrowUp' || ev.key === 'ArrowDown')) {
          ev.preventDefault();
          // Layers list is reversed (top/front first); the elements
          // array runs bottom→top. ArrowUp = towards the front.
          const arr = d.elements, i = arr.findIndex(x => x.id === e.id);
          if (ev.key === 'ArrowUp' && i < arr.length - 1) d.reorderElement(e.id, arr[i + 1].id);
          else if (ev.key === 'ArrowDown' && i > 0) d.reorderElement(e.id, i >= 2 ? arr[i - 2].id : null);
        }
      };
      row2.ondragstart = (ev) => ev.dataTransfer.setData('text/plain', e.id);
      row2.ondragover = (ev) => { ev.preventDefault(); row2.classList.add('drop'); };
      row2.ondragleave = () => row2.classList.remove('drop');
      row2.ondrop = (ev) => {
        ev.preventDefault();
        const id = ev.dataTransfer.getData('text/plain');
        if (id === e.id) return;
        d.reorderElement(id, e.id);
      };
      box.append(row2);
    });
    if (!els.length) box.append(h('p', { class: 'hint', style: { padding: '0 8px' } }, 'Empty page. Add objects above, or drop an image here.'));
  }
  // ---- Pages tab: a gallery of rendered page mocks (like the Library's
  // template cards) — click a card to show that page, drag a card onto
  // another to reorder. The mocks re-render on every change (drawLeftParts
  // runs on the designer's 'change' event), so they never go stale.
  function drawPages() {
    const box = dom.pages; if (!box || !d.project) return;
    clear(box);
    let svgs = [];
    // P1-28: cached per project revision — a plain toSVGs() is a second
    // full buildDoc + serialise of every page, on every change.
    try { svgs = d.toSVGsCached().map(s => sanitizeSvg(s.replace(/^<\?xml[^>]*\?>\s*/, ''))); } catch { svgs = []; }
    d.pages.forEach((p, i) => {
      const n = p.elements ? p.elements.length : 0;
      const th = h('div', { class: 'thumb' });
      if (svgs[i]) th.innerHTML = svgs[i];
      else th.append(h('span', { class: 'ph' }, 'No preview'));
      const card = h('div', {
        class: 'card page-card' + (i === d.pageIndex ? ' on' : ''),
        draggable: 'true',
        role: 'button', tabindex: '0', 'aria-label': `Page ${i + 1}, ${n} object${n === 1 ? '' : 's'}${i === d.pageIndex ? ', current' : ''}`,
        title: `Page ${i + 1} — click to show, drag to reorder (Ctrl+Arrow keys reorder too)`,
        onclick: () => d.setPageIndex(i),
      }, th, h('div', { class: 'meta' }, h('b', null, `Page ${i + 1}`), h('span', null, n === 0 ? 'Empty' : `${n} object${n === 1 ? '' : 's'}`)));
      // P1-27: pages are keyboard-operable — Enter/Space shows the page,
      // Ctrl+ArrowLeft/Right moves it.
      card.onkeydown = (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); d.setPageIndex(i); }
        else if (ev.ctrlKey && ev.key === 'ArrowLeft' && i > 0) { ev.preventDefault(); d.movePage(i, i - 1); }
        else if (ev.ctrlKey && ev.key === 'ArrowRight' && i < d.pages.length - 1) { ev.preventDefault(); d.movePage(i, i + 1); }
      };
      card.ondragstart = (ev) => { ev.dataTransfer.setData('text/plain', String(i)); ev.dataTransfer.effectAllowed = 'move'; card.classList.add('dragging'); };
      card.ondragend = () => card.classList.remove('dragging');
      card.ondragover = (ev) => { ev.preventDefault(); ev.dataTransfer.dropEffect = 'move'; card.classList.add('drop'); };
      card.ondragleave = () => card.classList.remove('drop');
      card.ondrop = (ev) => {
        ev.preventDefault();
        card.classList.remove('drop');
        const from = parseInt(ev.dataTransfer.getData('text/plain'), 10);
        if (Number.isNaN(from) || from === i) return;
        d.movePage(from, i);
      };
      box.append(card);
    });
    box.append(
      h('div', { class: 'btns page-actions' },
        btn('+ Add page', () => d.addPage()),
        btn('Duplicate', () => d.duplicatePage(), 'sm'),
        btn('Delete', () => d.deletePage(), 'sm danger')));
  }
  // ---- saved designs (example-owned localStorage) ----
  // P0-9: a corrupt saved-designs map used to return {} silently, so all
  // saved designs vanished from the list. The raw string is kept aside
  // under a dated key and the UI says so. Preserved once per session —
  // the Project tab rebuilds on every change, and stamping a new copy
  // each time would spam localStorage.
  let savedCorruptPreserved = false;
  function savedMap() {
    try { return { data: JSON.parse(localStorage.getItem('folio-studio-saved') || '{}'), corrupt: false, raw: null }; }
    catch {
      const raw = localStorage.getItem('folio-studio-saved') || '';
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      if (!savedCorruptPreserved) {
        savedCorruptPreserved = true;
        try { localStorage.setItem(`folio-studio-saved.corrupt-${stamp}`, raw); } catch { /* quota */ }
      }
      return { data: {}, corrupt: true, raw, stamp };
    }
  }
  function projectSection() {
    const saved = savedMap(), names = Object.keys(saved.data);
    const corrupt = d.getCorruptAutosave();
    // Replace-starter uses a two-step inline confirm, not confirm() —
    // blocking dialogs are auto-dismissed in some browser contexts.
    let armReplace = null;
    const starterSel = selectInput('', [['', 'Choose starter…'], ...d.starterNames.map(k => [k, k])], (v) => {
      if (!v) return;
      if (armReplace === v) { d.loadStarter(v); armReplace = null; drawLeftParts(); }
      else { armReplace = v; toast(`Click “${v}” again to replace the current design.`); starterSel.value = ''; }
    });
    // Delete-saved uses a select + a two-step Delete button, not prompt().
    let delName = '';
    const delSel = names.length ? selectInput('', [['', 'Delete a saved design…'], ...names.map(n => [n, n])], (v) => { delName = v; }) : null;
    let armDelete = false;
    return h('div', { class: 'p-body' },
      corrupt ? h('div', { class: 'corrupt-note' },
        h('b', null, 'Corrupt autosave kept aside.'),
        h('p', { class: 'hint' }, 'The last autosave could not be read, so the studio started from the certificate starter instead. Autosave is paused until you discard it — nothing will overwrite it.'),
        h('div', { class: 'btns' }, btn('Discard corrupt autosave', () => { if (d.discardCorruptAutosave()) { toast('Corrupt autosave discarded; autosave resumed.'); drawLeftParts(); } }, 'sm danger'))) : null,
      saved.corrupt ? h('div', { class: 'corrupt-note' },
        h('b', null, 'Saved designs could not be read.'),
        h('p', { class: 'hint' }, 'The saved-designs list in this browser was corrupt and has been kept aside; the list below is empty until you save again.'),
        h('div', { class: 'btns' }, btn('Clear the corrupt list', () => { try { localStorage.removeItem('folio-studio-saved'); } catch { /* ignore */ } drawLeftParts(); }, 'sm danger'))) : null,
      row('New from', starterSel),
      h('div', { class: 'btns' },
        btn('Open file…', async () => { const r = await pickFile('.json,application/json', 'text'); if (!r) return; try { d.loadProjectJSON(r.data); } catch (e) { toast('Not a Folio project: ' + e.message, 3500); } }, 'sm'),
        btn('Save file', () => download(`${d.slug}.folio.json`, d.toProjectJSON(), 'application/json'), 'sm'),
        btn('Save in browser', () => { try { const m = savedMap().data; m[d.name] = JSON.parse(d.toJSON()); localStorage.setItem('folio-studio-saved', JSON.stringify(m)); toast('Saved in this browser'); drawLeftParts(); } catch { toast('Browser storage is full; use Save file', 3500); } }, 'sm')),
      names.length ? row('Saved', selectInput('', [['', 'Open saved…'], ...names.map(n => [n, n])], (v) => { if (v) d.loadProject(saved.data[v]); })) : null,
      names.length ? h('div', { class: 'btns' }, delSel, btn('Delete', () => {
        if (!delName) { toast('Choose a saved design to delete first.', 3000); return; }
        if (!armDelete) { armDelete = true; toast(`Click Delete again to remove “${delName}”.`); return; }
        armDelete = false;
        try { const m = savedMap().data; delete m[delName]; localStorage.setItem('folio-studio-saved', JSON.stringify(m)); toast(`Deleted “${delName}”.`); } catch { toast('Could not update the saved list.', 3500); }
        drawLeftParts();
      }, 'sm danger')) : null);
  }
  function drawLeftParts() { drawLayers(); drawPagesSoon(); if (dom.project) { clear(dom.project); dom.project.append(projectSection()); } }
  // P1-28: Pages thumbnails re-render on their own slower cadence than
  // the inspector — the inspector must not wait for a full re-render of
  // every page mock on each keystroke.
  const drawPagesSoon = debounce(() => drawPages(), 250);

  // ---- gallery modal (double-click an image on the canvas) ----
  // Offers the gallery picker as well as a file upload, in a centred card.
  function openGalleryModal(onPick) {
    const aOpts = assetFormOpts(studio);
    const back = h('div', { class: 'asset-modal-back' });
    const prevFocus = document.activeElement;
    const close = () => { back.remove(); document.removeEventListener('keydown', onKey); if (prevFocus?.focus) prevFocus.focus(); };
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
    document.addEventListener('keydown', onKey);
    const picker = galleryPickerEl(aOpts.assets, (a) => { close(); onPick(a); }, aOpts.addAssetUrl, 'image');
    const card = h('div', { class: 'asset-modal' },
      h('div', { class: 'p-head' }, 'Choose an image', h('span', { class: 'grow' }), btn('✕', close, 'sm icon')),
      h('div', { class: 'btns', style: { padding: '0 10px' } },
        btn('Upload…', async () => { const r = await pickFile('image/png,image/jpeg'); if (r) { close(); onPick({ src: r.data }); } }, 'sm'),
        h('span', { class: 'hint', style: { margin: 0 } }, 'Upload a file, or pick from the gallery below.')),
      picker);
    back.append(card);
    back.onclick = (e) => { if (e.target === back) close(); };
    document.body.append(back);
  }

  // ---- mount / unmount ----
  function updateUndoRedo({ canUndo, canRedo }) {
    if (dom.undo) { dom.undo.disabled = !canUndo; dom.redo.disabled = !canRedo; }
  }

  dom.undo = iconBtn('undo', () => d.undo(), { label: 'Undo', title: 'Undo' });
  dom.redo = iconBtn('redo', () => d.redo(), { label: 'Redo', title: 'Redo' });
  updateUndoRedo({ canUndo: d.canUndo, canRedo: d.canRedo });
  topActions.append(dom.undo, dom.redo,
    btn('Download PDF', () => { try { const b = d.toPDF(); download(`${d.slug}.pdf`, b, 'application/pdf'); toast(`PDF · ${(b.length / 1024).toFixed(0)} KB`); } catch (e) { toast(e.message, 4000); } }, 'primary'));
  const snapBtn = h('button', { class: d.getSnap() ? 'on' : '', title: 'Snap to page and other objects (hold Alt to bypass)', 'aria-pressed': String(d.getSnap()), onclick: () => { d.setSnap(!d.getSnap()); snapBtn.classList.toggle('on', d.getSnap()); snapBtn.setAttribute('aria-pressed', String(d.getSnap())); } }, 'Snap');
  stageExtra.append(snapBtn, h('span', { class: 'hint', style: { margin: '0 0 0 6px' } }, 'Drag · resize · rotate · double-click text'));

  dom.layers = h('div', { class: 'layers' });
  dom.pages = h('div', { class: 'pagelist' });
  dom.project = h('div');
  // Tabbed left panel (same panelTabs helper as the right panel, so both
  // tab bars behave the same): Elements, Layers, Pages, Project.
  const leftTabs = panelTabs(
    [['elements', 'Elements', 'grid'], ['layers', 'Layers', 'layers'], ['pages', 'Pages', 'fileText'], ['project', 'Project', 'folder']],
    leftTab,
    (id, body) => { leftTab = id; drawLeftTab(body); });
  left.append(leftTabs.wrap);
  dom.body = h('div');
  const bar = tabs([['design', 'Design', 'sliders'], ['data', 'Data', 'database'], ['export', 'Export', 'download']], tab, (id) => { tab = id; buildInspector(); });
  right.append(bar, dom.body);

  on('change', () => { drawLeftParts(); buildInspector(); });
  on('selection', () => { drawLayers(); buildInspector(); });
  on('render', () => syncFields());
  on('history', updateUndoRedo);
  on('elements', () => drawPalette()); // a def was registered / unregistered
  on('conversion', ({ stats }) => { /* the Designer already toasts the summary; nothing extra to draw */ });
  on('requestImage', ({ id }) => { openGalleryModal((a) => d.replaceImage(id, a.src)); });
  // A palette image def was dropped on the stage: open the file picker
  // (same as click-to-add) and place the chosen image at the drop point.
  // Cancelled picker adds nothing; a bad file toasts instead of
  // rejecting unhandled (P1-25).
  on('requestPaletteImage', async ({ def: defId, x, y }) => {
    const def = d.getElementDef(defId);
    if (!def) return;
    const r = await pickFile('image/png,image/jpeg');
    if (!r) return;
    let e;
    try { e = await d.addImageFile(r.file, { x, y }); }
    catch (err) { toast(err.message, 4000); return; }
    const upd = {};
    if (def.defaults?.fit) upd.fit = def.defaults.fit;
    if (def.defaults?.clip !== undefined) upd.clip = def.defaults.clip;
    if (def.defaults?.clip === 'circle') { const s = Math.min(e.w, e.h); upd.w = s; upd.h = s; upd.x = Math.round(x - s / 2); upd.y = Math.round(y - s / 2); }
    if (Object.keys(upd).length) { d.updateElement(e.id, upd); d.commit(); }
  });

  drawLeftParts();
  buildInspector();

  return () => { for (const [ev, cb] of subs) studio.off(ev, cb); };
}
