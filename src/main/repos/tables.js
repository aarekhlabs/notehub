const { tr } = require('../../shared/i18n');
const fs = require('fs');
const path = require('path');
const T = require('../../shared/table');

// A table is a folder: <base>/tables/<name>/ with <name>.json (names the files), <name>-def.json, <name>-data.json,
// an optional <name>-form.json and charts/<chart>-chart.json. The database only holds the item (title, list, tags...).
module.exports = function createTables({ config }) {
  const root = () => config.dir('tables');
  const read = (f, fallback) => {
    try {
      return JSON.parse(fs.readFileSync(f, 'utf8'));
    } catch (e) {
      return fallback;
    }
  };
  const write = (f, obj) => {
    const text = JSON.stringify(obj, null, 2);

    if (Buffer.byteLength(text) > T.LIM.bytes) throw new Error(tr('This table is larger than 100 MB.'));

    fs.mkdirSync(path.dirname(f), { recursive: true });
    const tmp = f + '.tmp';
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, f);
  };
  const dirs = () => {
    try {
      return fs
        .readdirSync(root(), { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name);
    } catch (e) {
      return [];
    }
  };
  const manFile = (d) => path.join(root(), d, d + '.json');
  const manifest = (d) => read(manFile(d), null);
  const cache = new Map();
  function find(item) {
    item = Number(item);
    const hit = cache.get(item);

    if (hit && fs.existsSync(manFile(hit))) {
      const m = manifest(hit);

      if (m && m.item === item) return hit;
    }

    cache.clear();

    for (const d of dirs()) {
      const m = manifest(d);

      if (m && m.item) cache.set(m.item, d);
    }

    return cache.get(item) || null;
  }
  const uniqueDir = (name, except) => {
    const base = T.slug(name);
    let d = base,
      i = 2;

    while (dirs().includes(d) && d !== except) d = base + '-' + i++;

    return d;
  };

  function create(item, title) {
    const bad = T.badName(title);

    if (bad) throw new Error(bad);

    const d = uniqueDir(title),
      man = Object.assign(T.newManifest(title), { item: Number(item) });
    man.definition = d + '-def.json';
    man.data = d + '-data.json';
    const dir = path.join(root(), d);
    write(path.join(dir, man.definition), T.newDef(title));
    write(path.join(dir, man.data), T.emptyData());
    write(path.join(dir, d + '.json'), man);
    cache.set(Number(item), d);
    return d;
  }
  // Keeps the folder and file names in step with the item's title.
  function rename(d, title) {
    const man = manifest(d);

    if (!man) return d;

    const nd = T.slug(title) === T.slug(man.name) && d === T.slug(title) ? d : uniqueDir(title, d);

    if (nd !== d) {
      const from = path.join(root(), d),
        to = path.join(root(), nd);
      fs.renameSync(from, to);
      const mv = (n) => {
        if (!n) return n;

        const x = n.replace(d, nd);

        if (x !== n && fs.existsSync(path.join(to, n))) fs.renameSync(path.join(to, n), path.join(to, x));

        return x;
      };
      man.definition = mv(man.definition);
      man.data = mv(man.data);
      man.form = mv(man.form);

      try {
        fs.renameSync(path.join(to, d + '.json'), path.join(to, nd + '.json'));
      } catch (e) {
        /* rebuilt below */
      }

      cache.set(man.item, nd);
    }

    man.name = title;
    const def = read(path.join(root(), nd, man.definition), null);

    if (def) {
      def.name = title;
      write(path.join(root(), nd, man.definition), def);
    }

    write(path.join(root(), nd, nd + '.json'), man);
    return nd;
  }
  function ensure(item, title) {
    let d = find(item);

    if (!d) return create(item, title);

    const man = manifest(d);

    if (man && title && man.name !== title && !T.badName(title)) d = rename(d, title);

    return d;
  }
  const dirOf = (item) => {
    const d = find(item);

    if (!d) throw new Error(tr('This table has no folder yet. Open it first.'));

    return d;
  };

  function open(item, title) {
    const d = ensure(item, title),
      dir = path.join(root(), d);
    let man = manifest(d);
    const files = fs.readdirSync(dir);
    const def = read(path.join(dir, man.definition), null) || T.newDef(man.name);
    const data = read(path.join(dir, man.data), null) || T.emptyData();
    const form = man.form ? read(path.join(dir, man.form), null) : null;
    let charts = [];

    try {
      charts = fs
        .readdirSync(path.join(dir, 'charts'))
        .filter((n) => /-chart\.json$/.test(n))
        .sort()
        .map((n) => ({ file: n, chart: read(path.join(dir, 'charts', n), null) }));
    } catch (e) {
      /* none */
    }

    const listed = new Set((man.charts || []).map((c) => path.basename(c)));
    const problems = T.checkManifest(man, def, form, charts, files.concat(['charts/']));
    charts.forEach((c) => {
      if (!listed.has(c.file)) problems.push('Chart file ' + c.file + ' is not listed in the table file');
    });
    return { name: man.name, def, data, form, charts, problems };
  }
  const withMan = (item, fn) => {
    const d = dirOf(item),
      man = manifest(d);
    fn(man, path.join(root(), d), d);
    write(manFile(d), man);
  };

  // Searchable text of a table: column labels and cell values (nested tables included), never creating a folder.
  function text(item, max = 200000) {
    const d = find(item),
      man = d && manifest(d);

    if (!man) return '';

    const def = read(path.join(root(), d, man.definition), null) || {},
      data = read(path.join(root(), d, man.data), null) || {},
      out = [];
    let size = 0;
    const add = (v) => {
      if (size > max || v == null || typeof v === 'boolean') return;

      if (Array.isArray(v)) v.forEach(add);
      else if (typeof v === 'object') Object.keys(v).forEach((k) => k !== 'id' && k !== '_id' && add(v[k]));
      else {
        const s = String(v);
        size += s.length + 1;
        out.push(s);
      }
    };
    (def.fields || []).forEach((f) => add(f.label || f.key));
    add(data.rows || []);
    return out.join(' ').slice(0, max);
  }

  return {
    ensure,
    open,
    text,
    saveDef(item, def) {
      const errs = T.validateDef(def);

      if (errs.length) throw new Error(errs[0]);

      const d = dirOf(item),
        man = manifest(d);
      def.name = man.name;
      write(path.join(root(), d, man.definition), def);
    },
    saveData(item, data) {
      if (!data || !Array.isArray(data.rows)) throw new Error(tr('Not a table data file'));

      if (data.rows.length > T.LIM.rows) throw new Error(tr('A table can hold up to {rows} rows.', { rows: T.LIM.rows }));

      const d = dirOf(item),
        man = manifest(d);
      write(path.join(root(), d, man.data), data);
    },
    saveForm(item, form) {
      withMan(item, (man, dir, d) => {
        man.form = d + '-form.json';
        write(path.join(dir, man.form), form);
      });
    },
    deleteForm(item) {
      withMan(item, (man, dir) => {
        if (man.form) {
          try {
            fs.unlinkSync(path.join(dir, man.form));
          } catch (e) {
            /* gone */
          }
        }

        man.form = null;
      });
    },
    saveChart(item, chart, oldFile) {
      withMan(item, (man, dir) => {
        if (!chart || !String(chart.name || '').trim()) throw new Error(tr('A chart needs a name'));

        const file = T.slug(chart.name) + '-chart.json',
          rel = 'charts/' + file;
        const list = man.charts || [];

        if (list.length >= T.LIM.charts && !list.includes(rel) && !(oldFile && list.includes('charts/' + oldFile)))
          throw new Error(tr('A table can have up to {charts} charts.', { charts: T.LIM.charts }));

        if (fs.existsSync(path.join(dir, rel)) && file !== oldFile)
          throw new Error(tr('This table already has a chart with that name.'));

        write(path.join(dir, rel), chart);

        if (oldFile && oldFile !== file) {
          try {
            fs.unlinkSync(path.join(dir, 'charts', oldFile));
          } catch (e) {
            /* gone */
          }
        }

        man.charts = list.filter((c) => path.basename(c) !== oldFile && c !== rel).concat(rel);
        chart.__file = file;
      });
      return T.slug(chart.name) + '-chart.json';
    },
    deleteChart(item, file) {
      withMan(item, (man, dir) => {
        try {
          fs.unlinkSync(path.join(dir, 'charts', path.basename(file)));
        } catch (e) {
          /* gone */
        }

        man.charts = (man.charts || []).filter((c) => path.basename(c) !== path.basename(file));
      });
    },
    // Every table, for pickers (add fields from another table, embedding).
    list() {
      return dirs()
        .map((d) => {
          const m = manifest(d);

          if (!m || !m.item) return null;

          let charts = [];

          try {
            charts = fs
              .readdirSync(path.join(root(), d, 'charts'))
              .filter((n) => /-chart\.json$/.test(n))
              .map((n) => ({ file: n, name: (read(path.join(root(), d, 'charts', n), {}) || {}).name || n }));
          } catch (e) {
            /* none */
          }

          return { item: m.item, name: m.name, form: !!m.form, charts };
        })
        .filter(Boolean);
    },
    remove(item) {
      const d = find(item);

      if (d) {
        fs.rmSync(path.join(root(), d), { recursive: true, force: true });
        cache.delete(Number(item));
      }
    }
  };
};
