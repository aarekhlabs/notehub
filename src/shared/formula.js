// Formulas for calculated fields: a small expression language, parsed into a tree and evaluated without eval.
// Fields are written in brackets ([Amount], [Lines / Qty]). Row formulas give one value per row (dimension or metric);
// a formula that uses SUM, AVG, COUNT, COUNT_DISTINCT, MIN, MAX or MEDIAN is a metric worked out over a group of rows.
(function (g, f) {
  var m = f();

  if (typeof module === 'object' && module.exports) module.exports = m;
  else {
    g.NH = g.NH || {};
    g.NH.formula = m;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // Interface text goes through the shared translation core (src/shared/i18n.js).
  var tr = typeof module === 'object' && module.exports ? require('./i18n').tr : function (t, v) { return self.NH.i18nCore.tr(t, v); };
  var LIM = { length: 2000, depth: 60 };
  var AGGREGATES = { SUM: 1, AVG: 1, COUNT: 1, COUNT_DISTINCT: 1, MIN: 1, MAX: 1, MEDIAN: 1 };
  // Name: [smallest number of arguments, largest (-1 for any)]
  var ROW_FUNCTIONS = {
    IF: [3, 3],
    IFS: [2, -1],
    IFNULL: [2, 2],
    COALESCE: [1, -1],
    ISNULL: [1, 1],
    ROUND: [1, 2],
    ABS: [1, 1],
    FLOOR: [1, 1],
    CEIL: [1, 1],
    SQRT: [1, 1],
    POWER: [2, 2],
    LEAST: [1, -1],
    GREATEST: [1, -1],
    CONCAT: [1, -1],
    UPPER: [1, 1],
    LOWER: [1, 1],
    TRIM: [1, 1],
    LEN: [1, 1],
    LEFT: [2, 2],
    RIGHT: [2, 2],
    CONTAINS: [2, 2],
    NUMBER: [1, 1],
    TEXT: [1, 1],
    YEAR: [1, 1],
    MONTH: [1, 1],
    DAY: [1, 1],
    WEEKDAY: [1, 1],
    DATEDIFF: [2, 2],
    DATEADD: [2, 2],
    TODAY: [0, 0]
  };
  // The list shown in the formula editor: [name, how to write it, what it does]
  var HELP = [
    ['SUM', 'SUM([Amount])', tr('Total of a number over the rows in each group')],
    ['AVG', 'AVG([Amount])', tr('Average over the rows in each group')],
    ['COUNT', 'COUNT() or COUNT([Field])', tr('Number of rows, or of rows with a value')], // i18n-ignore
    ['COUNT_DISTINCT', 'COUNT_DISTINCT([Field])', tr('Number of different values')],
    ['MIN', 'MIN([Amount])', tr('Smallest value in each group')],
    ['MAX', 'MAX([Amount])', tr('Largest value in each group')],
    ['MEDIAN', 'MEDIAN([Amount])', tr('Middle value in each group')],
    ['IF', 'IF([Amount] > 100, "Large", "Small")', tr('One value or another')],
    ['IFS', 'IFS([Score] >= 90, "A", [Score] >= 75, "B", "C")', tr('The first value whose test is true, else the last value')],
    ['IFNULL', 'IFNULL([Discount], 0)', tr('A replacement when the value is empty')],
    ['ROUND', 'ROUND([Amount] * 1.2, 2)', tr('Rounds to a number of decimals')],
    ['CONCAT', 'CONCAT([First], " ", [Last])', tr('Joins text. The & sign does the same.')],
    ['UPPER', 'UPPER([Code])', tr('Text in capitals. LOWER, TRIM and LEN work the same way.')],
    ['LEFT', 'LEFT([Code], 3)', tr('The first characters. RIGHT gives the last.')],
    ['CONTAINS', 'CONTAINS([Notes], "urgent")', tr('True when the text contains the word')],
    ['YEAR', 'YEAR([Date])', tr('Year of a date. MONTH, DAY and WEEKDAY work the same way.')],
    ['DATEDIFF', 'DATEDIFF([Due], [Start])', tr('Days between two dates')],
    ['DATEADD', 'DATEADD([Start], 30)', tr('A date a number of days later')],
    ['TODAY', 'TODAY()', tr('Today\u2019s date')],
    ['LEAST', 'LEAST([A], [B])', tr('Smallest of several values. GREATEST gives the largest.')],
    ['ABS', 'ABS([Change])', tr('Value without its sign. FLOOR, CEIL and SQRT work the same way.')],
    ['NUMBER', 'NUMBER([Code])', tr('Text turned into a number. TEXT does the opposite.')]
  ];

  function fail(message, at) {
    var e = new Error(message);
    e.at = at;
    throw e;
  }

  // ---- reading the text ----
  function tokens(text) {
    var out = [],
      i = 0,
      s = String(text),
      m;

    while (i < s.length) {
      var c = s.charAt(i);

      if (/\s/.test(c)) {
        i++;
        continue;
      }

      if (c === '[') {
        var end = s.indexOf(']', i + 1);

        if (end < 0) fail(tr('A field name is missing its closing ]'), i);

        out.push({ t: 'field', v: s.slice(i + 1, end).trim(), at: i });
        i = end + 1;
        continue;
      }

      if (c === '"' || c === "'") {
        var j = i + 1,
          str = '';

        while (j < s.length && s.charAt(j) !== c) {
          if (s.charAt(j) === '\\' && j + 1 < s.length) j++;

          str += s.charAt(j);
          j++;
        }

        if (j >= s.length) fail(tr('A text value is missing its closing quote'), i);

        out.push({ t: 'str', v: str, at: i });
        i = j + 1;
        continue;
      }

      if ((m = /^\d+(\.\d+)?([eE][+-]?\d+)?/.exec(s.slice(i)))) {
        out.push({ t: 'num', v: parseFloat(m[0]), at: i });
        i += m[0].length;
        continue;
      }

      if ((m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i)))) {
        out.push({ t: 'name', v: m[0].toUpperCase(), raw: m[0], at: i });
        i += m[0].length;
        continue;
      }

      if ((m = /^(<=|>=|<>|!=|==|[-+*\/%&=<>(),])/.exec(s.slice(i)))) {
        out.push({ t: 'op', v: m[0], at: i });
        i += m[0].length;
        continue;
      }

      fail(tr('Unexpected character "{c}"', { c: c }), i);
    }

    out.push({ t: 'end', at: s.length });
    return out;
  }

  // Precedence, lowest first: OR, AND, NOT, comparison, &, + -, * / %, unary minus.
  function parse(text) {
    var list = tokens(text),
      pos = 0,
      depth = 0;
    var peek = function () {
      return list[pos];
    };
    var isOp = function (v) {
      return peek().t === 'op' && peek().v === v;
    };
    var isWord = function (v) {
      return peek().t === 'name' && peek().v === v;
    };
    var expect = function (v) {
      if (!isOp(v)) fail(tr('Expected "{v}"', { v: v }), peek().at);

      pos++;
    };
    var deeper = function (fn) {
      if (++depth > LIM.depth) fail(tr('The formula is nested too deeply'), peek().at);

      var r = fn();
      depth--;
      return r;
    };

    function orExpr() {
      var a = andExpr();

      while (isWord('OR')) {
        pos++;
        a = { t: 'bin', op: 'OR', a: a, b: andExpr() };
      }

      return a;
    }
    function andExpr() {
      var a = notExpr();

      while (isWord('AND')) {
        pos++;
        a = { t: 'bin', op: 'AND', a: a, b: notExpr() };
      }

      return a;
    }
    function notExpr() {
      if (isWord('NOT')) {
        pos++;
        return deeper(function () {
          return { t: 'un', op: 'NOT', a: notExpr() };
        });
      }

      return compare();
    }
    function compare() {
      var a = concat();

      while (peek().t === 'op' && /^(=|==|!=|<>|<|>|<=|>=)$/.test(peek().v)) {
        var op = list[pos++].v;
        a = { t: 'bin', op: op === '==' ? '=' : op === '<>' ? '!=' : op, a: a, b: concat() };
      }

      return a;
    }
    function concat() {
      var a = additive();

      while (isOp('&')) {
        pos++;
        a = { t: 'bin', op: '&', a: a, b: additive() };
      }

      return a;
    }
    function additive() {
      var a = term();

      while (isOp('+') || isOp('-')) {
        var op = list[pos++].v;
        a = { t: 'bin', op: op, a: a, b: term() };
      }

      return a;
    }
    function term() {
      var a = unary();

      while (isOp('*') || isOp('/') || isOp('%')) {
        var op = list[pos++].v;
        a = { t: 'bin', op: op, a: a, b: unary() };
      }

      return a;
    }
    function unary() {
      if (isOp('-')) {
        pos++;
        return deeper(function () {
          return { t: 'un', op: '-', a: unary() };
        });
      }

      if (isOp('+')) {
        pos++;
        return unary();
      }

      return primary();
    }
    function primary() {
      var tk = peek();

      if (tk.t === 'num') {
        pos++;
        return { t: 'num', v: tk.v };
      }

      if (tk.t === 'str') {
        pos++;
        return { t: 'str', v: tk.v };
      }

      if (tk.t === 'field') {
        pos++;

        if (!tk.v) fail(tr('A field name is empty'), tk.at);

        return { t: 'field', name: tk.v, at: tk.at };
      }

      if (isOp('(')) {
        pos++;
        var inner = deeper(orExpr);
        expect(')');
        return inner;
      }

      if (tk.t === 'name') {
        pos++;

        if (tk.v === 'TRUE' || tk.v === 'FALSE') return { t: 'bool', v: tk.v === 'TRUE' };

        if (tk.v === 'NULL') return { t: 'null' };

        if (!isOp('('))
          fail(tr('"{name}" is not a function. Put field names in brackets, like [{name}].', { name: tk.raw }), tk.at);

        if (!AGGREGATES[tk.v] && !ROW_FUNCTIONS[tk.v]) fail(tr('Unknown function {name}', { name: tk.raw }), tk.at);

        pos++;
        var args = [];

        if (!isOp(')')) {
          args.push(deeper(orExpr));

          while (isOp(',')) {
            pos++;
            args.push(deeper(orExpr));
          }
        }

        expect(')');
        var span = AGGREGATES[tk.v] ? (tk.v === 'COUNT' ? [0, 1] : [1, 1]) : ROW_FUNCTIONS[tk.v];

        if (args.length < span[0] || (span[1] >= 0 && args.length > span[1]))
          fail(tr('{name} takes a different number of values', { name: tk.v }), tk.at);

        return { t: 'call', name: tk.v, args: args, at: tk.at };
      }

      if (tk.t === 'end') fail(tr('The formula ends too early'), tk.at);

      fail(tr('Unexpected "{v}"', { v: tk.v }), tk.at);
    }

    if (!String(text || '').trim()) fail(tr('The formula is empty'), 0);

    if (String(text).length > LIM.length) fail(tr('The formula is too long'), 0);

    var tree = orExpr();

    if (peek().t !== 'end') fail(tr('Unexpected "{v}"', { v: peek().v }), peek().at);

    return tree;
  }

  // Checks fields and aggregates. resolveField(name) returns a reference or null. Returns { tree, refs, aggregate } or { error }.
  function compile(text, resolveField) {
    try {
      var tree = parse(text),
        refs = [],
        aggregate = false;
      (function walk(n, inAgg) {
        if (n.t === 'field') {
          var ref = resolveField(n.name);

          if (!ref) fail(tr('There is no field [{name}]', { name: n.name }), n.at);

          n.ref = ref;

          if (refs.indexOf(ref) < 0) refs.push(ref);

          n.inAgg = inAgg;
          return;
        }

        if (n.t === 'call' && AGGREGATES[n.name]) {
          if (inAgg) fail(tr('{name} cannot be used inside another SUM, AVG, COUNT, MIN or MAX', { name: n.name }), n.at);

          aggregate = true;
          n.args.forEach(function (x) {
            walk(x, true);
          });
          return;
        }

        if (n.a) walk(n.a, inAgg);

        if (n.b) walk(n.b, inAgg);

        (n.args || []).forEach(function (x) {
          walk(x, inAgg);
        });
      })(tree, false);

      if (aggregate) {
        (function check(n) {
          if (n.t === 'field' && !n.inAgg)
            fail(tr('[{name}] needs SUM, AVG, MIN, MAX or COUNT around it, because the formula adds up rows', { name: n.name }), n.at);

          if (n.t === 'call' && AGGREGATES[n.name]) return;

          if (n.a) check(n.a);

          if (n.b) check(n.b);

          (n.args || []).forEach(check);
        })(tree);
      }

      return { tree: tree, refs: refs, aggregate: aggregate };
    } catch (e) {
      return { error: e.message, at: e.at };
    }
  }

  // ---- values ----
  function isNull(v) {
    return v == null || v === '' || (typeof v === 'number' && !isFinite(v));
  }
  function toNum(v) {
    if (isNull(v)) return null;

    if (typeof v === 'number') return v;

    if (typeof v === 'boolean') return v ? 1 : 0;

    var n = Number(String(v).replace(/,/g, ''));
    return isNaN(n) ? null : n;
  }
  function toText(v) {
    if (v == null) return '';

    if (Array.isArray(v)) return v.join('; ');

    if (typeof v === 'boolean') return v ? 'Yes' : 'No'; // i18n-ignore (stored yes/no values, as table.raw writes them)

    return String(v);
  }
  function truthy(v) {
    if (typeof v === 'boolean') return v;

    if (isNull(v)) return false;

    if (typeof v === 'number') return v !== 0;

    return !/^(no|false|0)$/i.test(String(v));
  }
  function pad(n) {
    return (n < 10 ? '0' : '') + n;
  }
  // A date value as a local Date at midnight, or null.
  function toDate(v) {
    if (isNull(v)) return null;

    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v));

    if (m && String(v).length <= 10) return new Date(+m[1], +m[2] - 1, +m[3]);

    var d = new Date(v);

    if (isNaN(d)) return null;

    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }
  function dateText(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function compareValues(a, b) {
    var x = toNum(a),
      y = toNum(b);

    if (typeof a !== 'string' && typeof b !== 'string' && x != null && y != null) return x < y ? -1 : x > y ? 1 : 0;

    if (x != null && y != null && !isNaN(Number(a)) && !isNaN(Number(b))) return x < y ? -1 : x > y ? 1 : 0;

    var s = toText(a).toLowerCase(),
      t = toText(b).toLowerCase();
    return s < t ? -1 : s > t ? 1 : 0;
  }
  function round(n, d) {
    var p = Math.pow(10, d || 0);
    return Math.round(n * p) / p;
  }

  function aggregateOf(name, values) {
    if (name === 'COUNT') return values.length;

    if (name === 'COUNT_DISTINCT') {
      var seen = {};
      values.forEach(function (v) {
        seen[toText(v)] = 1;
      });
      return Object.keys(seen).length;
    }

    var nums = values.map(toNum).filter(function (n) {
      return n != null;
    });

    if (!nums.length) return name === 'SUM' ? 0 : null;

    if (name === 'SUM')
      return nums.reduce(function (a, b) {
        return a + b;
      }, 0);

    if (name === 'AVG')
      return (
        nums.reduce(function (a, b) {
          return a + b;
        }, 0) / nums.length
      );

    if (name === 'MIN') return Math.min.apply(null, nums);

    if (name === 'MAX') return Math.max.apply(null, nums);

    nums.sort(function (a, b) {
      return a - b;
    });
    var mid = Math.floor(nums.length / 2);
    return nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
  }

  // Evaluates a compiled tree. get(ref) reads a field of the current row; rows (for aggregates) is the group's rows and
  // getIn(row, ref) reads a field of one of them.
  function evaluate(tree, get, rows, getIn) {
    function ev(n) {
      switch (n.t) {
        case 'num':
        case 'str':
        case 'bool':
          return n.v;
        case 'null':
          return null;
        case 'field':
          return get(n.ref);
        case 'un':
          if (n.op === 'NOT') return !truthy(ev(n.a));

          var u = toNum(ev(n.a));
          return u == null ? null : -u;
        case 'bin':
          return binary(n);
        default:
          return call(n);
      }
    }
    function binary(n) {
      if (n.op === 'AND') return truthy(ev(n.a)) && truthy(ev(n.b));

      if (n.op === 'OR') return truthy(ev(n.a)) || truthy(ev(n.b));

      var a = ev(n.a),
        b = ev(n.b);

      if (n.op === '&') return toText(a) + toText(b);

      if (n.op === '=' || n.op === '!=') {
        var same = isNull(a) || isNull(b) ? isNull(a) && isNull(b) : compareValues(a, b) === 0;
        return n.op === '=' ? same : !same;
      }

      if (n.op === '<' || n.op === '>' || n.op === '<=' || n.op === '>=') {
        if (isNull(a) || isNull(b)) return false;

        var c = compareValues(a, b);
        return n.op === '<' ? c < 0 : n.op === '>' ? c > 0 : n.op === '<=' ? c <= 0 : c >= 0;
      }

      var x = toNum(a),
        y = toNum(b);

      if (x == null || y == null) return null;

      switch (n.op) {
        case '+':
          return x + y;
        case '-':
          return x - y;
        case '*':
          return x * y;
        case '/':
          return y === 0 ? null : x / y;
        default:
          return y === 0 ? null : x % y;
      }
    }
    function call(n) {
      var A = n.args,
        name = n.name,
        v,
        d;

      if (AGGREGATES[name]) {
        if (!rows) return null;

        var vals = [];
        rows.forEach(function (r) {
          if (!A.length) {
            vals.push(1);
            return;
          }

          var x = evaluate(
            A[0],
            function (ref) {
              return getIn(r, ref);
            },
            null,
            null
          );

          if (Array.isArray(x))
            x.forEach(function (y) {
              vals.push(y);
            });
          else if (!isNull(x)) vals.push(x);
        });
        return aggregateOf(name, vals);
      }

      switch (name) {
        case 'IF':
          return truthy(ev(A[0])) ? ev(A[1]) : ev(A[2]);
        case 'IFS':
          for (var i = 0; i + 1 < A.length; i += 2) if (truthy(ev(A[i]))) return ev(A[i + 1]);

          return A.length % 2 ? ev(A[A.length - 1]) : null;
        case 'IFNULL':
          v = ev(A[0]);
          return isNull(v) ? ev(A[1]) : v;
        case 'COALESCE':
          for (var k = 0; k < A.length; k++) {
            v = ev(A[k]);

            if (!isNull(v)) return v;
          }

          return null;
        case 'ISNULL':
          return isNull(ev(A[0]));
        case 'ROUND':
          v = toNum(ev(A[0]));
          return v == null ? null : round(v, A[1] ? toNum(ev(A[1])) || 0 : 0);
        case 'ABS':
        case 'FLOOR':
        case 'CEIL':
        case 'SQRT':
          v = toNum(ev(A[0]));

          if (v == null) return null;

          if (name === 'SQRT') return v < 0 ? null : Math.sqrt(v);

          return name === 'ABS' ? Math.abs(v) : name === 'FLOOR' ? Math.floor(v) : Math.ceil(v);
        case 'POWER':
          v = toNum(ev(A[0]));
          d = toNum(ev(A[1]));
          return v == null || d == null ? null : Math.pow(v, d);
        case 'LEAST':
        case 'GREATEST': {
          var nums = A.map(function (x) {
            return toNum(ev(x));
          }).filter(function (x) {
            return x != null;
          });

          if (!nums.length) return null;

          return name === 'LEAST' ? Math.min.apply(null, nums) : Math.max.apply(null, nums);
        }
        case 'CONCAT':
          return A.map(function (x) {
            return toText(ev(x));
          }).join('');
        case 'UPPER':
          return toText(ev(A[0])).toUpperCase();
        case 'LOWER':
          return toText(ev(A[0])).toLowerCase();
        case 'TRIM':
          return toText(ev(A[0])).trim();
        case 'LEN':
          return toText(ev(A[0])).length;
        case 'LEFT':
          return toText(ev(A[0])).slice(0, Math.max(0, toNum(ev(A[1])) || 0));
        case 'RIGHT': {
          var s = toText(ev(A[0])),
            count = Math.max(0, toNum(ev(A[1])) || 0);
          return count ? s.slice(-count) : '';
        }
        case 'CONTAINS':
          return toText(ev(A[0])).toLowerCase().indexOf(toText(ev(A[1])).toLowerCase()) >= 0;
        case 'NUMBER':
          return toNum(ev(A[0]));
        case 'TEXT':
          return toText(ev(A[0]));
        case 'YEAR':
        case 'MONTH':
        case 'DAY':
        case 'WEEKDAY':
          d = toDate(ev(A[0]));

          if (!d) return null;

          return name === 'YEAR'
            ? d.getFullYear()
            : name === 'MONTH'
              ? d.getMonth() + 1
              : name === 'DAY'
                ? d.getDate()
                : ((d.getDay() + 6) % 7) + 1;
        case 'DATEDIFF': {
          var e = toDate(ev(A[0])),
            st = toDate(ev(A[1]));
          return e && st ? Math.round((e - st) / 86400000) : null;
        }
        case 'DATEADD':
          d = toDate(ev(A[0]));
          v = toNum(ev(A[1]));

          if (!d || v == null) return null;

          d.setDate(d.getDate() + Math.round(v));
          return dateText(d);
        default:
          return dateText(new Date());
      }
    }
    var out = ev(tree);
    return typeof out === 'number' && !isFinite(out) ? null : out;
  }

  // What kind of values a formula gives, from a sample of them: number, yesno, date or text.
  function kindOf(values) {
    var seen = values.filter(function (v) {
      return !isNull(v);
    });

    if (!seen.length) return 'number';

    if (
      seen.every(function (v) {
        return typeof v === 'number';
      })
    )
      return 'number';

    if (
      seen.every(function (v) {
        return typeof v === 'boolean';
      })
    )
      return 'yesno';

    if (
      seen.every(function (v) {
        return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
      })
    )
      return 'date';

    return 'text';
  }

  return {
    LIM: LIM,
    HELP: HELP,
    AGGREGATES: AGGREGATES,
    parse: parse,
    compile: compile,
    evaluate: evaluate,
    kindOf: kindOf,
    toText: toText
  };
});
