// Finds the user-visible text in Note Hub's own JavaScript, for the translation catalog and its test.
// A small tokenizer (strings, template literals, comments, regular expressions) that keeps a stack of open brackets, so
// every string literal knows the call it is an argument of, which argument it is, and the property name it is the value of.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SOURCES = ['src/renderer/js', 'src/main', 'src/shared'];
// Files that are not ours to translate, or that build text in their own way.
const SKIP = [
  /[\\/]vendor[\\/]/,
  /[\\/]build[\\/]/,
  /src[\\/]shared[\\/]i18n-catalog\.js$/,
  /src[\\/]renderer[\\/]js[\\/]core[\\/]i18n\.js$/,
  // AI prompts and tool descriptions are read by the model, not shown as interface text.
  /src[\\/]main[\\/]services[\\/]ai[\\/]tools[\\/]/,
  /src[\\/]main[\\/]services[\\/]ai[\\/]prompt/,
  /src[\\/]main[\\/]services[\\/]ai[\\/]schema\.js$/,
  /src[\\/]main[\\/]services[\\/]ai[\\/]mcp\.js$/
];

function files() {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (SKIP.some((r) => r.test(p))) continue;
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.js')) out.push(p);
    }
  };
  SOURCES.forEach((s) => walk(path.join(ROOT, s)));
  return out;
}

const PUNCT_BEFORE_REGEX = new Set(['(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '<', '>', '~', '^', 'return', 'typeof', 'case', 'do', 'else', 'in', 'of', '&&', '||', '??', '=>', '===', '!==', '==', '!=']);

// Tokens: { t: 'str'|'tpl'|'id'|'num'|'p', v, s, e } (s/e are offsets into the source).
function tokenize(src) {
  const out = [];
  let i = 0;
  const n = src.length;
  const last = () => out[out.length - 1];
  while (i < n) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
      i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '/') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const e = src.indexOf('*/', i + 2);
      i = e < 0 ? n : e + 2;
      continue;
    }
    if (c === "'" || c === '"') {
      const s = i;
      i++;
      let v = '';
      while (i < n && src[i] !== c) {
        if (src[i] === '\\') {
          v += src[i] + src[i + 1];
          i += 2;
        } else v += src[i++];
      }
      i++;
      out.push({ t: 'str', q: c, raw: v, v: unescape(v), s, e: i });
      continue;
    }
    if (c === '`') {
      const s = i;
      i++;
      let depth = 0;
      while (i < n) {
        if (src[i] === '\\') {
          i += 2;
          continue;
        }
        if (depth === 0 && src[i] === '`') break;
        if (src[i] === '$' && src[i + 1] === '{') {
          depth++;
          i += 2;
          continue;
        }
        if (depth > 0 && src[i] === '}') depth--;
        else if (depth > 0 && src[i] === '{') depth++;
        i++;
      }
      i++;
      out.push({ t: 'tpl', v: src.slice(s, i), s, e: i });
      continue;
    }
    if (c === '/') {
      const p = last();
      const regexOk = !p || (p.t === 'p' && PUNCT_BEFORE_REGEX.has(p.v)) || (p.t === 'id' && PUNCT_BEFORE_REGEX.has(p.v));
      if (regexOk) {
        const s = i;
        i++;
        let cls = false;
        while (i < n) {
          if (src[i] === '\\') {
            i += 2;
            continue;
          }
          if (src[i] === '[') cls = true;
          else if (src[i] === ']') cls = false;
          else if (src[i] === '/' && !cls) break;
          else if (src[i] === '\n') break;
          i++;
        }
        i++;
        while (i < n && /[a-z]/.test(src[i])) i++;
        out.push({ t: 're', v: src.slice(s, i), s, e: i });
        continue;
      }
    }
    if (/[A-Za-z_$]/.test(c)) {
      const s = i;
      while (i < n && /[A-Za-z0-9_$]/.test(src[i])) i++;
      out.push({ t: 'id', v: src.slice(s, i), s, e: i });
      continue;
    }
    if (/[0-9]/.test(c)) {
      const s = i;
      while (i < n && /[0-9A-Za-z_.]/.test(src[i])) i++;
      out.push({ t: 'num', v: src.slice(s, i), s, e: i });
      continue;
    }
    const three = src.slice(i, i + 3),
      two = src.slice(i, i + 2);
    const op = ['===', '!==', '...', '**=', '&&=', '||=', '??='].includes(three)
      ? three
      : ['=>', '&&', '||', '??', '==', '!=', '<=', '>=', '+=', '-=', '++', '--', '?.'].includes(two)
        ? two
        : c;
    out.push({ t: 'p', v: op, s: i, e: i + op.length });
    i += op.length;
  }
  return out;
}

function unescape(raw) {
  return raw.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|.)/g, (m, x) => {
    if (x[0] === 'u') return String.fromCodePoint(parseInt(x[1] === '{' ? x.slice(2, -1) : x.slice(1), 16));
    if (x[0] === 'x' && x.length === 3) return String.fromCharCode(parseInt(x.slice(1), 16));
    return { n: '\n', t: '\t', r: '\r', 0: '\0' }[x] || x;
  });
}

// For every string literal: the call it is inside (name, argument index), the property it is the value of, and its neighbours.
function literals(src) {
  const toks = tokenize(src);
  const stack = [];
  const res = [];
  // Where each bracket closes, to see what follows a list ([...].includes(x) is a lookup, not text).
  const closeOf = {};
  {
    const open = [];
    toks.forEach((t, i) => {
      if (t.t !== 'p') return;
      if (t.v === '(' || t.v === '[' || t.v === '{') open.push(i);
      else if (t.v === ')' || t.v === ']' || t.v === '}') closeOf[open.pop()] = i;
    });
  }
  for (let k = 0; k < toks.length; k++) {
    const tk = toks[k];
    if (tk.t === 'p' && (tk.v === '(' || tk.v === '[' || tk.v === '{')) {
      let call = null;
      if (tk.v === '(') {
        // name: the identifier chain before "(", e.g. ui.btn or NH.ui.btn or h or new Error
        let j = k - 1;
        const parts = [];
        while (j >= 0 && toks[j].t === 'id') {
          parts.unshift(toks[j].v);
          if (j - 1 >= 0 && toks[j - 1].t === 'p' && (toks[j - 1].v === '.' || toks[j - 1].v === '?.')) j -= 2;
          else break;
        }
        if (parts.length) {
          call = parts.join('.');
          if (j - 1 >= 0 && toks[j - 1].t === 'id' && toks[j - 1].v === 'new') call = 'new ' + call;
          if (j - 1 >= 0 && toks[j - 1].t === 'id' && toks[j - 1].v === 'function') call = null;
        }
      }
      stack.push({ open: tk.v, call, arg: 0, key: null, tok: k });
      continue;
    }
    if (tk.t === 'p' && (tk.v === ')' || tk.v === ']' || tk.v === '}')) {
      stack.pop();
      continue;
    }
    const top = stack[stack.length - 1];
    if (tk.t === 'p' && tk.v === ',' && top) {
      top.arg++;
      top.key = null;
      continue;
    }
    if (tk.t === 'str') {
      const prev = toks[k - 1],
        next = toks[k + 1];
      // A property key ("label": or 'aria-label':) is not a value.
      if (next && next.t === 'p' && next.v === ':' && top && top.open === '{' && (!prev || prev.v === '{' || prev.v === ',')) continue;
      let key = null;
      if (top && top.open === '{' && prev && prev.t === 'p' && prev.v === ':') {
        const kt = toks[k - 2];
        if (kt && (kt.t === 'id' || kt.t === 'str')) key = kt.t === 'id' ? kt.v : kt.v;
      }
      // Assignment such as el.title = 'x'
      let assign = null;
      if (prev && prev.t === 'p' && prev.v === '=' && toks[k - 2] && toks[k - 2].t === 'id') assign = toks[k - 2].v;
      // Inside a ternary in a property value, find the property: walk back over the expression to the ":" after a key.
      if (!key && top && top.open === '{') {
        for (let j = k - 1; j > top.tok; j--) {
          const x = toks[j];
          if (x.t === 'p' && x.v === ',') break;
          if (x.t === 'p' && x.v === ':' && toks[j - 1] && (toks[j - 1].t === 'id' || toks[j - 1].t === 'str') && toks[j - 2] && (toks[j - 2].v === '{' || toks[j - 2].v === ',')) {
            key = toks[j - 1].v;
            break;
          }
        }
      }
      const concat = (prev && prev.t === 'p' && prev.v === '+') || (next && next.t === 'p' && next.v === '+');
      // A list that is only searched or turned into a set holds values to compare, not text to show.
      let lookup = false;
      if (top && top.open === '[') {
        const c = closeOf[top.tok];
        const a1 = toks[c + 1],
          a2 = toks[c + 2];
        if (a1 && a1.v === '.' && a2 && /^(includes|indexOf|has|some|find|every|filter)$/.test(a2.v)) lookup = true;
        const b1 = toks[top.tok - 1],
          b2 = toks[top.tok - 2];
        if (b1 && b1.v === '(' && b2 && /^(Set|Map)$/.test(b2.v)) lookup = true;
      }
      res.push({
        value: tk.v,
        raw: tk.raw,
        q: tk.q,
        s: tk.s,
        e: tk.e,
        call: top && top.open === '(' ? top.call : null,
        arg: top && top.open === '(' ? top.arg : null,
        firstArg: top && top.open === '(' && top.arg === 0 ? firstArgLiteral(toks, top.tok) : null,
        key,
        assign,
        concat,
        lookup,
        frame: top ? top.open : null,
        prev: prev ? prev.v : null,
        next: next ? next.v : null,
        wrapped: !!(top && top.open === '(' && /(^|\.)(tr|t|trParts|trKey)$/.test(top.call || '') && top.arg === 0),
        line: src.slice(0, tk.s).split('\n').length
      });
    }
  }
  return res;
}
function firstArgLiteral(toks, openIndex) {
  const t = toks[openIndex + 1];
  return t && t.t === 'str' ? t.v : null;
}

// Looks like words a person reads, not an id, class name, selector, path or format code.
function isText(v) {
  if (!/[A-Za-z]{2,}/.test(v)) return false;
  if (/^(https?:|file:|nh:|data:|mailto:|\/|\.|#|--|@media)/.test(v)) return false;
  if (!/ /.test(v) && /^[a-z0-9_.:\-]+$/.test(v)) return false; // ids, class names, keys
  if (/^[a-z]+([A-Z][a-z]+)+$/.test(v)) return false; // camelCase ids
  if (/^[A-Z_]+$/.test(v)) return false; // CONSTANTS
  if (/[{};]\s*$/.test(v) && /:/.test(v)) return false; // CSS
  if (/<\/?(a|b|i|p|br|hr|div|span|code|pre|svg|path|g|rect|circle|line|text|strong|em|ul|ol|li|img|table|thead|tbody|tr|td|th|h[1-6]|input|button|label|select|option|kbd|mark|sup|sub|u|s)\b[^>]*>/.test(v)) return false; // HTML
  return /^[A-Z0-9"'(‘“…+]/.test(v) || / /.test(v);
}

// Where text is shown. Each rule says which literal in a call or property is interface text.
const CALL_ARGS = {
  h: (a) => a >= 2,
  btn: (a) => a === 0,
  pill: (a) => a === 0,
  empty: (a) => a === 0,
  field: (a) => a === 0,
  toast: (a) => a === 0,
  confirm: (a) => a <= 1,
  prompt: (a) => a <= 1,
  copyBtn: (a) => a === 1,
  iconBtn: (a) => a === 1,
  row: (a) => a === 0 || a === 2,
  listOptions: (a) => a === 0,
  Error: (a) => a === 0,
  fail: (a) => a === 0,
  note: (a) => a === 0,
  setStatus: (a) => a === 0,
  showError: (a) => a === 0
};
const KEYS = new Set(['title', 'label', 'placeholder', 'note', 'aria-label', 'hint', 'message', 'detail', 'buttonLabel', 'empty', 'emptyText', 'tooltip', 'okLabel', 'cancelLabel', 'heading', 'subtitle', 'description', 'confirm']);
const ASSIGN = new Set(['title', 'textContent', 'placeholder', 'innerText', 'ariaLabel']);
// Calls whose text arguments are data, not interface text.
const NOT_UI = /^(console\.|require$|.*\.(get|set|has|add|delete|includes|startsWith|endsWith|indexOf|split|join|replace|match|test|querySelector|querySelectorAll|closest|matches|getItem|setItem|removeItem|dispatchEvent|addEventListener|removeEventListener|createElement|setProperty|getPropertyValue|on|once|send|invoke|handle|emit|go|call|log|warn|error)$)/;

// Values of these properties are ids, classes, names of things and other data, not text.
const DATA_KEYS = /^(instruction|system|prompt|type|kind|id|key|class|className|cls|value|name|icon|mode|route|target|side|align|format|by|code|role|lang|font|family|fontFamily|mime|ext|accept|href|src|url|field|path|cmd|command|shortcut|accelerator|event|action|sort|dir|tag|tagName|color|bg|fg|style|width|height|state|status|source|sql|q|lang|language|theme|view|kindOf|unit|currency|locale|channel|method|selector|css|pattern|regex|re|prefix|suffix|sep|separator|delimiter|ch|char|chars)$/;
const COMPARE = new Set(['===', '!==', '==', '!=', 'case', 'in', 'instanceof']);
// Key names, font lists, SQL and similar look like words but must stay as they are.
const NOT_TEXT = [
  /^(Enter|Escape|Esc|Tab|Backspace|Delete|Insert|Home|End|PageUp|PageDown|Shift|Control|Alt|Meta|Space|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|F\d{1,2}|Mod|CommandOrControl)$/,
  /(sans-serif|serif|monospace|system-ui|cursive|-apple-system|BlinkMacSystemFont)\b/,
  /^(SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|PRAGMA|WITH|REPLACE)\b/,
  /^[A-Z][A-Za-z]*(\.[A-Za-z]+)+$/, // Namespaced names (NH.ui)
  /\n/, // code and templates inserted into notes
  /^Bearer\b/,
  /\b(ASC|DESC|IS NULL)\b/,
  /\w=\\?"/, // HTML attributes
  /^[a-z0-9 _.-]*-[a-z0-9 _.-]*$/, // class names, command lines
  /^((Mod|Ctrl|Cmd|Alt|Shift|Option|Meta)\+)+\S/, // key bindings
  /^(Mod|Ctrl|Cmd|Option)$/
];
// Files where text in lists and values (not only in the calls and properties above) is checked: the window, and shared
// modules that make interface labels. The main process reports to people only through errors and menus.
const BROAD = /src[\\/](renderer[\\/]js|shared)[\\/]/;
const NOT_BROAD = /(src[\\/]shared[\\/](xlsx|richSchema|deps|tree|frontmatter|channels|searchQuery|imageResource)\.js|sampleProject\.js)$/;

function broadText(v) {
  if (!isText(v) || NOT_TEXT.some((r) => r.test(v))) return false;
  // A capitalised word, or words with a space: "Due", "Board view", "by due date".
  return /^[A-Z][a-z]/.test(v) || /^[A-Z]{2,}[a-z]* [a-z]/.test(v) || /^[a-z]+( [a-z]+)+[.?!:]?$/.test(v) || /[a-z] [a-zA-Z]/.test(v);
}

function role(l, file) {
  if (l.wrapped) return 'wrapped';
  const last = l.call ? l.call.split('.').pop() : null;
  if (l.call && /^new (Error|TypeError|RangeError)$/.test(l.call)) return l.arg === 0 ? 'ui' : null;
  if (l.call && NOT_UI.test(l.call)) {
    if (/setAttribute$/.test(l.call)) return null;
    return null;
  }
  if (l.call && /setAttribute$/.test(l.call) && l.arg === 1 && /^(aria-label|title|placeholder)$/.test(l.firstArg || '')) return 'ui';
  if (l.key && KEYS.has(l.key)) return 'ui';
  if (l.assign && ASSIGN.has(l.assign)) return 'ui';
  if (last && CALL_ARGS[last] && CALL_ARGS[last](l.arg)) return 'ui';
  // Everywhere else in the window and shared display modules: text-looking values, except comparisons, data properties,
  // lookups and arguments of data calls.
  if (!file || !BROAD.test(file) || NOT_BROAD.test(file)) return null;
  if (!broadText(l.value) || COMPARE.has(l.prev) || COMPARE.has(l.next) || l.lookup) return null;
  if (l.key && (DATA_KEYS.test(l.key) || l.key.includes('.'))) return null;
  const tail = l.call ? l.call.split('.').pop() : '';
  // Methods of data objects (set.add, map.get, str.split); a plain helper such as add('Tags', …) may show its text.
  if (l.call && (l.call.includes('.') || tail !== 'add') && /^(get|set|has|add|delete|includes|startsWith|endsWith|indexOf|split|join|replace|match|test|querySelector|querySelectorAll|closest|matches|getItem|setItem|removeItem)$/.test(tail)) return null;
  if (/^(translated|instruction)$/.test(tail)) return null;
  if (l.call && (NOT_UI.test(l.call) || /(^|\.)(t|prepare|run|all|exec|require|fetch|matchMedia|postMessage|toggle|contains|remove|replaceAll|execCommand|insertText|createElementNS|setAttribute|getAttribute|removeAttribute|keys|values|entries|localeCompare|define|register|warn)$/.test(l.call))) return null;
  if (l.assign && DATA_KEYS.test(l.assign)) return null;
  return 'ui';
}

// Every interface text in a file: { value, line, wrapped, concat }. Give the file path to include the broad rule.
function scan(src, file) {
  const ignored = new Set();
  src.split('\n').forEach((line, i) => {
    if (/i18n-ignore/.test(line)) ignored.add(i + 1);
  });
  return literals(src)
    .filter((l) => !ignored.has(l.line))
    .map((l) => ({ ...l, role: role(l, file) }))
    .filter((l) => l.role && l.role !== 'wrapped' && isText(l.value) && !NOT_TEXT.some((r) => r.test(l.value)));
}

module.exports = { ROOT, files, tokenize, literals, scan, isText, role };
