// Pure helpers shared by main, renderer and tests. No DOM, no Node-only APIs.
(function (g, f) {
  var m = f();

  if (typeof module === 'object' && module.exports) module.exports = m;
  else {
    g.NH = g.NH || {};
    g.NH.util = m;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // Interface text goes through the shared translation core (src/shared/i18n.js).
  var tr = typeof module === 'object' && module.exports ? require('./i18n').tr : function (t, v) { return self.NH.i18nCore.tr(t, v); };
  var TYPES = {
    note: { label: tr('Note'), plural: tr('Notes'), glyph: 'N' },
    task: { label: tr('Task'), plural: tr('Tasks'), glyph: 'T' },
    link: { label: tr('Link'), plural: tr('Links'), glyph: 'L' },
    document: { label: tr('Document'), plural: tr('Documents'), glyph: 'D' },
    whiteboard: { label: tr('Whiteboard'), plural: tr('Whiteboards'), glyph: 'W' },
    table: { label: tr('Table'), plural: tr('Tables'), glyph: 'B' }
  };
  var CONTENT_TYPES = ['note', 'task', 'whiteboard', 'table'];
  var RESOURCE_KINDS = {
    link: { label: tr('Links'), one: tr('Link') },
    pdf: { label: tr('PDFs'), one: 'PDF' },
    doc: { label: tr('Documents'), one: tr('Document') },
    sheet: { label: tr('Sheets'), one: tr('Sheet') },
    slides: { label: tr('Presentations'), one: tr('Slides') },
    image: { label: tr('Images'), one: tr('Image') },
    other: { label: tr('Other files'), one: tr('File') }
  };
  var EXT = {
    pdf: ['pdf'],
    doc: ['doc', 'docx', 'odt', 'rtf', 'txt', 'md', 'pages'],
    sheet: ['xls', 'xlsx', 'xlsm', 'csv', 'tsv', 'ods', 'numbers'],
    slides: ['ppt', 'pptx', 'odp', 'key'],
    image: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'heic']
  };
  // Document types added in Settings: { label, ext: 'a, b' }. They are checked before the built-in ones.
  var CUSTOM = [];
  function setCustomKinds(list) {
    CUSTOM.forEach(function (c) {
      delete RESOURCE_KINDS[c.key];
    });
    CUSTOM = [];
    (list || []).forEach(function (t) {
      var name = String((t && t.label) || '').trim(),
        ext = String((t && t.ext) || '')
          .toLowerCase()
          .split(/[\s,;.]+/)
          .filter(Boolean);

      if (!name || !ext.length) return;

      var key = 'c_' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

      if (RESOURCE_KINDS[key]) return;

      RESOURCE_KINDS[key] = { label: name + 's', one: name, custom: true };
      CUSTOM.push({ key: key, ext: ext });
    });
  }
  function isResource(it) {
    return !!it && (it.type === 'link' || it.type === 'document');
  }
  // Resource kind from the item type and file extension: link, pdf, doc, sheet, slides, image or other.
  function resourceKind(it) {
    if (!it) return null;

    if (it.type === 'link') return 'link';

    if (it.type !== 'document') return null;

    var n = String((it.document && it.document.file_name) || it.title || '').toLowerCase(),
      e = n.indexOf('.') >= 0 ? n.split('.').pop() : '';

    for (var i = 0; i < CUSTOM.length; i++) if (CUSTOM[i].ext.indexOf(e) >= 0) return CUSTOM[i].key;

    for (var k in EXT) if (EXT[k].indexOf(e) >= 0) return k;

    return 'other';
  }
  var LINK_FORMATS = {
    web: { label: tr('Web'), fallback: '' },
    slack: { label: tr('Slack'), fallback: tr('Slack message') },
    gchat: { label: tr('Google Chat'), fallback: tr('Google Chat message') },
    teams: { label: tr('Teams'), fallback: tr('Teams message') },
    email: { label: tr('Email'), fallback: tr('Email') },
    file: { label: tr('File link'), fallback: tr('File') }
  };
  // What a link points to, detected from the URL: web, slack, gchat, teams or email.
  function linkFormat(it) {
    var url = String((it && it.url) || (typeof it === 'string' ? it : '') || ''),
      m = /^([a-z][a-z0-9+.-]*):/i.exec(url),
      scheme = m ? m[1].toLowerCase() : '',
      host = hostOf(url);

    if (scheme === 'file') return 'file';

    if (scheme === 'slack' || /(^|\.)slack\.com$/.test(host)) return 'slack';

    if (scheme === 'msteams' || /^teams\.(microsoft|live)\.com$/.test(host)) return 'teams';

    if (host === 'chat.google.com' || (host === 'mail.google.com' && /\/chat\b/.test(url))) return 'gchat';

    if (
      scheme === 'mailto' ||
      scheme === 'ms-outlook' ||
      scheme === 'outlook' ||
      /^(outlook\.(office|office365|live)\.com|mail\.google\.com|mail\.yahoo\.com)$/.test(host)
    )
      return 'email';

    return 'web';
  }
  function hostOf(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch (e) {
      return '';
    }
  }
  var MON = [tr('Jan'), tr('Feb'), tr('Mar'), tr('Apr'), tr('May'), tr('Jun'), tr('Jul'), tr('Aug'), tr('Sep'), tr('Oct'), tr('Nov'), tr('Dec')];
  function pad(n) {
    return n < 10 ? '0' + n : '' + n;
  }
  function dayKey(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function addDays(key, n) {
    var p = key.split('-');
    return dayKey(new Date(+p[0], +p[1] - 1, +p[2] + n));
  }
  function dueBucket(due, done) {
    if (!due || done) return null;

    var d = due.slice(0, 10),
      t = dayKey();

    if (d < t) return 'overdue';

    if (d === t) return 'today';

    if (d <= addDays(t, 7)) return 'week';

    return 'later';
  }
  function fmtDate(s) {
    if (!s) return '';

    var p = s.slice(0, 10).split('-');
    return MON[+p[1] - 1] + ' ' + +p[2];
  }
  function fmtSize(n) {
    if (n == null) return '';

    if (n < 1024) return n + ' B';

    if (n < 1048576) return Math.round(n / 1024) + ' KB';

    return (n / 1048576).toFixed(1) + ' MB';
  }
  function escapeHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function extractWikiLinks(text) {
    var out = [],
      re = /\[\[([^\]\n]+)\]\]/g,
      m;

    while ((m = re.exec(text || ''))) out.push(m[1].trim());

    return out;
  }
  function prependTemplate(body, template) {
    return String(template).replace(/\s+$/, '') + (body ? '\n\n' + body : '');
  }
  function ftsQuery(q) {
    var t =
      String(q || '')
        .toLowerCase()
        .match(/[\p{L}\p{N}_]+/gu) || [];
    return t
      .map(function (x) {
        return '"' + x + '"*';
      })
      .join(' ');
  }
  // Repeating tasks. rule: { freq: daily|weekly|monthly|yearly, interval, days (weekly: 0=Sun..6), anchor (day of month), month (0-11, yearly), end: { date } | { count } }
  function parseKey(k) {
    var p = String(k).slice(0, 10).split('-');
    return new Date(+p[0], +p[1] - 1, +p[2]);
  }
  function daysIn(y, m) {
    return new Date(y, m + 1, 0).getDate();
  }
  // The recurrence date after `due`, or null when the rule has ended.
  function nextDue(rule, due) {
    if (!rule || !due) return null;

    var d = parseKey(due),
      n = Math.max(1, +rule.interval || 1),
      out;

    if (rule.freq === 'daily') out = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
    else if (rule.freq === 'weekly') {
      var days =
        rule.days && rule.days.length
          ? rule.days.slice().sort(function (a, b) {
              return a - b;
            })
          : null;

      if (!days) out = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * n);
      else {
        var dow = d.getDay(),
          later = days.filter(function (x) {
            return x > dow;
          })[0];
        out =
          later != null
            ? new Date(d.getFullYear(), d.getMonth(), d.getDate() + (later - dow))
            : new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * n - dow + days[0]);
      }
    } else if (rule.freq === 'monthly') {
      var m = d.getMonth() + n,
        yy = d.getFullYear() + Math.floor(m / 12),
        mm = ((m % 12) + 12) % 12;
      out = new Date(yy, mm, Math.min(rule.anchor || d.getDate(), daysIn(yy, mm)));
    } else if (rule.freq === 'yearly') {
      var y2 = d.getFullYear() + n,
        mo = rule.month != null ? rule.month : d.getMonth();
      out = new Date(y2, mo, Math.min(rule.anchor || d.getDate(), daysIn(y2, mo)));
    } else return null;

    var key = dayKey(out);
    return rule.end && rule.end.date && key > rule.end.date ? null : key;
  }
  function ordinal(n) {
    var s = ['th', 'st', 'nd', 'rd'],
      v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }
  function ruleText(r) {
    var n = Math.max(1, +r.interval || 1);
    // One whole phrase per unit and count, so a language pack can word each one its own way.
    var every = r && {
      daily: n > 1 ? tr('Every {n} days', { n: n }) : tr('Every day'),
      weekly: n > 1 ? tr('Every {n} weeks', { n: n }) : tr('Every week'),
      monthly: n > 1 ? tr('Every {n} months', { n: n }) : tr('Every month'),
      yearly: n > 1 ? tr('Every {n} years', { n: n }) : tr('Every year')
    }[r.freq];

    if (!every) return '';

    var s = every,
      DOW = [tr('Sun'), tr('Mon'), tr('Tue'), tr('Wed'), tr('Thu'), tr('Fri'), tr('Sat')];

    if (r.freq === 'weekly' && r.days && r.days.length)
      s = tr('{rule} on {days}', {
        rule: s,
        days: r.days
          .slice()
          .sort(function (a, b) {
            return a - b;
          })
          .map(function (x) {
            return DOW[x];
          })
          .join(', ')
      });

    if (r.freq === 'monthly' && r.anchor) s = tr('{rule} on the {day}', { rule: s, day: ordinal(r.anchor) });

    if (r.freq === 'yearly' && r.anchor && r.month != null) s = tr('{rule} on {month} {day}', { rule: s, month: MON[r.month], day: r.anchor });

    if (r.end && r.end.date) s = tr('{rule}, until {date}', { rule: s, date: fmtDate(r.end.date) });
    else if (r.end && r.end.count) s = tr('{rule}, {n} times', { rule: s, n: r.end.count });

    return s;
  }

  // Tag label colors: 20 to start with. Text color is chosen for contrast.
  var TAG_COLORS = [
    '#e5484d',
    '#f76b15',
    '#f5a524',
    '#e5c000',
    '#8db600',
    '#30a46c',
    '#12a594',
    '#0ea5c6',
    '#0091ff',
    '#3e63dd',
    '#6e56cf',
    '#8e4ec6',
    '#c2379f',
    '#e93d82',
    '#9e6c00',
    '#8b8d98',
    '#46494f',
    '#ffc9c9',
    '#bde8d2',
    '#c6d9ff'
  ];
  function inkOn(hex) {
    var s = String(hex).replace('#', '');

    if (s.length === 3)
      s = s
        .split('')
        .map(function (c) {
          return c + c;
        })
        .join('');

    function lin(v) {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    }
    var L =
      0.2126 * lin(parseInt(s.slice(0, 2), 16)) +
      0.7152 * lin(parseInt(s.slice(2, 4), 16)) +
      0.0722 * lin(parseInt(s.slice(4, 6), 16));
    // Whichever of dark ink or white gives the higher contrast ratio against the background.
    return (L + 0.05) / (0.0103 + 0.05) >= 1.05 / (L + 0.05) ? '#1a1a1a' : '#ffffff';
  }

  // Tags are one word: letters, numbers, - and _. A leading # is dropped; case is ignored.
  function normalizeTag(s) {
    return String(s || '')
      .trim()
      .replace(/^#+/, '')
      .toLowerCase();
  }
  function validTag(s) {
    return /^[\p{L}\p{N}_-]+$/u.test(s) && s.length <= 40;
  }
  function isUrl(s) {
    return /^https?:\/\/\S+$/i.test(String(s || '').trim());
  }
  function detectType(text) {
    var t = String(text || '').trim();

    if (isUrl(t)) return 'link';

    if (/^(todo|task)[:\s]/i.test(t) || /^- \[ \]/.test(t)) return 'task';

    return 'note';
  }
  function titleFrom(text) {
    var line = String(text || '')
      .trim()
      .split(/\r?\n/)[0]
      .replace(/^#+\s*/, '')
      .replace(/^(todo|task)[:\s]+/i, '')
      .replace(/^- \[ \]\s*/, '');
    return line.slice(0, 120) || tr('Untitled');
  }
  function debounce(fn, ms) {
    var t;
    return function () {
      var a = arguments,
        s = this;
      clearTimeout(t);
      t = setTimeout(function () {
        fn.apply(s, a);
      }, ms);
    };
  }
  return {
    CONTENT_TYPES: CONTENT_TYPES,
    RESOURCE_KINDS: RESOURCE_KINDS,
    setCustomKinds: setCustomKinds,
    isResource: isResource,
    resourceKind: resourceKind,
    hostOf: hostOf,
    linkFormat: linkFormat,
    LINK_FORMATS: LINK_FORMATS,
    TYPES: TYPES,
    dayKey: dayKey,
    addDays: addDays,
    dueBucket: dueBucket,
    fmtDate: fmtDate,
    fmtSize: fmtSize,
    escapeHtml: escapeHtml,
    extractWikiLinks: extractWikiLinks,
    prependTemplate: prependTemplate,
    ftsQuery: ftsQuery,
    isUrl: isUrl,
    normalizeTag: normalizeTag,
    validTag: validTag,
    nextDue: nextDue,
    ruleText: ruleText,
    TAG_COLORS: TAG_COLORS,
    inkOn: inkOn,
    detectType: detectType,
    titleFrom: titleFrom,
    debounce: debounce
  };
});
