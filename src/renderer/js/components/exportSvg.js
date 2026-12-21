// Right-click on a graph: save it as an image (PNG) or a vector file (SVG), or copy it.
(function () {
  const NH = window.NH,
    ui = NH.ui;
  const PROPS = [
    'fill',
    'stroke',
    'stroke-width',
    'stroke-dasharray',
    'opacity',
    'fill-opacity',
    'stroke-opacity',
    'font-family',
    'font-size',
    'font-weight',
    'font-style',
    'text-anchor',
    'dominant-baseline',
    'color'
  ];
  function standalone(svg) {
    const r = svg.getBoundingClientRect(),
      vb = (svg.getAttribute('viewBox') || '').split(/\s+/).map(Number),
      clone = svg.cloneNode(true);
    const w = vb.length === 4 && vb[2] > 0 ? vb[2] : Math.ceil(r.width),
      hgt = vb.length === 4 && vb[3] > 0 ? vb[3] : Math.ceil(r.height);
    const src = [svg, ...svg.querySelectorAll('*')],
      dst = [clone, ...clone.querySelectorAll('*')];
    src.forEach((s, i) => {
      const cs = getComputedStyle(s);
      PROPS.forEach((p) => {
        const v = cs.getPropertyValue(p);

        if (v) dst[i].style.setProperty(p, v);
      });
    });
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', w);
    clone.setAttribute('height', hgt);

    if (!clone.getAttribute('viewBox')) clone.setAttribute('viewBox', '0 0 ' + w + ' ' + hgt);

    const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect'),
      x0 = vb.length === 4 ? vb[0] : 0,
      y0 = vb.length === 4 ? vb[1] : 0;
    bg.setAttribute('x', x0);
    bg.setAttribute('y', y0);
    bg.setAttribute('width', w);
    bg.setAttribute('height', hgt);
    bg.setAttribute('fill', getComputedStyle(document.body).backgroundColor || '#fff');
    clone.insertBefore(bg, clone.firstChild);
    return { xml: new XMLSerializer().serializeToString(clone), w, h: hgt };
  }
  const download = (name, blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.style.display = 'none';
    document.body.append(a);
    a.click();
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(a.href);
    }, 1000);
  };
  const png = (xml, w, h) =>
    new Promise((resolve, reject) => {
      const img = new Image(),
        url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }));
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = w * 2;
        c.height = h * 2;
        const g = c.getContext('2d');
        g.scale(2, 2);
        g.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        c.toBlob((b) => (b ? resolve(b) : reject(new Error(NH.tr('Could not make the image')))), 'image/png');
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error(NH.tr('Could not draw the graph as an image')));
      };
      img.src = url;
    });
  NH.exportSvg = {
    menu(e, svg, name) {
      e.preventDefault();
      ui.menu(e.clientX, e.clientY, [
        {
          label: NH.tr('Save as PNG'),
          onClick: async () => {
            try {
              const s = standalone(svg);
              download(name + '.png', await png(s.xml, s.w, s.h));
            } catch (err) {
              ui.fail(err);
            }
          }
        },
        {
          label: NH.tr('Save as SVG'),
          onClick: () => {
            try {
              download(name + '.svg', new Blob([standalone(svg).xml], { type: 'image/svg+xml' }));
            } catch (err) {
              ui.fail(err);
            }
          }
        },
        { sep: true },
        {
          label: NH.tr('Copy as image'),
          onClick: async () => {
            try {
              const s = standalone(svg);
              await navigator.clipboard.write([new ClipboardItem({ 'image/png': await png(s.xml, s.w, s.h) })]);
              ui.toast(NH.tr('Copied the graph as an image'));
            } catch (err) {
              ui.toast(NH.tr('The image could not be copied. Use Save as PNG.'), true);
            }
          }
        }
      ]);
    },
    attach(el, name) {
      el.addEventListener('contextmenu', (e) => {
        const svg = el.tagName === 'svg' ? el : el.querySelector('svg');

        if (svg) NH.exportSvg.menu(e, svg, name);
      });
      return el;
    }
  };

  if (NH.Graph) {
    const g0 = NH.Graph;
    NH.Graph = function () {
      return NH.exportSvg.attach(g0.apply(this, arguments), 'graph');
    };
  }

  if (NH.DepGraph) {
    const d0 = NH.DepGraph;
    NH.DepGraph = function () {
      return NH.exportSvg.attach(d0.apply(this, arguments), 'dependency-graph');
    };
  }
})();
