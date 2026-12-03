// A lightweight, self-contained code editor: a transparent <textarea> for
// editing layered over a <pre><code> that renders the syntax-highlighted
// source, plus a line-number gutter — all scrolling in sync. No dependency,
// no CDN. Used by the SVG tab (XML highlighting) and the Code tab (JS/JSON).
import { h } from './ui.js';

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// --- highlighters: small and correct, not exhaustive ---
const JS_KEYWORDS = new Set('const let var function return if else for while do switch case break continue new class extends import export from default typeof instanceof in of try catch finally throw await async yield null undefined true false this super void delete'.split(' '));
// Groups: 1 comment, 2 string, 3 number, 4 identifier (keyword-checked).
const JS_RE = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(`(?:\\.|[^`\\])*`|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*")|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_$][\w$]*)\b/g;
function highlightJS(src) {
  return esc(src).replace(JS_RE, (m, com, str, num, word) => {
    if (com) return `<span class="tok-com">${com}</span>`;
    if (str) return `<span class="tok-str">${str}</span>`;
    if (num) return `<span class="tok-num">${num}</span>`;
    if (word && JS_KEYWORDS.has(word)) return `<span class="tok-kw">${word}</span>`;
    return m;
  });
}
// Runs on the HTML-escaped source, so < is &lt; and > is &gt;.
// Groups: 1 comment, 2 tag-open, 3 tag name, 4 attr name, 5 =, 6 attr value, 7 tag-close.
const XML_RE = /(&lt;!--[\s\S]*?--&gt;)|(&lt;\/?)([\w:.-]+)|([\w:.-]+)(=)("[^"]*"|'[^']*')|(\/?&gt;)/g;
function highlightXML(src) {
  return esc(src).replace(XML_RE, (m, com, open, tag, attr, eq, val, close) => {
    if (com) return `<span class="tok-com">${com}</span>`;
    if (open) return `<span class="tok-punc">${open}</span><span class="tok-tag">${tag}</span>`;
    if (attr) return `<span class="tok-attr">${attr}</span><span class="tok-punc">${eq}</span><span class="tok-str">${val}</span>`;
    if (close) return `<span class="tok-punc">${close}</span>`;
    return m;
  });
}
const HIGHLIGHT = { js: highlightJS, json: highlightJS, xml: highlightXML };
// Exported for verification (pure functions: source in, highlighted HTML out).
export { highlightJS, highlightXML };

/**
 * Create a code editor.
 * @param {Object} o
 * @param {'js'|'json'|'xml'} [o.language='js'] — syntax highlighting.
 * @param {string} [o.value=''] — initial source.
 * @param {function(string):void} [o.oninput] — called with the new source on every edit.
 * @param {function(KeyboardEvent):void} [o.onkeydown] — extra key handling (e.g. Ctrl+Enter to run).
 * @returns {{el: HTMLElement, input: HTMLTextAreaElement, value: string,
 *   setValue(string): void, focus(): void}}
 * `el` is the container to append; `input` is the underlying textarea (use
 * it for focus checks, e.g. `document.activeElement !== ed.input`).
 */
export function createCodeEditor({ language = 'js', value = '', oninput, onkeydown } = {}) {
  const highlight = HIGHLIGHT[language] || highlightJS;
  const view = h('code');
  const pre = h('pre', { class: 'code-view', 'aria-hidden': 'true' }, view);
  const input = h('textarea', { class: 'code-input', spellcheck: false, value, 'aria-label': 'Code editor' });
  const gutterInner = h('div', { class: 'code-gutter-inner' });
  const gutter = h('div', { class: 'code-gutter', 'aria-hidden': 'true' }, gutterInner);
  const stack = h('div', { class: 'code-stack' }, pre, input);
  const body = h('div', { class: 'code-body' }, stack);
  const el = h('div', { class: 'code-editor' }, gutter, body);

  // P1-28: re-highlighting the whole file synchronously on every
  // keystroke is janky for a large SVG/JS file. Small files highlight
  // immediately; large ones (>20 KB) debounce 150 ms.
  let renderTimer = 0;
  const render = () => {
    const v = input.value;
    if (v.length > 20000) {
      clearTimeout(renderTimer);
      renderTimer = setTimeout(() => renderNow(v), 150);
      return;
    }
    renderNow(v);
  };
  const renderNow = (v) => {
    // A trailing newline keeps the highlight layer at least as tall as the
    // textarea's content (so the last line always has height).
    view.innerHTML = highlight(v) + '\n';
    let nums = '';
    const n = v.split('\n').length;
    for (let i = 1; i <= n; i++) nums += i + '\n';
    gutterInner.textContent = nums;
  };
  const syncScroll = () => { gutterInner.style.transform = `translateY(${-body.scrollTop}px)`; };
  input.addEventListener('input', () => { render(); if (oninput) oninput(input.value); });
  body.addEventListener('scroll', syncScroll);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      input.setRangeText('  ', input.selectionStart, input.selectionEnd, 'end');
      render();
      if (oninput) oninput(input.value);
    }
    if (onkeydown) onkeydown(e);
  });
  render();
  return {
    el,
    input,
    get value() { return input.value; },
    setValue(v) { if (input.value !== v) { input.value = v; render(); } },
    focus() { input.focus(); },
  };
}
