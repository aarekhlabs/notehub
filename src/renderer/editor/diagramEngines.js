// Owns the six offline diagram engines; build-diagrams.js exposes this module as NHDiagramEngines.
import { Graphviz } from '@hpcc-js/wasm-graphviz';
import renderWaveDrom from 'wavedrom/lib/render-any.js';
import waveSkin from 'wavedrom/skins/default.js';
import stringify from 'onml/stringify.js';
import * as vega from 'vega';
import { compile } from 'vega-lite';
import { expressionInterpreter } from 'vega-interpreter';
import { dsvFormat } from 'd3-dsv';
import nomnoml from 'nomnoml';
import { render as renderSvgbob } from 'svgbob-wasm/svgbob_wasm_bg.js';
import generateBytefield from 'bytefield-svg';

export const DEFAULTS = Object.freeze({
  graphviz: 'digraph { rankdir=LR; Start -> Process -> Done; }',
  wavedrom: JSON.stringify({
    signal: [{ name: 'clk', wave: 'p.....' }, { name: 'data', wave: 'x.34.x', data: ['Read', 'Write'] }]
  }, null, 2),
  vegalite: JSON.stringify({
    data: { values: [{ label: 'A', value: 3 }, { label: 'B', value: 7 }, { label: 'C', value: 5 }] },
    mark: 'bar',
    encoding: { x: { field: 'label', type: 'nominal' }, y: { field: 'value', type: 'quantitative' } }
  }, null, 2),
  nomnoml: '[User]->[Note|title;body]\n[Note]->[Tag]',
  svgbob: '+-------+     +-------+\n| Start | --> | Done  |\n+-------+     +-------+',
  bytefield: '(draw-column-headers)\n(draw-box "Header" {:span 4})\n(draw-box "Payload" {:span 12})'
});

let graphvizPromise;
let waveIndex = 0;

// d3-dsv's object parser uses Function; parseRows is its official non-code-generating CSV/TSV API.
function readDelimited(data, format) {
  const rows = dsvFormat(format.delimiter).parseRows(String(data));
  const columns = format.header || rows.shift() || [];
  const records = rows.map((row) => {
    const record = {};
    columns.forEach((column, index) => {
      Object.defineProperty(record, column, {
        value: row[index] || '', enumerable: true, writable: true, configurable: true
      });
    });
    return record;
  });
  records.columns = columns;
  return records;
}

for (const [type, delimiter] of [['csv', ','], ['tsv', '\t'], ['dsv', null]]) {
  const reader = (data, format) => readDelimited(data, { ...format, delimiter: delimiter || format?.delimiter });
  reader.responseType = 'text';
  vega.formats(type, reader);
}

function color(value, fallback) {
  if (value == null) return fallback;
  if (typeof value !== 'string' || !/^(#[\da-f]{3,8}|[a-z]+|rgba?\([\d.,% /]+\))$/i.test(value)) {
    throw new Error('Diagram colors must be CSS color names, hex values, or rgb/rgba values.');
  }
  return value;
}

function palette(options) {
  return {
    foreground: color(options.foreground, options.dark ? '#e5e7eb' : '#20242c'),
    background: color(options.background, options.dark ? '#20242c' : '#ffffff')
  };
}

function timingSkin(dark) {
  if (!dark) return waveSkin;
  const skin = JSON.parse(JSON.stringify(waveSkin));
  const fills = {
    '#ffffb4': '#59572b', '#ffe0b9': '#644c32', '#b9e0ff': '#304e68', '#ccfdfe': '#2e5658',
    '#cdfdc5': '#355731', '#f0c1fb': '#57355f', '#f5c2c0': '#633b3a'
  };
  skin.default[2][2] = skin.default[2][2].replace(/#[\da-f]{6}/gi, (value) => fills[value] || value);
  return skin;
}

// This is theme adaptation, not sanitization: callers must pass the result through NH.sanitize.svg.
function themeSvg(svg, colors) {
  const replacement = (value) => /^(white|#fff(?:fff)?)$/i.test(value) ? colors.background : colors.foreground;
  svg = svg.replace(/\b(fill|stroke|color)="(black|#000(?:000)?|white|#fff(?:fff)?)"/gi,
    (_, attribute, value) => `${attribute}="${replacement(value)}"`);
  svg = svg.replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi, (_, attributes, css) => {
    return `<style${attributes}>${css.replace(
      /\b(fill|stroke|color)\s*:\s*(black|#000000|#000|white|#ffffff|#fff)(?=[;\s}])/gi,
      (__, property, value) => `${property}:${replacement(value)}`
    )}</style>`;
  });
  return svg.replace(/<svg\b([^>]*)>/, (_, attributes) => {
    const style = `background:${colors.background};color:${colors.foreground};fill:${colors.foreground};`;
    if (/\bstyle="/.test(attributes)) {
      attributes = attributes.replace(/\bstyle="/, `style="${style}`);
    } else {
      attributes += ` style="${style}"`;
    }
    return `<svg${attributes}>`;
  });
}

function json(source, kind) {
  const value = JSON.parse(source);
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${kind} source must be a JSON object.`);
  }
  return value;
}

function relativeDataPath(value) {
  if (typeof value !== 'string' || !value.trim() || value !== value.trim() ||
      /^[\\/]|^[a-z][a-z\d+.-]*:|[\\?#\u0000-\u001f]/i.test(value)) {
    throw new Error('Vega-Lite data URLs must be relative local file paths.');
  }
  let decoded;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    throw new Error('Invalid Vega-Lite data path encoding.');
  }
  if (/^[\\/]|^[a-z][a-z\d+.-]*:|[\\?#\u0000-\u001f]/i.test(decoded)) {
    throw new Error('Vega-Lite data URLs must be relative local file paths.');
  }
  return decoded;
}

// Only declarative Vega-Lite is accepted. Generated Vega expressions use the CSP-safe interpreter.
function validateVega(value, path = 'spec') {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    value.forEach((entry, index) => validateVega(entry, `${path}[${index}]`));
    return;
  }
  if (value.mark === 'image' || value.mark?.type === 'image' || value.type === 'image') {
    throw new Error('Vega-Lite image marks are disabled.');
  }
  for (const [key, entry] of Object.entries(value)) {
    if (key === 'values' || key === 'datasets' || key === 'usermeta') continue;
    if (key === '$schema') continue; // A schema identifier is never downloaded.
    if (key === 'url') relativeDataPath(entry);
    if (['expr', 'signal', 'calculate', 'test', 'init', 'update'].includes(key) ||
        /Expr$/.test(key) || (key === 'filter' && typeof entry === 'string')) {
      throw new Error(`Vega-Lite expressions are disabled (${path}.${key}).`);
    }
    if (key === 'encoding' && entry && ('url' in entry || 'href' in entry)) {
      throw new Error('Vega-Lite external image and link encodings are disabled.');
    }
    if (key === 'href') throw new Error('Vega-Lite external links are disabled.');
    validateVega(entry, `${path}.${key}`);
  }
}

async function hydrateVegaData(value, loadData) {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const entry of value) await hydrateVegaData(entry, loadData);
    return;
  }
  if (Object.hasOwn(value, 'url')) {
    const path = relativeDataPath(value.url);
    if (typeof loadData !== 'function') throw new Error('Local Vega-Lite data requires options.loadData.');
    const raw = await loadData(path);
    if (typeof raw !== 'string') throw new Error(`Local data loader did not return text for "${path}".`);
    const extension = path.split('.').pop().toLowerCase();
    const format = { type: extension === 'csv' || extension === 'tsv' ? extension : 'json', ...value.format };
    value.values = vega.read(raw, format);
    delete value.url;
    delete value.format; // Already parsed by Vega's format reader, including field types.
  }
  for (const [key, entry] of Object.entries(value)) {
    if (!['values', 'datasets', 'usermeta', '$schema'].includes(key)) await hydrateVegaData(entry, loadData);
  }
}

async function renderVegaLite(source, options, colors) {
  const specification = json(source, 'Vega-Lite');
  if (!['mark', 'layer', 'facet', 'repeat', 'concat', 'hconcat', 'vconcat'].some((key) => key in specification)) {
    throw new Error('Vega-Lite requires a mark or a composed chart specification.');
  }
  validateVega(specification);
  await hydrateVegaData(specification, options.loadData);
  const config = {
    background: colors.background,
    title: { color: colors.foreground },
    axis: { labelColor: colors.foreground, titleColor: colors.foreground, domainColor: colors.foreground },
    legend: { labelColor: colors.foreground, titleColor: colors.foreground },
    text: { color: colors.foreground },
    ...specification.config
  };
  const compiled = compile({ ...specification, config }).spec;
  const deny = async () => { throw new Error('Vega network and external resource loading are disabled.'); };
  const loader = { load: deny, http: deny, file: deny, sanitize: deny };
  const runtime = vega.parse(compiled, null, { ast: true });
  let engineError;
  const logger = {
    level: () => vega.Error,
    error: (...messages) => { engineError = new Error(messages.map(String).join(' ')); },
    warn: () => {},
    info: () => {},
    debug: () => {}
  };
  const view = new vega.View(runtime, {
    renderer: 'none', loader, expr: expressionInterpreter, logger
  });
  try {
    await view.runAsync();
    if (engineError) throw engineError;
    const svg = await view.toSVG();
    if (engineError) throw engineError;
    return svg;
  } finally {
    view.finalize();
  }
}

export async function render(kind, source, options = {}) {
  try {
    if (!Object.hasOwn(DEFAULTS, kind)) throw new Error(`Unknown diagram engine "${kind}".`);
    if (typeof source !== 'string' || !source.trim()) throw new Error('Diagram source is empty.');
    const colors = palette(options);
    let svg;
    switch (kind) {
      case 'graphviz': {
        graphvizPromise ||= Graphviz.load().catch((error) => {
          graphvizPromise = undefined;
          throw error;
        });
        const graphviz = await graphvizPromise;
        svg = graphviz.dot(source);
        break;
      }
      case 'wavedrom': {
        const specification = json(source, 'WaveDrom');
        if (!specification.signal && !specification.assign && !specification.reg) {
          throw new Error('WaveDrom requires signal, assign, or reg data.');
        }
        // Each SVG includes its own skin/defs rather than depending on another block on the page.
        svg = stringify(renderWaveDrom(waveIndex++, specification, timingSkin(options.dark), false, false));
        break;
      }
      case 'vegalite':
        svg = await renderVegaLite(source, options, colors);
        break;
      case 'nomnoml':
        svg = nomnoml.renderSvg(
          `#background: ${colors.background}\n#stroke: ${colors.foreground}\n#fill: ${colors.background}\n${source}`
        );
        break;
      case 'svgbob':
        svg = renderSvgbob(source);
        break;
      case 'bytefield':
        svg = generateBytefield(source, { embedded: true });
        break;
    }
    if (typeof svg !== 'string' || !/<svg\b/.test(svg)) throw new Error('Engine did not produce an SVG.');
    return themeSvg(svg, colors);
  } catch (error) {
    throw new Error(`${kind} diagram: ${error?.message || String(error)}`, { cause: error });
  }
}
