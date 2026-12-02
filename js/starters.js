// Starter designs for the Designer. Each returns a fresh project.
import { newElement as E, newPage, newProject, solid } from './model.js';

const grad = (a, b, angle = 135) => ({ type: 'linear', angle, stops: [{ o: 0, c: a }, { o: 1, c: b }] });
const T = (content, x, y, w, o = {}) => E('text', { x, y, w, name: o.name || content.slice(0, 24), fill: solid(o.color || '#111827'),
  text: { content, font: o.font || 'Poppins', size: o.size || 16, weight: o.weight || 400, italic: !!o.italic, align: o.align || 'left', lineHeight: o.lh || 1.3, letterSpacing: o.ls || 0, transform: o.tf || 'none', underline: false, valign: 'top' } });

function blank(landscape) { const p = landscape ? newProject(1122.5, 793.7) : newProject(); p.data = { name: 'Ada Lovelace' }; return p; }

function certificate() {
  const p = newProject(1122.5, 793.7); p.name = 'Certificate';
  p.pages[0].background = solid('#fdfaf0');
  p.data = { recipient: 'Ada Lovelace', course: 'Advanced Mathematics Programme', date: 'June 14, 2026', issuer: 'Northfield Academy' };
  p.pages[0].elements.push(
    E('rect', { name: 'Outer frame', x: 26, y: 26, w: 1070, h: 741, fill: null, stroke: { color: '#b8890f', width: 6, dash: '' } }),
    E('rect', { name: 'Inner frame', x: 46, y: 46, w: 1030, h: 701, fill: null, stroke: { color: '#1b2a49', width: 1.2, dash: '' } }),
    T('{{issuer | upper}}', 111, 120, 900, { align: 'center', font: 'Cinzel', size: 16, weight: 700, color: '#1b2a49', ls: 5, name: 'Issuer' }),
    T('Certificate', 111, 160, 900, { align: 'center', font: 'Cinzel', size: 72, weight: 700, color: '#1b2a49', ls: 3, name: 'Title' }),
    T('OF ACHIEVEMENT', 111, 252, 900, { align: 'center', font: 'Cinzel', size: 21, weight: 700, color: '#b8890f', ls: 11, name: 'Subtitle' }),
    T('This certificate is proudly presented to', 111, 318, 900, { align: 'center', font: 'Lora', italic: true, size: 18, color: '#555555', name: 'Presented to' }),
    T('{{recipient}}', 111, 350, 900, { align: 'center', font: 'Great Vibes', size: 84, color: '#1b2a49', name: 'Recipient' }),
    E('line', { name: 'Name rule', x: 361, y: 470, w: 400, stroke: { color: '#b8890f', width: 1.4, dash: '' } }),
    T('for outstanding performance and dedication in the {{course}}.', 211, 495, 700, { align: 'center', font: 'Lora', size: 17, lh: 1.6, color: '#333333', name: 'Reason' }),
    E('polygon', { name: 'Seal', x: 501, y: 585, w: 120, h: 120, sides: 14, inner: 0.9, fill: grad('#8f6a0a', '#f4dc86', 135), stroke: null }),
    T('{{date}}', 111, 690, 300, { align: 'left', font: 'Poppins', size: 12, color: '#666666', name: 'Date' }));
  return p;
}

function badge() {
  const p = newProject(288, 420); p.name = 'Name badge';
  p.data = { name: 'Grace Hopper', role: 'Speaker', org: 'Analytical Engines', photo: null };
  p.pages[0].background = solid('#ffffff');
  p.pages[0].elements.push(
    E('rect', { name: 'Header', x: 0, y: 0, w: 288, h: 120, fill: grad('#4338ca', '#7c3aed', 120) }),
    T('{{org}}', 20, 38, 248, { align: 'center', font: 'Playfair Display', size: 22, weight: 700, color: '#ffffff', name: 'Org' }),
    E('ellipse', { name: 'Photo ring', x: 94, y: 78, w: 100, h: 100, fill: solid('#ffffff'), stroke: null }),
    E('image', { name: 'Photo', x: 98, y: 82, w: 92, h: 92, src: '{{photo}}', fit: 'cover', clip: 'circle' }),
    T('{{name}}', 14, 200, 260, { align: 'center', font: 'Poppins', size: 26, weight: 700, color: '#111827', name: 'Name' }),
    E('rect', { name: 'Role pill', x: 84, y: 262, w: 120, h: 30, radius: 15, fill: solid('#eef2ff') }),
    T('{{role | upper}}', 84, 270, 120, { align: 'center', size: 12, weight: 700, color: '#4338ca', ls: 2, name: 'Role' }),
    E('rect', { name: 'Footer', x: 0, y: 396, w: 288, h: 24, fill: grad('#4338ca', '#7c3aed', 90) }));
  return p;
}

function invoice() {
  const p = newProject(); p.name = 'Invoice';
  p.data = { company: 'Savanna Digital Studio', number: 'INV-2026-0142', client: 'Meridian Education Network', date: 'October 31, 2026', total: '$7,660.00',
    items: [{ desc: 'Website redesign', qty: '1', price: '$2,400.00' }, { desc: 'Front-end development', qty: '1', price: '$3,800.00' }, { desc: 'Certificate module', qty: '2', price: '$1,300.00' }, { desc: 'Hosting, 3 months', qty: '3', price: '$360.00' }] };
  p.pages[0].elements.push(
    E('rect', { name: 'Header', x: 0, y: 0, w: 793.7, h: 170, fill: grad('#0f766e', '#14b8a6', 120) }),
    T('INVOICE', 56, 60, 400, { font: 'Poppins', size: 40, weight: 700, color: '#ffffff', ls: 6, name: 'Title' }),
    T('{{number}}', 56, 118, 400, { size: 14, color: '#d1fae5', ls: 1, name: 'Number' }),
    T('{{company}}', 337, 62, 400, { align: 'right', font: 'Playfair Display', size: 22, weight: 700, color: '#ffffff', name: 'Company' }),
    T('BILLED TO', 56, 220, 300, { size: 10, weight: 700, color: '#14b8a6', ls: 2, name: 'Billed label' }),
    T('{{client}}', 56, 240, 400, { size: 16, weight: 700, name: 'Client' }),
    T('{{date}}', 437, 240, 300, { size: 14, align: 'right', name: 'Date' }),
    E('table', { name: 'Items', x: 56, y: 320, w: 681, rowsKey: 'items', columns: [{ key: 'desc', title: 'Description', width: '1*', align: 'left' }, { key: 'qty', title: 'Qty', width: '60', align: 'center' }, { key: 'price', title: 'Amount', width: '120', align: 'right' }], headerFill: '#0f766e', zebra: '#ecfdf5', padding: 9, fontSize: 12 }),
    E('rect', { name: 'Total box', x: 487, y: 560, w: 250, h: 52, radius: 8, fill: grad('#0f766e', '#14b8a6', 90) }),
    T('TOTAL  {{total}}', 487, 576, 250, { align: 'center', size: 20, weight: 700, color: '#ffffff', name: 'Total' }));
  return p;
}

export const STARTERS = { 'Blank A4': () => blank(false), 'Blank landscape': () => blank(true), Certificate: certificate, 'Name badge': badge, Invoice: invoice };
export { newPage };
