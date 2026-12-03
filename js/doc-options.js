// Document options: pagination, overflow, validation, missing fonts —
// and the named presets that bundle them. Pure, no DOM, no engine import,
// so Node tests and the PHP port can agree on the same names and values.
//
//   pagination:  'auto' | 'off'          (default 'auto')
//   onOverflow:  'error' | 'warn' | 'clip'
//   validation:  'strict' | 'lenient'    (default 'strict')
//   missingFont: 'error' | 'warn'
//
// Presets (an explicitly passed option always overrides the preset):
//   strict      { validation:'strict',  pagination:'auto', onOverflow:'error', missingFont:'error' }  — production default
//   lenient     { validation:'lenient', pagination:'auto', onOverflow:'warn',  missingFont:'warn' }
//   single-page { validation:'strict',  pagination:'off',  onOverflow:'error', missingFont:'error' }  — certificates, ID cards
//   draft       { validation:'lenient', pagination:'off',  onOverflow:'clip',  missingFont:'warn' }
//
// The engine accepts the same option names on Folio construction /
// fromTemplate (implemented engine-side in parallel); the builder passes
// them through verbatim and honours them in buildDoc (js/model.js).
export const DOC_PRESETS = {
  strict: { validation: 'strict', pagination: 'auto', onOverflow: 'error', missingFont: 'error' },
  lenient: { validation: 'lenient', pagination: 'auto', onOverflow: 'warn', missingFont: 'warn' },
  'single-page': { validation: 'strict', pagination: 'off', onOverflow: 'error', missingFont: 'error' },
  draft: { validation: 'lenient', pagination: 'off', onOverflow: 'clip', missingFont: 'warn' }
};
export const PRESET_NAMES = Object.keys(DOC_PRESETS);
export const DEFAULT_PRESET = 'strict';

const ENUMS = {
  pagination: ['auto', 'off'],
  onOverflow: ['error', 'warn', 'clip'],
  validation: ['strict', 'lenient'],
  missingFont: ['error', 'warn']
};

/** Named error so callers (and the UI banner) can tell a document problem
 *  from a code bug. `code` is one of 'validation' | 'overflow' |
 *  'missing-font' | 'project'. */
export class FolioDocError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'FolioDocError';
    this.code = code;
  }
}

/**
 * Resolve the effective document options for a project.
 * Sources, in increasing priority: the named preset, the project's stored
 * `docOptions`, then the explicit `overrides` argument. Unknown preset
 * names and out-of-range values throw a FolioDocError.
 * Accepts either a project object ({ preset, docOptions }) or a plain
 * options object; `overrides.preset` selects the preset.
 */
export function resolveDocOptions(projectOrOpts = {}, overrides = {}) {
  const src = projectOrOpts || {};
  const presetName = overrides.preset ?? src.preset ?? DEFAULT_PRESET;
  if (!DOC_PRESETS[presetName]) {
    throw new FolioDocError('validation', `Unknown document preset "${presetName}". Known presets: ${PRESET_NAMES.join(', ')}`);
  }
  const merged = { ...DOC_PRESETS[presetName], ...(src.docOptions || {}), ...overrides };
  delete merged.preset;
  for (const [key, values] of Object.entries(ENUMS)) {
    if (merged[key] !== undefined && !values.includes(merged[key])) {
      throw new FolioDocError('validation', `Invalid document option ${key}="${merged[key]}". Expected one of: ${values.join(', ')}`);
    }
  }
  return { preset: presetName, ...merged };
}

/** Validate a designer project shape (P0-8). Throws a FolioDocError with a
 *  human-readable message when the shape cannot be rendered at all:
 *  not an object, no pages, an empty pages array, or a page without an
 *  `elements` array. Returns the project unchanged when it is valid. */
export function validateProjectShape(project, what = 'Project') {
  if (!project || typeof project !== 'object' || Array.isArray(project)) {
    throw new FolioDocError('project', `${what} must be a JSON object with a "pages" array`);
  }
  if (!Array.isArray(project.pages)) {
    throw new FolioDocError('project', `${what} must have a "pages" array`);
  }
  if (project.pages.length === 0) {
    throw new FolioDocError('project', `${what} has no pages — a document needs at least one page`);
  }
  project.pages.forEach((pg, i) => {
    if (!pg || typeof pg !== 'object' || !Array.isArray(pg.elements)) {
      throw new FolioDocError('project', `${what} page ${i + 1} must have an "elements" array`);
    }
  });
  return project;
}

/** One-line human summary of a template-conversion stats object, for the
 *  toast the UI shows once per load (P1-18). Returns null when nothing was
 *  dropped or approximated. */
export function summarizeConversionStats(stats) {
  if (!stats) return null;
  const parts = [];
  const dropped = stats.dropped || {};
  const labels = {
    'non-horizontal-line': 'non-horizontal line(s)',
    'pattern-fill': 'complex pattern fill(s)',
    'degenerate-shape': 'degenerate shape(s)',
    'nested-svg': 'nested SVG(s)',
    'clip-path': 'clip-path(s)'
  };
  for (const [reason, n] of Object.entries(dropped)) {
    if (!n) continue;
    if (reason.startsWith('unsupported-tag:')) parts.push(`${n} unsupported <${reason.slice('unsupported-tag:'.length)}> element(s)`);
    else parts.push(`${n} ${labels[reason] || reason.replace(/-/g, ' ')}`);
  }
  if (stats.gradientStrokes) parts.push(`${stats.gradientStrokes} gradient stroke(s) approximated by mid-stop colour`);
  if (stats.tablesSplit) parts.push(`${stats.tablesSplit} table(s) became separate shapes/texts`);
  if (!parts.length) return null;
  return `Converted — dropped ${parts.join('; ')}`;
}
