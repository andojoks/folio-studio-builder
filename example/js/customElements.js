// Custom element components for the example studio — school-document themed.
// These are ordinary element defs (see js/elements.js) registered through the
// public API: main.js passes them to createStudio() via the `elements`
// option. An importer adds their own the same way — registerElement(def) on
// the Designer, or the `elements` option — and the palette picks them up
// (grouped under their category, searchable by label + keywords) with no
// other wiring. Compounds use the shared `compound()` helper: parts are
// added (each centred) then repositioned relative to the first part.
import { compound, solid } from '../../js/app.js';

export const CUSTOM_ELEMENTS = [
  { id: 'school-header', label: 'School header', category: 'School', icon: 'panelTop', keywords: 'school header banner crest name motto',
    create(d) {
      return compound(d, [
        ['rect', { w: 560, h: 110, fill: solid('#1e293b'), name: 'School header' }],
        ['ellipse', { w: 64, h: 64, fill: solid('#ffffff'), name: 'School header logo' }, 24, 23],
        ['text', { w: 420, h: 36, fill: solid('#ffffff'), text: { content: 'SCHOOL NAME', size: 26, weight: 700 } }, 104, 24],
        ['text', { w: 420, h: 24, fill: solid('#cbd5e1'), text: { content: 'Motto goes here', size: 12 } }, 104, 62],
      ]);
    } },
  { id: 'photo-frame', label: 'Photo frame', category: 'School', icon: 'camera', keywords: 'photo frame portrait picture caption',
    create(d) {
      return compound(d, [
        ['rect', { w: 180, h: 220, fill: solid('#f1f5f9'), stroke: { color: '#cbd5e1', width: 1 }, radius: 12, name: 'Photo frame' }],
        ['text', { w: 140, h: 24, fill: solid('#94a3b8'), text: { content: 'Photo', size: 14, align: 'center' } }, 20, 98],
        ['text', { w: 180, h: 20, fill: solid('#64748b'), text: { content: 'Caption', size: 11, align: 'center' } }, 0, 232],
      ]);
    } },
  { id: 'qr-placeholder', label: 'QR placeholder', category: 'School', icon: 'grid', keywords: 'qr code scan placeholder',
    create(d) {
      return compound(d, [
        ['rect', { w: 140, h: 140, fill: solid('#ffffff'), stroke: { color: '#111827', width: 1.5 }, radius: 8, name: 'QR placeholder' }],
        ['text', { w: 120, h: 24, text: { content: 'QR CODE', size: 12, weight: 700, align: 'center', letterSpacing: 1 } }, 10, 58],
        ['text', { w: 140, h: 20, fill: solid('#64748b'), text: { content: 'Scan me', size: 11, align: 'center' } }, 0, 148],
      ]);
    } },
  { id: 'watermark', type: 'text', label: 'Watermark', category: 'School', icon: 'text', keywords: 'watermark draft faint background',
    defaults: { w: 500, h: 80, opacity: 0.08, text: { content: 'DRAFT', size: 72, weight: 800, align: 'center' } } },
  { id: 'ribbon', label: 'Ribbon', category: 'School', icon: 'megaphone', keywords: 'ribbon banner strip announcement',
    create(d) {
      return compound(d, [
        ['rect', { w: 560, h: 36, fill: solid('#4f46e5'), name: 'Ribbon' }],
        ['text', { w: 480, h: 20, fill: solid('#ffffff'), text: { content: 'RIBBON TEXT', size: 13, weight: 700, align: 'center', letterSpacing: 1 } }, 40, 8],
      ]);
    } },
  { id: 'signature-block', label: 'Signature block', category: 'School', icon: 'penLine', keywords: 'signature block sign name title date',
    create(d) {
      return compound(d, [
        ['line', { w: 260, stroke: { color: '#111827', width: 1.5, dash: '' }, name: 'Signature block' }],
        ['text', { w: 260, h: 24, text: { content: 'Full Name', size: 13, weight: 600 } }, 0, 12],
        ['text', { w: 260, h: 20, fill: solid('#64748b'), text: { content: 'Title / Role', size: 11 } }, 0, 40],
        ['text', { w: 260, h: 20, fill: solid('#94a3b8'), text: { content: 'Date: _______________', size: 11 } }, 0, 64],
      ]);
    } },
];
