// Search syntax, shared by the main process (repos/search.js, repos/wiki.js), the browser mock and the Search page.
//   words        every word must appear; a word also matches longer words that start with it ("plan" finds "planning")
//   "a phrase"   these words next to each other
//   -word        leave out matches with this word (or -"a phrase")
//   a OR b       either word
//   #tag         only things with this tag
//   @name        only things with this person (@"Full name" for a name with spaces)
//   type:task    only this type (note, task, link, whiteboard, table, document, wiki); plurals work too
//   in:name      only things in this list or wiki (in:"Two words")
// parse() returns the pieces; fts() turns them into an SQLite FTS5 MATCH expression (or '' when there is no text to match).
(function (g, f) {
  var m = f();

  if (typeof module === 'object' && module.exports) module.exports = m;
  else {
    g.NH = g.NH || {};
    g.NH.searchQuery = m;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  var TYPES = {
    note: 'note',
    task: 'task',
    link: 'link',
    whiteboard: 'whiteboard',
    table: 'table',
    document: 'document',
    doc: 'document',
    file: 'document',
    wiki: 'wiki',
    page: 'wiki'
  };
  var WORD = /[\p{L}\p{N}_]+/gu;

  function words(s) {
    return String(s || '')
      .toLowerCase()
      .match(WORD) || [];
  }

  // Split the query into tokens, keeping "quoted phrases" and key:"quoted values" together.
  function tokens(q) {
    var out = [],
      re = /(-?)([#@]|[a-z]+:)?"([^"]*)"?|(\S+)/gi,
      m;

    while ((m = re.exec(String(q || '')))) {
      if (m[4] !== undefined) out.push({ raw: m[4] });
      else out.push({ raw: m[1] + (m[2] || '') + '"' + m[3] + '"', neg: !!m[1], key: m[2] || '', quoted: m[3] });
    }

    return out;
  }

  function parse(q) {
    var p = { clauses: [], exclude: [], tags: [], people: [], type: '', list: '', text: [] },
      pendingOr = false;

    var addClause = function (c) {
      if (pendingOr && p.clauses.length) p.clauses[p.clauses.length - 1].push(c);
      else p.clauses.push([c]);

      pendingOr = false;
    };

    tokens(q).forEach(function (t) {
      var raw = t.raw,
        key = t.key,
        neg = t.neg,
        value = t.quoted;

      if (t.quoted === undefined) {
        neg = raw.length > 1 && raw[0] === '-';

        if (neg) raw = raw.slice(1);

        var km = /^([#@]|[a-z]+:)(.*)$/i.exec(raw);
        key = km ? km[1] : '';
        value = km ? km[2] : raw;
      }

      var k = key.toLowerCase();

      if (!neg && raw === 'OR') {
        pendingOr = p.clauses.length > 0;
        return;
      }

      if (k === '#' && value) {
        p.tags.push(value.toLowerCase());
        return;
      }

      if (k === '@' && value) {
        p.people.push(value.trim());
        return;
      }

      if (k === 'type:' && value) {
        var ty = value.toLowerCase().replace(/s$/, '');
        p.type = TYPES[ty] || TYPES[value.toLowerCase()] || ty;
        return;
      }

      if (k === 'in:' && value) {
        p.list = value.trim();
        return;
      }

      // Anything else is text; an unknown key: is just text too.
      var text = key && k !== '#' && k !== '@' ? key + value : value,
        ws = words(text);

      if (!ws.length) return;

      var phrase = t.quoted !== undefined || ws.length > 1;
      var c = { words: ws, phrase: phrase };

      if (neg) p.exclude.push(c);
      else {
        addClause(c);
        ws.forEach(function (w) {
          p.text.push(w);
        });
      }
    });

    return p;
  }

  function term(c) {
    // A phrase must match as written; a single word also matches longer words starting with it.
    return c.phrase ? '"' + c.words.join(' ') + '"' : '"' + c.words[0] + '"*';
  }

  function fts(p) {
    if (typeof p === 'string') p = parse(p);

    if (!p.clauses.length) return '';

    var s = p.clauses
      .map(function (group) {
        return group.length > 1 ? '(' + group.map(term).join(' OR ') + ')' : term(group[0]);
      })
      .join(' AND ');

    p.exclude.forEach(function (c) {
      s += ' NOT ' + term(c);
    });

    return s;
  }

  // True when the query asks for something even without words (a tag, person, type or list on its own).
  function hasFilters(p) {
    return !!(p.tags.length || p.people.length || p.type || p.list);
  }

  // Edit distance counting a swap of two neighbours as one change (Damerau-Levenshtein, optimal string alignment).
  function distance(a, b, max) {
    if (a === b) return 0;

    if (Math.abs(a.length - b.length) > max) return max + 1;

    var prev2 = [],
      prev = [],
      cur = [],
      i,
      j;

    for (j = 0; j <= b.length; j++) prev[j] = j;

    for (i = 1; i <= a.length; i++) {
      cur = [i];
      var best = i;

      for (j = 1; j <= b.length; j++) {
        var cost = a[i - 1] === b[j - 1] ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);

        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1);

        if (cur[j] < best) best = cur[j];
      }

      if (best > max) return max + 1;

      prev2 = prev;
      prev = cur;
    }

    return prev[b.length];
  }

  // The closest known word for a misspelt one: at most one change for short words, two for longer ones; more common
  // words win ties. dict is a Map of word -> how often it appears. Returns '' when nothing is close.
  function closest(word, dict) {
    var w = String(word || '').toLowerCase();

    if (w.length < 4 || dict.has(w)) return '';

    var max = w.length <= 5 ? 1 : 2,
      bestWord = '',
      bestD = max + 1,
      bestN = 0;

    dict.forEach(function (n, cand) {
      if (cand.length < 3 || Math.abs(cand.length - w.length) > max) return;

      var d = distance(w, cand, max);

      if (d < bestD || (d === bestD && d <= max && n > bestN)) {
        bestD = d;
        bestWord = cand;
        bestN = n;
      }
    });

    return bestD <= max ? bestWord : '';
  }

  // The query with misspelt words replaced: "recepie plan" -> "recipe plan". known(w) says a word already has matches.
  function suggest(q, dict, known) {
    var changed = false;
    var out = String(q || '').replace(/(^|\s)([\p{L}\p{N}_]{4,})(?=\s|$)/gu, function (all, lead, w) {
      if (known && known(w.toLowerCase())) return all;

      var c = closest(w, dict);

      if (!c) return all;

      changed = true;
      return lead + c;
    });

    return changed ? out : '';
  }

  return {
    TYPES: TYPES,
    words: words,
    parse: parse,
    fts: fts,
    hasFilters: hasFilters,
    distance: distance,
    closest: closest,
    suggest: suggest
  };
});
