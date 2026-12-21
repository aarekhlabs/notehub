// The bundled local PlantUML engine. Shared source-diagram controls own rendering, sanitation and file editing.
(function () {
  const NH = window.NH;
  let loading = null;
  function load() {
    if (!loading)
      loading = (async () => {
        await new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'vendor/plantuml/viz-global.js';
          script.onload = resolve;
          script.onerror = () => reject(new Error(NH.tr('Could not load the diagram engine.')));
          document.head.append(script);
        });
        return import(new URL('vendor/plantuml/plantuml.js', document.baseURI).href);
      })().catch((error) => {
        loading = null;
        throw error;
      });
    return loading;
  }
  NH.plantuml = {
    async renderSvg(source, options) {
      const engine = await load();
      return new Promise((resolve, reject) => engine.renderToString(
        source.replace(/\r/g, '').split('\n'), resolve, (error) => reject(new Error(String(error))), { dark: options.dark }
      ));
    },
    mount: (root) => NH.sourceDiagrams.mount(root, { kind: 'plantuml' })
  };
})();
