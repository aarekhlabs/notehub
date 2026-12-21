// Lists and folders as a tree with shortcuts. Pure functions over plain arrays, shared by the main process, the browser preview and tests.
// nodes: [{ id, kind: 'list' | 'folder', name, notes, favorite, tags }]
// edges: [{ id, parent_id (null = top level), child_id, alias: 0 | 1 }]
// Every node has exactly one real parent edge. Shortcut edges (alias 1) point to lists only and never form a loop.
(function (g, f) {
  var m = f();

  if (typeof module === 'object' && module.exports) module.exports = m;
  else {
    g.NH = g.NH || {};
    g.NH.tree = m;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  function push(map, k, v) {
    var a = map.get(k);

    if (!a) {
      a = [];
      map.set(k, a);
    }

    a.push(v);
  }
  function lc(s) {
    return String(s).trim().toLowerCase();
  }
  function key(p) {
    return p == null ? 'root' : p;
  }

  function index(nodes, edges) {
    var byId = new Map(),
      kids = new Map(),
      parents = new Map();
    nodes.forEach(function (n) {
      byId.set(n.id, n);
    });
    edges.forEach(function (e) {
      push(kids, key(e.parent_id), e);
      push(parents, e.child_id, e);
    });
    return { byId: byId, kids: kids, parents: parents };
  }
  function childEdges(ix, p) {
    return ix.kids.get(key(p)) || [];
  }
  // Favorites first, then name.
  function sortEdges(ix, edges) {
    return edges.slice().sort(function (a, b) {
      var x = ix.byId.get(a.child_id),
        y = ix.byId.get(b.child_id);
      return (y.favorite ? 1 : 0) - (x.favorite ? 1 : 0) || lc(x.name).localeCompare(lc(y.name));
    });
  }
  function realParent(ix, id) {
    var e = (ix.parents.get(id) || []).filter(function (x) {
      return !x.alias;
    })[0];
    return e ? e.parent_id : null;
  }
  function pathNames(ix, id) {
    var out = [],
      seen = {};

    while (id != null && !seen[id] && ix.byId.has(id)) {
      seen[id] = 1;
      out.unshift(ix.byId.get(id).name);
      id = realParent(ix, id);
    }

    return out;
  }
  // Everything reachable from a node by following containment and shortcuts.
  function reachable(ix, start) {
    var seen = new Set(),
      q = [start];

    while (q.length) {
      var c = q.shift();
      childEdges(ix, c).forEach(function (e) {
        if (!seen.has(e.child_id)) {
          seen.add(e.child_id);
          q.push(e.child_id);
        }
      });
    }

    return seen;
  }
  // The node and everything it really contains (shortcuts are not followed).
  function realSubtree(ix, id) {
    var out = [id],
      seen = {},
      q = [id];
    seen[id] = 1;

    while (q.length) {
      var c = q.shift();
      childEdges(ix, c).forEach(function (e) {
        if (!e.alias && !seen[e.child_id]) {
          seen[e.child_id] = 1;
          out.push(e.child_id);
          q.push(e.child_id);
        }
      });
    }

    return out;
  }
  function nameClash(ix, parentId, nm, exceptId) {
    return childEdges(ix, parentId).some(function (e) {
      return e.child_id !== exceptId && lc(ix.byId.get(e.child_id).name) === lc(nm);
    });
  }

  // Why a node cannot be put (or moved) under a parent, or null if it can.
  function placeError(ix, o) {
    var child = ix.byId.get(o.childId);

    if (!child) return 'Not found';

    if (o.parentId == null) {
      if (o.alias) return 'A shortcut must be placed inside a folder or list';
    } else {
      var p = ix.byId.get(o.parentId);

      if (!p) return 'Destination not found';

      if (p.id === child.id) return 'A list or folder cannot contain itself';

      if (reachable(ix, child.id).has(p.id)) return 'That would create a loop';
    }

    if (o.alias && child.kind !== 'list') return 'Only lists can have shortcuts';

    var dup = childEdges(ix, o.parentId).filter(function (e) {
      return e.child_id === child.id;
    })[0];

    if (dup && (o.alias || dup.alias)) return 'It is already there';

    if (nameClash(ix, o.parentId, child.name, child.id))
      return 'A list or folder named "' + child.name + '" already exists there';

    return null;
  }
  // A rename must stay unique in every place the node appears (its parent and any shortcut parents).
  function renameError(ix, id, nm) {
    if (!String(nm).trim()) return 'Name is required';

    var bad = (ix.parents.get(id) || []).some(function (e) {
      return nameClash(ix, e.parent_id, nm, id);
    });
    return bad
      ? 'A list or folder named "' + String(nm).trim() + '" already exists in a place where this is used'
      : null;
  }

  // Distinct open items under each node: its own, everything it really contains, and the contents of lists it holds shortcuts to.
  function counts(ix, nodes, byList) {
    var out = new Map();
    nodes.forEach(function (n) {
      var set = new Set();
      function add(arr) {
        (arr || []).forEach(function (i) {
          set.add(i);
        });
      }
      realSubtree(ix, n.id).forEach(function (nid) {
        add(byList.get(nid));
        childEdges(ix, nid).forEach(function (e) {
          if (e.alias)
            realSubtree(ix, e.child_id).forEach(function (t) {
              add(byList.get(t));
            });
        });
      });
      out.set(n.id, set.size);
    });
    return out;
  }

  // The tree under a node. A shortcut shows the original's real contents only, not the shortcuts inside it.
  function treeFor(ix, rootId, ctx) {
    function build(id, edge, realOnly, depth, pk) {
      var n = ix.byId.get(id),
        isAlias = !!(edge && edge.alias),
        seg = isAlias ? 'a' + edge.id : 'n' + id,
        k = pk ? pk + '/' + seg : seg,
        view = realOnly || isAlias;
      var out = {
        key: k,
        id: id,
        kind: n.kind,
        name: n.name,
        favorite: !!n.favorite,
        alias: isAlias,
        edgeId: edge ? edge.id : null,
        own: ctx.own.get(id) || 0,
        count: ctx.count.get(id) || 0,
        children: []
      };

      if (depth < 40)
        sortEdges(ix, childEdges(ix, id)).forEach(function (e) {
          if (view && e.alias) return;

          out.children.push(build(e.child_id, e, view, depth + 1, k));
        });

      return out;
    }
    return build(rootId, null, false, 0, '');
  }

  function describe(ix, n, ctx) {
    var names = pathNames(ix, n.id);
    return {
      id: n.id,
      kind: n.kind,
      name: n.name,
      color: n.color || null,
      favorite: !!n.favorite,
      tags: n.tags || [],
      parent_id: realParent(ix, n.id),
      path: names.join(' / '),
      depth: names.length - 1,
      count: ctx.count.get(n.id) || 0,
      own: ctx.own.get(n.id) || 0
    };
  }
  function listing(ix, nodes, ctx) {
    return nodes
      .map(function (n) {
        return describe(ix, n, ctx);
      })
      .sort(function (a, b) {
        return (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) || lc(a.path).localeCompare(lc(b.path));
      });
  }
  function detail(ix, n, ctx) {
    var d = describe(ix, n, ctx);
    d.notes = n.notes || '';
    d.referencedIn = (ix.parents.get(n.id) || [])
      .filter(function (e) {
        return e.alias;
      })
      .map(function (e) {
        return { edgeId: e.id, parent_id: e.parent_id, path: pathNames(ix, e.parent_id).join(' / ') };
      });
    d.children = sortEdges(ix, childEdges(ix, n.id)).map(function (e) {
      var c = ix.byId.get(e.child_id);
      return { id: c.id, kind: c.kind, name: c.name, alias: !!e.alias, edgeId: e.id, count: ctx.count.get(c.id) || 0 };
    });
    return d;
  }

  // What deleting a node removes, for the warning.
  function deleteInfo(ix, id, ownByList) {
    var ids = realSubtree(ix, id),
      set = new Set(ids),
      lists = 0,
      folders = 0,
      items = 0,
      refs = [],
      inner = 0;
    ids.forEach(function (i) {
      var n = ix.byId.get(i);

      if (n.kind === 'folder') folders++;
      else lists++;

      items += ownByList.get(i) || 0;
      (ix.parents.get(i) || []).forEach(function (e) {
        if (e.alias && !set.has(e.parent_id)) refs.push(pathNames(ix, e.parent_id).join(' / '));
      });
      childEdges(ix, i).forEach(function (e) {
        if (e.alias) inner++;
      });
    });
    return {
      id: id,
      name: ix.byId.get(id).name,
      kind: ix.byId.get(id).kind,
      lists: lists,
      folders: folders,
      items: items,
      shortcuts: refs,
      innerShortcuts: inner,
      ids: ids
    };
  }

  function graph(ix, id) {
    var n = ix.byId.get(id);

    if (!n) return { center: null, nodes: [], edges: [] };

    var nodes = new Map(),
      edges = [];
    function add(x) {
      nodes.set('l' + x.id, { id: 'l' + x.id, kind: x.kind, listId: x.id, label: x.name });
    }
    add(n);
    var rp = realParent(ix, id);

    if (rp != null) {
      add(ix.byId.get(rp));
      edges.push({ from: 'l' + rp, to: 'l' + id });
    }

    childEdges(ix, id).forEach(function (e) {
      var c = ix.byId.get(e.child_id);
      add(c);
      edges.push({ from: 'l' + id, to: 'l' + c.id });
    });
    (ix.parents.get(id) || []).forEach(function (e) {
      if (e.alias) {
        var p = ix.byId.get(e.parent_id);
        add(p);
        edges.push({ from: 'l' + p.id, to: 'l' + id });
      }
    });
    return { center: 'l' + id, nodes: Array.from(nodes.values()), edges: edges };
  }

  // Depth-first list of a node and what it really contains, for export.
  function flatten(ix, id) {
    var out = [];
    (function walk(i, d) {
      var n = ix.byId.get(i),
        sorted = sortEdges(ix, childEdges(ix, i)),
        al = [];
      sorted.forEach(function (e) {
        if (e.alias) al.push(ix.byId.get(e.child_id).name);
      });
      out.push({ id: i, kind: n.kind, name: n.name, notes: n.notes || '', depth: d, aliases: al });
      sorted.forEach(function (e) {
        if (!e.alias && d < 40) walk(e.child_id, d + 1);
      });
    })(id, 0);
    return out;
  }

  function searchNodes(ix, nodes, q) {
    var toks =
      String(q || '')
        .toLowerCase()
        .match(/[\p{L}\p{N}_]+/gu) || [];

    if (!toks.length) return [];

    return nodes
      .filter(function (n) {
        var hay = (n.name + ' ' + (n.notes || '') + ' ' + (n.tags || []).join(' ')).toLowerCase();
        return toks.every(function (t) {
          return hay.indexOf(t) >= 0;
        });
      })
      .slice(0, 30)
      .map(function (n) {
        return {
          id: n.id,
          type: n.kind,
          title: n.name,
          node: true,
          list_id: null,
          done: false,
          updated_at: '',
          snippet: pathNames(ix, n.id).slice(0, -1).join(' / ') || String(n.notes || '').slice(0, 100)
        };
      });
  }

  return {
    index: index,
    childEdges: childEdges,
    sortEdges: sortEdges,
    realParent: realParent,
    pathNames: pathNames,
    reachable: reachable,
    realSubtree: realSubtree,
    nameClash: nameClash,
    placeError: placeError,
    renameError: renameError,
    counts: counts,
    treeFor: treeFor,
    describe: describe,
    listing: listing,
    detail: detail,
    deleteInfo: deleteInfo,
    graph: graph,
    flatten: flatten,
    searchNodes: searchNodes
  };
});
