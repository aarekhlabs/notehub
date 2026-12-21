// Task dependencies. A task depends on a target (another task): { task_id, target_id }.
// One edge is stored; the other task sees the inverse (Blocks / Awaited by). Loops are refused.
(function (g, f) {
  var m = f();

  if (typeof module === 'object' && module.exports) module.exports = m;
  else {
    g.NH = g.NH || {};
    g.NH.deps = m;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // Would adding "taskId depends on targetId" create a loop? True if they are the same, or targetId already depends on taskId.
  function wouldLoop(edges, taskId, targetId) {
    if (taskId === targetId) return true;

    var out = {};
    edges.forEach(function (e) {
      (out[e.task_id] = out[e.task_id] || []).push(e.target_id);
    });
    var seen = {},
      q = [targetId];

    while (q.length) {
      var c = q.shift();

      if (c === taskId) return true;

      if (seen[c]) continue;

      seen[c] = 1;
      (out[c] || []).forEach(function (x) {
        q.push(x);
      });
    }

    return false;
  }
  // Column for each node in the dependency graph: what must happen first sits to the left. edges: { from, to } (from before to).
  function levels(ids, edges) {
    var incoming = {},
      memo = {},
      busy = {},
      out = {};
    ids.forEach(function (i) {
      incoming[i] = [];
    });
    edges.forEach(function (e) {
      if (incoming[e.to]) incoming[e.to].push(e.from);
    });
    function lv(i) {
      if (memo[i] != null) return memo[i];

      if (busy[i]) return 0;

      busy[i] = 1;
      var m = 0;
      (incoming[i] || []).forEach(function (p) {
        if (incoming[p]) m = Math.max(m, lv(p) + 1);
      });
      busy[i] = 0;
      memo[i] = m;
      return m;
    }
    ids.forEach(function (i) {
      out[i] = lv(i);
    });
    return out;
  }
  return { wouldLoop: wouldLoop, levels: levels };
});
