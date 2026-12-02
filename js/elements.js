// Element registry: the palette's catalogue of addable items.
//
// A def is { id, type?, label, category, icon, keywords?, defaults?, create? }.
// - Simple defs have `type` + `defaults`: one element of that built-in type
//   (rect, ellipse, line, polygon, path, text, image, table), created with
//   those overrides. No new renderer element types — every palette item is
//   built from the 8 built-ins, as a single element or a compound.
// - Compound defs have `create(designer)`: a factory that adds one or more
//   elements (via designer.addElement) and returns them (or their ids). The
//   palette calls the factory; addElementFromDef selects what it returns.
//
// The registry is instance-scoped (per Designer), not global: the Designer
// owns a Map of defs (see js/designer.js), seeded with BUILTIN_ELEMENTS.
// Importers add their own components with designer.registerElement(def) or
// the `elements` option of createStudio(). The example's custom school
// components (example/js/customElements.js) demonstrate the public API.
//
// Pure Node: no DOM imports. The search helpers (matchElement /
// filterElements) are shared by the example palette and the tests.
import { solid } from './model.js';

/** Category order for the palette. Custom defs add their own category,
 *  which appears after the built-ins in registration order. */
export const ELEMENT_CATEGORIES = ['Text', 'Shapes', 'Lines & arrows', 'Media', 'Layout', 'Data'];

// ---- path data (the `d` stays in original coordinates; the path element
// scales its stored bbox (ow/oh) onto x/y/w/h, so a path scales with its box).
// Filled paths use the 24x24 Lucide viewBox; stroke-only paths are drawn in
// a box close to their display size so the stroke width stays predictable.
const HEART_D = 'M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z';
const ARROW_D = 'M10 40 L80 40 L80 20 L115 50 L80 80 L80 60 L10 60 Z'; // right arrow, 120x100
const CHEVRON_D = 'M25 20 L65 60 L25 100';                            // >, 90x120
const PLUS_D = 'M60 20 L60 100 M20 60 L100 60';                       // +, 120x120
const CHECK_D = 'M25 65 L50 90 L95 30';                               // ✓, 120x120

/** Compound helper: add the parts (each centred by addElement, WITHOUT a
 *  history commit per part), then reposition parts 2..n relative to the
 *  first part's centred box. `parts` is [type, over, dx, dy] — dx/dy are
 *  offsets from the first part's top-left corner. The caller (addElementFromDef)
 *  commits once after the factory runs, so the whole compound is one undo step.
 *  Returns the created elements. */
export function compound(d, parts) {
  const made = parts.map(([type, over]) => d.addElement(type, over, { commit: false }));
  const [first] = made;
  for (let i = 1; i < made.length; i++) {
    const [, , dx = 0, dy = 0] = parts[i];
    d.updateElement(made[i].id, { x: first.x + dx, y: first.y + dy });
  }
  return made;
}

/** The built-in palette. Keep `id` stable — the example and the tests
 *  reference a few of them. */
export const BUILTIN_ELEMENTS = [
  // ---- Text ----
  { id: 'heading', type: 'text', label: 'Heading', category: 'Text', icon: 'heading', keywords: 'title header h1 large',
    defaults: { w: 480, h: 48, text: { content: 'Heading', size: 36, weight: 700 } } },
  { id: 'subheading', type: 'text', label: 'Subheading', category: 'Text', icon: 'subheading', keywords: 'subtitle h2 section',
    defaults: { w: 420, h: 36, text: { content: 'Subheading', size: 24, weight: 600 } } },
  { id: 'body-text', type: 'text', label: 'Body text', category: 'Text', icon: 'paragraph', keywords: 'paragraph body copy text',
    defaults: { w: 480, h: 60, text: { content: 'Add your body text here. Keep it short and clear so the document stays easy to read.', size: 14, lineHeight: 1.5 } } },
  { id: 'caption', type: 'text', label: 'Caption', category: 'Text', icon: 'caption', keywords: 'small note footnote',
    defaults: { w: 320, h: 24, text: { content: 'Caption text', size: 11 } } },
  { id: 'quote', type: 'text', label: 'Quote', category: 'Text', icon: 'quote', keywords: 'quotation citation saying',
    defaults: { w: 440, h: 64, text: { content: '“A short, memorable quote goes here.”', size: 18, italic: true, lineHeight: 1.4 } } },
  { id: 'label', type: 'text', label: 'Label', category: 'Text', icon: 'tag', keywords: 'tag eyebrow kicker small caps',
    defaults: { w: 200, h: 24, text: { content: 'LABEL', size: 11, weight: 700, transform: 'uppercase', letterSpacing: 1.5 } } },
  { id: 'bullet-list', type: 'text', label: 'Bullet list', category: 'Text', icon: 'list', keywords: 'bullets list points',
    defaults: { w: 440, h: 90, text: { content: '• First point\n• Second point\n• Third point', size: 14, lineHeight: 1.6 } } },

  // ---- Shapes ----
  { id: 'rectangle', type: 'rect', label: 'Rectangle', category: 'Shapes', icon: 'square', keywords: 'box square block',
    defaults: { w: 220, h: 130, fill: solid('#4f46e5') } },
  { id: 'rounded-rectangle', type: 'rect', label: 'Rounded rectangle', category: 'Shapes', icon: 'rectRounded', keywords: 'rounded box card corner',
    defaults: { w: 220, h: 130, radius: 16, fill: solid('#4f46e5') } },
  { id: 'circle', type: 'ellipse', label: 'Circle', category: 'Shapes', icon: 'circle', keywords: 'round dot',
    defaults: { w: 160, h: 160, fill: solid('#f59e0b') } },
  { id: 'oval', type: 'ellipse', label: 'Oval', category: 'Shapes', icon: 'ellipse', keywords: 'ellipse round wide',
    defaults: { w: 220, h: 140, fill: solid('#f59e0b') } },
  { id: 'triangle', type: 'polygon', label: 'Triangle', category: 'Shapes', icon: 'triangle', keywords: 'pyramid arrow up',
    defaults: { w: 160, h: 150, sides: 3, inner: 1, fill: solid('#10b981') } },
  { id: 'diamond', type: 'polygon', label: 'Diamond', category: 'Shapes', icon: 'diamond', keywords: 'rhombus gem',
    defaults: { w: 150, h: 150, sides: 4, inner: 1, fill: solid('#10b981') } },
  { id: 'pentagon', type: 'polygon', label: 'Pentagon', category: 'Shapes', icon: 'pentagon', keywords: 'five sides',
    defaults: { w: 160, h: 150, sides: 5, inner: 1, fill: solid('#10b981') } },
  { id: 'hexagon', type: 'polygon', label: 'Hexagon', category: 'Shapes', icon: 'hexagon', keywords: 'six sides honeycomb',
    defaults: { w: 160, h: 150, sides: 6, inner: 1, fill: solid('#10b981') } },
  { id: 'star', type: 'polygon', label: 'Star', category: 'Shapes', icon: 'star', keywords: 'rating favourite',
    defaults: { w: 160, h: 160, sides: 5, inner: 0.5, fill: solid('#f59e0b') } },
  { id: 'heart', type: 'path', label: 'Heart', category: 'Shapes', icon: 'heart', keywords: 'love favourite like',
    defaults: { w: 120, h: 120, d: HEART_D, ow: 24, oh: 24, fill: solid('#ef4444') } },

  // ---- Lines & arrows ----
  { id: 'line', type: 'line', label: 'Line', category: 'Lines & arrows', icon: 'line', keywords: 'straight rule',
    defaults: { w: 240, stroke: { color: '#111827', width: 3, dash: '' } } },
  { id: 'dashed-line', type: 'line', label: 'Dashed line', category: 'Lines & arrows', icon: 'dashedLine', keywords: 'dashed broken rule',
    defaults: { w: 240, stroke: { color: '#111827', width: 3, dash: '8 5' } } },
  { id: 'dotted-line', type: 'line', label: 'Dotted line', category: 'Lines & arrows', icon: 'dottedLine', keywords: 'dotted dots rule',
    defaults: { w: 240, stroke: { color: '#111827', width: 3, dash: '1 6' } } },
  { id: 'divider', type: 'line', label: 'Divider', category: 'Lines & arrows', icon: 'separator', keywords: 'horizontal rule separator section',
    defaults: { w: 480, stroke: { color: '#d4d8e0', width: 1, dash: '' } } },
  { id: 'arrow', type: 'path', label: 'Arrow', category: 'Lines & arrows', icon: 'arrowRight', keywords: 'right pointer direction',
    defaults: { w: 120, h: 100, d: ARROW_D, ow: 120, oh: 100, fill: solid('#111827') } },
  { id: 'chevron', type: 'path', label: 'Chevron', category: 'Lines & arrows', icon: 'chevronRight', keywords: 'angle bracket next',
    defaults: { w: 90, h: 120, d: CHEVRON_D, ow: 90, oh: 120, fill: null, stroke: { color: '#111827', width: 3, dash: '' } } },
  { id: 'plus', type: 'path', label: 'Plus', category: 'Lines & arrows', icon: 'plus', keywords: 'add cross',
    defaults: { w: 120, h: 120, d: PLUS_D, ow: 120, oh: 120, fill: null, stroke: { color: '#111827', width: 3, dash: '' } } },
  { id: 'checkmark', type: 'path', label: 'Checkmark', category: 'Lines & arrows', icon: 'check', keywords: 'tick done correct',
    defaults: { w: 120, h: 120, d: CHECK_D, ow: 120, oh: 120, fill: null, stroke: { color: '#059669', width: 4, dash: '' } } },

  // ---- Media ----
  { id: 'image', type: 'image', label: 'Image', category: 'Media', icon: 'image', keywords: 'picture photo upload',
    defaults: { w: 240, h: 180, fit: 'contain', clip: 0 } },
  { id: 'photo', type: 'image', label: 'Photo (circle crop)', category: 'Media', icon: 'camera', keywords: 'photo portrait circle crop',
    defaults: { w: 200, h: 200, fit: 'cover', clip: 'circle' } },
  { id: 'logo', type: 'image', label: 'Logo', category: 'Media', icon: 'shield', keywords: 'logo crest emblem brand',
    defaults: { w: 160, h: 80, fit: 'contain', clip: 0 } },
  { id: 'avatar', type: 'image', label: 'Avatar (circle)', category: 'Media', icon: 'circleUser', keywords: 'avatar profile person circle',
    defaults: { w: 120, h: 120, fit: 'cover', clip: 'circle' } },

  // ---- Layout ----
  { id: 'card', label: 'Card', category: 'Layout', icon: 'rectVertical', keywords: 'card panel box container',
    create(d) {
      return compound(d, [
        ['rect', { w: 520, h: 180, fill: solid('#ffffff'), stroke: { color: '#e5e7eb', width: 1 }, radius: 12, name: 'Card' }],
        ['text', { w: 460, h: 32, text: { content: 'Card title', size: 18, weight: 700 } }, 30, 24],
        ['text', { w: 460, h: 60, text: { content: 'A short description goes here.', size: 13, lineHeight: 1.5 } }, 30, 68],
      ]);
    } },
  { id: 'button', label: 'Button', category: 'Layout', icon: 'button', keywords: 'cta call to action',
    create(d) {
      return compound(d, [
        ['rect', { w: 200, h: 56, radius: 28, fill: solid('#4f46e5'), name: 'Button' }],
        ['text', { w: 180, h: 28, fill: solid('#ffffff'), text: { content: 'Button', size: 16, weight: 600, align: 'center' } }, 10, 14],
      ]);
    } },
  { id: 'badge', label: 'Badge', category: 'Layout', icon: 'badge', keywords: 'pill tag chip label',
    create(d) {
      return compound(d, [
        ['rect', { w: 140, h: 36, radius: 18, fill: solid('#eef2ff'), stroke: { color: '#c7d2fe', width: 1 }, name: 'Badge' }],
        ['text', { w: 120, h: 20, fill: solid('#4f46e5'), text: { content: 'BADGE', size: 11, weight: 700, align: 'center', transform: 'uppercase', letterSpacing: 1 } }, 10, 8],
      ]);
    } },
  { id: 'panel', label: 'Panel', category: 'Layout', icon: 'columns', keywords: 'panel section container',
    create(d) {
      return compound(d, [
        ['rect', { w: 520, h: 240, fill: solid('#f7f8fa'), stroke: { color: '#e6e8ee', width: 1 }, radius: 8, name: 'Panel' }],
        ['text', { w: 460, h: 32, text: { content: 'Panel heading', size: 18, weight: 700 } }, 30, 24],
        ['text', { w: 460, h: 120, text: { content: 'Panel content goes here.', size: 13, lineHeight: 1.5 } }, 30, 68],
      ]);
    } },
  { id: 'header-band', label: 'Header band', category: 'Layout', icon: 'panelTop', keywords: 'header top band banner',
    create(d) {
      return compound(d, [
        ['rect', { w: 560, h: 90, fill: solid('#1e293b'), name: 'Header band' }],
        ['text', { w: 480, h: 36, fill: solid('#ffffff'), text: { content: 'SCHOOL NAME', size: 24, weight: 700 } }, 40, 16],
        ['text', { w: 480, h: 24, fill: solid('#cbd5e1'), text: { content: 'Motto goes here', size: 12 } }, 40, 56],
      ]);
    } },
  { id: 'footer-band', label: 'Footer band', category: 'Layout', icon: 'panelBottom', keywords: 'footer bottom band',
    create(d) {
      return compound(d, [
        ['rect', { w: 560, h: 60, fill: solid('#f1f5f9'), name: 'Footer band' }],
        ['text', { w: 480, h: 24, fill: solid('#64748b'), text: { content: 'Footer text · Contact · Address', size: 11, align: 'center' } }, 40, 18],
      ]);
    } },
  { id: 'border-frame', type: 'rect', label: 'Border frame', category: 'Layout', icon: 'frame', keywords: 'border frame outline edge',
    defaults: { w: 480, h: 320, fill: null, stroke: { color: '#111827', width: 2, dash: '' } } },
  { id: 'callout', label: 'Callout', category: 'Layout', icon: 'megaphone', keywords: 'callout alert note highlight',
    create(d) {
      return compound(d, [
        ['rect', { w: 520, h: 110, fill: solid('#fef3c7'), radius: 8, name: 'Callout' }],
        ['rect', { w: 8, h: 110, fill: solid('#f59e0b'), name: 'Callout bar' }, 0, 0],
        ['text', { w: 460, h: 70, text: { content: 'Callout: an important note goes here.', size: 14, weight: 600, lineHeight: 1.5 } }, 28, 20],
      ]);
    } },

  // ---- Data ----
  { id: 'table', type: 'table', label: 'Table', category: 'Data', icon: 'table', keywords: 'grid data rows columns',
    defaults: {} },
  { id: 'signature-line', label: 'Signature line', category: 'Data', icon: 'penLine', keywords: 'signature sign name line',
    create(d) {
      return compound(d, [
        ['line', { w: 260, stroke: { color: '#111827', width: 1.5, dash: '' }, name: 'Signature line' }],
        ['text', { w: 260, h: 24, text: { content: 'Full Name', size: 13, weight: 600 } }, 0, 12],
        ['text', { w: 260, h: 20, fill: solid('#64748b'), text: { content: 'Title / Role', size: 11 } }, 0, 40],
      ]);
    } },
  { id: 'seal', label: 'Seal', category: 'Data', icon: 'award', keywords: 'seal stamp official emblem',
    create(d) {
      return compound(d, [
        ['ellipse', { w: 140, h: 140, fill: solid('#b45309'), name: 'Seal' }],
        ['polygon', { w: 70, h: 70, sides: 5, inner: 0.5, fill: solid('#fef3c7'), name: 'Seal star' }, 35, 35],
      ]);
    } },
];

/** Does a def match a search query? Label + keywords + category, case-insensitive substring. Empty query matches everything. */
export function matchElement(def, q) {
  const query = String(q || '').trim().toLowerCase();
  if (!query) return true;
  // Match the id too (a slug of the label, e.g. "school-header"), so a
  // search for the def's id finds it.
  const hay = `${def.id} ${def.label} ${def.keywords || ''} ${def.category}`.toLowerCase();
  return hay.includes(query);
}

/** Filter defs by a search query (same rule as matchElement). */
export function filterElements(defs, q) {
  return defs.filter(d => matchElement(d, q));
}

/** Group defs by category, in first-seen order. Returns [[category, defs], …]. */
export function groupElements(defs) {
  const groups = new Map();
  for (const def of defs) {
    if (!groups.has(def.category)) groups.set(def.category, []);
    groups.get(def.category).push(def);
  }
  return [...groups.entries()];
}
