// Dependency graph: left to right. What must happen first is on the left, arrows point to what depends on it.
(function (root, factory) {
  const dagre = typeof module === 'object' && module.exports ? require('@dagrejs/dagre') : root.NHDagre;
  const api = factory(dagre);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.NH = root.NH || {};
    root.NH.DepGraph = api;
  }
})(typeof self !== 'undefined' ? self : this, function (dagre) {
  var tr = typeof module === 'object' && module.exports ? require('../../../shared/i18n').tr : function (t, v) { return self.NH.i18nCore.tr(t, v); };
  const NODE_WIDTH = 168,
    NODE_HEIGHT = 34,
    RANK_SEPARATION = 64,
    NODE_SEPARATION = 16,
    PADDING = 12;
  let graphSequence = 0;

  function layout(data) {
    const graph = new dagre.graphlib.Graph({ multigraph: true }),
      nodes = Array.isArray(data.nodes) ? data.nodes : [],
      edges = Array.isArray(data.edges) ? data.edges : [],
      nodeKeys = new Map(),
      edgeKeys = [];
    graph.setGraph({
      rankdir: 'LR',
      ranker: 'network-simplex',
      nodesep: NODE_SEPARATION,
      ranksep: RANK_SEPARATION,
      marginx: PADDING,
      marginy: PADDING
    });
    graph.setDefaultEdgeLabel(() => ({}));

    nodes
      .map((node, index) => ({ node, index }))
      .sort((a, b) => String(a.node.title || '').localeCompare(String(b.node.title || '')) || a.index - b.index)
      .forEach(({ node, index }) => {
        const key = 'node-' + index;
        graph.setNode(key, { width: NODE_WIDTH, height: NODE_HEIGHT });
        nodeKeys.set(String(node.id), key);
      });

    edges.forEach((edge, index) => {
      const from = nodeKeys.get(String(edge.from)),
        to = nodeKeys.get(String(edge.to));
      if (!from || !to) return;
      const key = 'edge-' + index;
      const graphEdge = { v: from, w: to, name: key };
      graph.setEdge(graphEdge, { kind: edge.kind });
      edgeKeys.push({ graphEdge, from: edge.from, to: edge.to });
    });

    dagre.layout(graph);

    const positions = new Map();
    nodes.forEach((node, index) => {
      const position = graph.node('node-' + index);
      if (position)
        positions.set(String(node.id), {
          x: position.x - NODE_WIDTH / 2,
          y: position.y - NODE_HEIGHT / 2,
          width: NODE_WIDTH,
          height: NODE_HEIGHT
        });
    });

    const routes = edgeKeys.map(({ graphEdge, from, to }) => {
      const edge = graph.edge(graphEdge);
      return { from, to, kind: edge.kind, points: edge.points || [] };
    });
    const bounds = graph.graph(),
      graphId = 'depgraph-' + ++graphSequence;

    return {
      graphId,
      markerId: graphId + '-arrow',
      positions,
      edges: routes,
      width: Math.max(PADDING * 2, bounds.width || 0),
      height: Math.max(PADDING * 2, bounds.height || 0)
    };
  }

  function svg(tag, attributes) {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.entries(attributes || {}).forEach(([key, value]) => element.setAttribute(key, value));
    return element;
  }

  function pathFor(points) {
    if (!points.length) return '';
    const first = points[0],
      last = points[points.length - 1];
    if (points.length === 3) {
      const control = points[1];
      return `M${first.x} ${first.y} C${control.x} ${control.y} ${control.x} ${control.y} ${last.x} ${last.y}`;
    }
    return points.map((point, index) => (index ? 'L' : 'M') + point.x + ' ' + point.y).join(' ');
  }

  function DepGraph(data, { onOpen }) {
    const positioned = layout(data),
      root = svg('svg', {
        id: positioned.graphId,
        viewBox: `0 0 ${positioned.width} ${positioned.height}`,
        class: 'graph depgraph',
        role: 'img',
        'aria-label': tr('Dependency graph')
      }),
      defs = svg('defs'),
      marker = svg('marker', {
        id: positioned.markerId,
        viewBox: '0 0 10 10',
        refX: '9',
        refY: '5',
        markerWidth: '7',
        markerHeight: '7',
        orient: 'auto-start-reverse'
      });
    marker.append(svg('path', { d: 'M0 0L10 5L0 10z', fill: 'currentColor' }));
    defs.append(marker);
    root.append(defs);

    positioned.edges.forEach((edge) => {
      const points = edge.points;
      if (!points.length) return;
      root.append(
        svg('path', {
          d: pathFor(points),
          class: 'dedge' + (edge.kind === 'waiting_for' ? ' soft' : ''),
          'marker-end': 'url(#' + positioned.markerId + ')'
        })
      );
    });

    data.nodes.forEach((node) => {
      const position = positioned.positions.get(String(node.id));
      if (!position) return;
      const label = node.title.length > 24 ? node.title.slice(0, 23) + '\u2026' : node.title,
        group = svg('g', {
          class:
            'dnode' +
            (node.done ? ' done' : '') +
            (node.blocked ? ' blocked' : '') +
            (node.overdue ? ' overdue' : '') +
            (node.center ? ' center' : ''),
          transform: `translate(${position.x},${position.y})`,
          tabindex: '0',
          role: 'button'
        });
      group.append(svg('title'));
      group.firstChild.textContent =
        node.title +
        (node.done
          ? ' (done)'
          : node.blocked
            ? ' (blocked)'
            : node.overdue
              ? ' (overdue)'
              : '');
      group.append(svg('rect', { width: NODE_WIDTH, height: NODE_HEIGHT, rx: 8 }));
      const text = svg('text', { x: NODE_WIDTH / 2, y: NODE_HEIGHT / 2 + 4 });
      text.textContent = label;
      group.append(text);
      group.addEventListener('click', () => onOpen(node));
      group.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') onOpen(node);
      });
      root.append(group);
    });
    return root;
  }

  DepGraph.layout = layout;
  return DepGraph;
});
