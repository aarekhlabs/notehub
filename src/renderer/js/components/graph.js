// Local graph: an item and its neighbours. Click a node to open it.
(function () {
  const NH = window.NH,
    svg = (t, a) => {
      const e = document.createElementNS('http://www.w3.org/2000/svg', t);
      Object.entries(a || {}).forEach(([k, v]) => e.setAttribute(k, v));
      return e;
    };

  NH.Graph = function (data, { onOpen }) {
    const W = 680,
      H = 420,
      cx = W / 2,
      cy = H / 2;
    const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'graph' });

    if (!data.nodes.length) return root;

    // BFS distance from the centre decides the ring.
    const dist = { [data.center]: 0 },
      q = [data.center];

    while (q.length) {
      const c = q.shift();
      data.edges.forEach((e) => {
        const o = e.from === c ? e.to : e.to === c ? e.from : null;

        if (o && dist[o] === undefined) {
          dist[o] = dist[c] + 1;
          q.push(o);
        }
      });
    }

    const rings = {};
    data.nodes.forEach((n) => {
      const d = dist[n.id] || 0;
      (rings[d] = rings[d] || []).push(n);
    });
    const pos = {};
    Object.entries(rings).forEach(([d, ns]) => {
      if (+d === 0) {
        pos[ns[0].id] = [cx, cy];
        return;
      }

      const r = d === '1' ? 140 : 215;
      ns.forEach((n, i) => {
        const a = (i / ns.length) * Math.PI * 2 - Math.PI / 2 + (d === '2' ? 0.3 : 0);
        pos[n.id] = [cx + Math.cos(a) * r * 1.35, cy + Math.sin(a) * r * 0.8];
      });
    });
    data.edges.forEach((e) => {
      if (pos[e.from] && pos[e.to])
        root.append(svg('line', { x1: pos[e.from][0], y1: pos[e.from][1], x2: pos[e.to][0], y2: pos[e.to][1] }));
    });
    data.nodes.forEach((n) => {
      const [x, y] = pos[n.id] || [cx, cy],
        label = n.label.length > 22 ? n.label.slice(0, 21) + '…' : n.label,
        w = Math.max(70, label.length * 7 + 20);
      const g = svg('g', {
        class: 'node ' + n.kind + (n.id === data.center ? ' center' : ''),
        transform: `translate(${x},${y})`
      });
      g.append(svg('rect', { x: -w / 2, y: -14, width: w, height: 28, rx: 14 }));
      const t = svg('text', { y: 4 });
      t.textContent = label;
      g.append(t);
      g.addEventListener('click', () => onOpen(n));
      root.append(g);
    });
    return root;
  };
})();
