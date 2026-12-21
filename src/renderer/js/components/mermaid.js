// The bundled local Mermaid engine, serialized because Mermaid configuration is global.
(function () {
  const NH = window.NH;
  let loading = null, sequence = 0, queue = Promise.resolve();
  function load() {
    if (window.mermaid) return Promise.resolve(window.mermaid);
    if (!loading)
      loading = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'vendor/mermaid.min.js?v=1';
        script.onload = () => window.mermaid ? resolve(window.mermaid) : reject(new Error(NH.tr('Mermaid did not load.')));
        script.onerror = () => reject(new Error(NH.tr('Could not load the diagram library.')));
        document.head.append(script);
      }).catch((error) => { loading = null; throw error; });
    return loading;
  }
  NH.mermaid = {
    renderSvg(source, options) {
      const job = queue.then(async () => {
        const engine = await load();
        engine.initialize({
          startOnLoad: false, securityLevel: 'strict', theme: options.dark ? 'dark' : 'default',
          htmlLabels: false, flowchart: { htmlLabels: false }, fontFamily: getComputedStyle(document.body).fontFamily
        });
        try {
          return (await engine.render('mmd-' + ++sequence, source)).svg;
        } finally {
          document.querySelectorAll('[id^="dmmd-"]').forEach((element) => element.remove());
        }
      });
      queue = job.then(() => undefined, () => undefined);
      return job;
    },
    mount: (root) => NH.sourceDiagrams.mount(root, { kind: 'mermaid' })
  };
})();
