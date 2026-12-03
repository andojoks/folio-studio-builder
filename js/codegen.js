// Generate Folio template modules and SVG templates from a designer project.
import { buildDoc, polyPoints, dashArr } from './model.js';
import { FILTERS } from '@andojoks/folio-studio-js';

const q = (s) => JSON.stringify(s);
const n2 = (n) => +(+n).toFixed(2);
const acc = (path) => 'd' + [...path.matchAll(/([^.[\]]+)|\[(\d+)\]/g)].map(m => m[2] !== undefined ? `?.[${m[2]}]` : `?.${m[1]}`).join('');
/** Render one filter in generated JS. Mirrors FILTERS in the engine
 *  (bind.js) and model.js bindText — every filter the Designer previews
 *  must also be generated (P1-22: `title` used to preview title-cased
 *  but export raw). Unknown filters are left as the plain value. */
function filterExpr(ex, name, args) {
  switch (name) {
    case 'upper': return `String(${ex}).toUpperCase()`;
    case 'lower': return `String(${ex}).toLowerCase()`;
    case 'title': return `String(${ex}).replace(/\\b\\w/g, c => c.toUpperCase())`;
    case 'fixed': return `Number(${ex}).toFixed(${+args[0] || 2})`;
    case 'number': return `Number(${ex}).toLocaleString('en-US')`;
    case 'currency': return `Number(${ex}).toLocaleString('en-US', { style: 'currency', currency: ${q(args[0] || 'USD')} })`;
    case 'date': return `new Date(${ex}).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })`;
    default: return ex;
  }
}
function tpl(str) {
  if (!/\{\{/.test(str)) return q(str);
  const body = str.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${')
    .replace(/\{\{\s*([^}|]+?)\s*(?:\|\s*([^}]+?))?\s*\}\}/g, (m, p, f) => {
      let ex = `(${acc(p.trim())} ?? '')`;
      for (const part of (f || '').split('|')) {
        const [nm, ...a] = part.trim().split(/\s+/);
        if (nm && FILTERS[nm]) ex = filterExpr(ex, nm, a);
      }
      return '${' + ex + '}';
    });
  return '`' + body + '`';
}

export function toTemplateModule(P, data, measured = {}) {
  const L = [];
  P.pages.forEach((pg, pi) => {
    const v = `p${pi}`;
    L.push(`    // ---- page ${pi + 1}`, `    const ${v} = doc.addPage();`);
    let gc = 0;
    const tileItem = (item) => {
      const a = item.attrs || {};
      const o = [];
      if (a.fill) o.push(`fill: ${q(a.fill)}`);
      if (a.stroke) o.push(`stroke: ${q(a.stroke)}`);
      if (a['stroke-width'] !== undefined) o.push(`strokeWidth: ${n2(+a['stroke-width'])}`);
      if (a['stroke-opacity'] !== undefined) o.push(`strokeOpacity: ${n2(+a['stroke-opacity'])}`);
      const opts = o.length ? `, { ${o.join(', ')} }` : '';
      switch (item.tag) {
        case 'path': return `t.path(${q(a.d || '')}${opts})`;
        case 'rect': return `t.rect(${n2(+a.x || 0)}, ${n2(+a.y || 0)}, ${n2(+a.width || 0)}, ${n2(+a.height || 0)}${opts})`;
        case 'circle': return `t.circle(${n2(+a.cx || 0)}, ${n2(+a.cy || 0)}, ${n2(+a.r || 0)}${opts})`;
        case 'ellipse': return `t.ellipse(${n2(+a.cx || 0)}, ${n2(+a.cy || 0)}, ${n2(+a.rx || 0)}, ${n2(+a.ry || 0)}${opts})`;
        case 'polygon': {
          const raw = String(a.points || '').trim().split(/[\s,]+/).map(Number).filter(n => Number.isFinite(n));
          const pts = [];
          for (let i = 0; i + 1 < raw.length; i += 2) pts.push([raw[i], raw[i + 1]]);
          return `t.polygon(${JSON.stringify(pts)}${opts})`;
        }
        case 'line': return `t.line(${n2(+a.x1 || 0)}, ${n2(+a.y1 || 0)}, ${n2(+a.x2 || 0)}, ${n2(+a.y2 || 0)}${opts})`;
        default: return null;
      }
    };
    const paint = (pt, c) => {
      if (!pt) return q('none');
      if (pt.type === 'solid') return q(pt.color);
      if (pt.type === 'pattern') {
        const name = `pat${pi}_${++gc}`;
        L.push(`    const ${name} = ${c}.pattern(${n2(pt.w)}, ${n2(pt.h)}, (t) => {`);
        for (const item of pt.items || []) {
          const code = tileItem(item);
          if (code) L.push(`      ${code};`);
        }
        L.push(`    });`);
        return name;
      }
      const name = `grad${pi}_${++gc}`;
      const stops = '[' + pt.stops.map(s => `[${n2(s.o)}, ${q(s.c)}${s.a !== undefined && s.a < 1 ? ', ' + n2(s.a) : ''}]`).join(', ') + ']';
      const opts = pt.type === 'linear' ? `, { angle: ${n2(pt.angle ?? 180)} }`
        : ((pt.cx !== undefined || pt.cy !== undefined || pt.r !== undefined)
          ? `, { ${[pt.cx !== undefined ? `cx: ${q(pt.cx)}` : '', pt.cy !== undefined ? `cy: ${q(pt.cy)}` : '', pt.r !== undefined ? `r: ${q(pt.r)}` : ''].filter(Boolean).join(', ')} }` : '');
      L.push(`    const ${name} = ${c}.${pt.type === 'linear' ? 'linearGradient' : 'radialGradient'}(${stops}${opts});`);
      return name;
    };
    if (pg.background) L.push(`    ${v}.background(${paint(pg.background, v)});`);
    for (const e of pg.elements) {
      if (e.hidden) continue;
      L.push(`    // ${e.name}`);
      const needG = e.rotate || e.opacity < 1, c = needG ? `g${pi}_${++gc}` : v;
      const h = measured[e.id]?.h ?? e.h;
      if (needG) L.push(`    const ${c} = ${v}.group({ ${e.opacity < 1 ? `opacity: ${n2(e.opacity)}` : ''}${e.opacity < 1 && e.rotate ? ', ' : ''}${e.rotate ? `transform: ${q(`rotate(${e.rotate} ${n2(e.x + e.w / 2)} ${n2(e.y + h / 2)})`)}` : ''} });`);
      const st = e.stroke && e.stroke.width > 0 ? `, stroke: ${q(e.stroke.color)}, strokeWidth: ${n2(e.stroke.width)}${dashArr(e.stroke.dash).length ? `, dash: ${q(dashArr(e.stroke.dash))}` : ''}` : '';
      switch (e.type) {
        case 'rect': L.push(`    ${c}.rect(${n2(e.x)}, ${n2(e.y)}, ${n2(e.w)}, ${n2(e.h)}, { fill: ${paint(e.fill, c)}${e.radius ? `, radius: ${n2(e.radius)}` : ''}${st} });`); break;
        case 'ellipse': L.push(`    ${c}.ellipse(${n2(e.x + e.w / 2)}, ${n2(e.y + e.h / 2)}, ${n2(e.w / 2)}, ${n2(e.h / 2)}, { fill: ${paint(e.fill, c)}${st} });`); break;
        case 'line': L.push(`    ${c}.line(${n2(e.x)}, ${n2(e.y)}, ${n2(e.x + e.w)}, ${n2(e.y)}, { stroke: ${q(e.stroke?.color || '#000')}, strokeWidth: ${n2(e.stroke?.width || 1)}${dashArr(e.stroke?.dash).length ? `, dash: ${q(dashArr(e.stroke.dash))}` : ''}, strokeLinecap: 'round' });`); break;
        case 'polygon': {
          if (e.points) {
            const g2 = `g${pi}_${++gc}`;
            L.push(`    const ${g2} = ${c}.group({ transform: ${q(`translate(${n2(e.x)} ${n2(e.y)}) scale(${n2(e.w / (e.ow || e.w))} ${n2(e.h / (e.oh || e.h))})`)} });`);
            L.push(`    ${g2}.polygon(${JSON.stringify(e.points)}, { fill: ${paint(e.fill, g2)}${st} });`);
          } else L.push(`    ${c}.polygon(${JSON.stringify(polyPoints(e.x, e.y, e.w, e.h, Math.max(3, e.sides | 0), e.inner ?? 1))}, { fill: ${paint(e.fill, c)}${st} });`);
          break;
        }
        case 'path': {
          const g2 = `g${pi}_${++gc}`;
          L.push(`    const ${g2} = ${c}.group({ transform: ${q(`translate(${n2(e.x)} ${n2(e.y)}) scale(${n2(e.w / (e.ow || e.w))} ${n2(e.h / (e.oh || e.h))})`)} });`);
          L.push(`    ${g2}.path(${q(e.d || '')}, { fill: ${paint(e.fill, g2)}${st} });`);
          break;
        }
        case 'text': {
          const t = e.text;
          L.push(`    ${c}.textBlock(${tpl(t.content)}, { x: ${n2(e.x)}, y: ${n2(e.y)}, width: ${n2(e.w)}, ${e.autoH ? '' : `height: ${n2(e.h)}, valign: ${q(t.valign)}, `}align: ${q(t.align)}, font: ${q(t.font)}, size: ${n2(t.size)}, weight: ${t.weight}, ` +
            `${t.italic ? 'italic: true, ' : ''}${t.underline ? 'underline: true, ' : ''}color: ${paint(e.fill, c)}, lineHeight: ${n2(t.lineHeight)}${t.letterSpacing ? `, letterSpacing: ${n2(t.letterSpacing)}` : ''}${t.transform !== 'none' ? `, textTransform: ${q(t.transform)}` : ''} });`);
          break;
        }
        case 'image': {
          const clip = e.clip === 'circle' ? `, clip: 'circle'` : +e.clip > 0 ? `, clip: ${+e.clip}` : '';
          if (e.src && /^\{\{/.test(e.src)) L.push(`    if (${acc(e.src.replace(/[{}\s]/g, ''))}) ${c}.image(${acc(e.src.replace(/[{}\s]/g, ''))}, ${n2(e.x)}, ${n2(e.y)}, ${n2(e.w)}, ${n2(e.h)}, { fit: ${q(e.fit)}${clip} });`);
          else if (e.src) L.push(`    ${c}.image(${q(e.src)}, ${n2(e.x)}, ${n2(e.y)}, ${n2(e.w)}, ${n2(e.h)}, { fit: ${q(e.fit)}${clip} });`);
          break;
        }
        case 'table': {
          const cols = e.columns.map(cc => `{ key: ${q(cc.key)}, title: ${q(cc.title)}, align: ${q(cc.align)}, width: ${/^\d+(\.\d+)?$/.test(String(cc.width)) ? +cc.width : q(cc.width || '1*')} }`).join(', ');
          L.push(`    ${c}.table({ x: ${n2(e.x)}, y: ${n2(e.y)}, width: ${n2(e.w)}, columns: [${cols}], rows: ${e.rowsKey ? `${acc(e.rowsKey)} || []` : JSON.stringify(e.rows)}, font: ${q(e.font)}, fontSize: ${e.fontSize}, color: ${q(e.color)}, ` +
            `padding: [${e.padding}, ${e.padding + 3}], headerStyle: { fill: ${q(e.headerFill)}, color: ${q(e.headerColor)} }, ${e.zebra ? `zebra: ${q(e.zebra)}, ` : ''}border: ${q(e.border)} });`);
          break;
        }
      }
    }
  });
  return `// Generated by Folio Studio. Edit freely; register with Folio.registerTemplate('${P.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}', def) or use it in the Code tab.
export default {
  title: ${q(P.name)},
  description: ${q(P.name + ' (designed in Folio Studio)')},
  docOptions: { size: [${n2(P.width)}, ${n2(P.height)}], margin: 0, title: ${q(P.name)} },
  sample: ${JSON.stringify(data, null, 2).replace(/\n/g, '\n  ')},
  render(doc, d, options = {}) {
${L.join('\n')}
  }
};
`;
}

/** SVG markup with {{placeholders}} kept (text is inline-size text, so Folio.fromSVG re-wraps it with the bound data). */
export function toSvgTemplates(P, data) {
  const { doc } = buildDoc(P, data, { raw: true });
  return doc.pages.map(p => '<?xml version="1.0" encoding="UTF-8"?>\n' + p.tree().toString({ indent: '  ' }));
}
