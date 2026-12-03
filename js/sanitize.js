// SVG sanitiser (P1-19) — one shared, DOM-free implementation used by
// every innerHTML assignment in the builder.
//
// PoC (Dec 2026, test/svg-sanitize.mjs): Folio.fromSVG() preserves a
// user-supplied <script>, <style>, <foreignObject> and on*/javascript:
// attributes verbatim into the exported SVG, and the engine's dom.js
// serialize() has an explicit raw passthrough for <style>/<script>
// children. So any SVG string that reaches host.innerHTML (stage.js),
// a Library thumbnail or a Pages-gallery thumbnail must pass through
// here first — otherwise opening a shared .svg / .folio.json executes
// script in the studio origin (localStorage, etc.).
//
// What is stripped: <script>, <style>, <foreignObject>, <iframe>,
// <object>, <embed>, <link>, <meta>, <base>, <form>, <input>,
// <animate> / <set> with an href, any on* attribute, and any href /
// xlink:href whose value starts with javascript: (or a data:text/html
// URI). Everything else — shapes, text, gradients, patterns, clip paths,
// image hrefs (data: PNG/JPEG, http(s)) — passes through unchanged.
// The sanitiser is deliberately conservative: when in doubt it removes
// the attribute/element rather than trying to "fix" it.
const DANGEROUS_TAGS = ['script', 'style', 'foreignobject', 'iframe', 'object', 'embed', 'link', 'meta', 'base', 'form', 'input', 'audio', 'video'];
const DANGEROUS_HREF = /^\s*(javascript:|data:text\/html|vbscript:)/i;

export function sanitizeSvg(svg) {
  if (typeof svg !== 'string') return svg;
  let out = svg;
  // Remove dangerous elements entirely, including their content (a <script>
  // body is code, not content; a <foreignObject> body is HTML).
  for (const tag of DANGEROUS_TAGS) {
    // Paired tags with content.
    out = out.replace(new RegExp(`<${tag}(\\s[^>]*)?>[\\s\\S]*?<\\/${tag}\\s*>`, 'gi'), '');
    // Self-closing / lone opening tags.
    out = out.replace(new RegExp(`<${tag}(\\s[^>]*)?\\/?>`, 'gi'), '');
  }
  // Remove event-handler attributes (on*, any case) and javascript: hrefs.
  // Attributes are matched with their quoted or unquoted value.
  out = out.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  out = out.replace(/\s+(?:xlink:)?href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi, (m, a, b, c) => {
    const v = a ?? b ?? c ?? '';
    return DANGEROUS_HREF.test(v) ? '' : m;
  });
  // <animate>/<set> can also carry an href / values that run script.
  out = out.replace(/<(animate|set)\b[^>]*\b(?:xlink:)?href\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)[^>]*\/?>/gi, '');
  // xmlns:xlink etc. are harmless; leave them.
  return out;
}

/** True when a string still contains anything sanitizeSvg would remove —
 *  used by tests and by callers that want to warn before stripping. */
export function svgNeedsSanitizing(svg) {
  if (typeof svg !== 'string') return false;
  return sanitizeSvg(svg) !== svg;
}
