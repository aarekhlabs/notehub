// Hash router. Route = { name, arg, sel, page, node }.  #/list/3?sel=12, #/wiki/Eng?page=Setup%2FInstall
// It also keeps the Back and Next history (shared/navigation.js), in memory only: a workspace switch restarts the app.
(function () {
  const NH = window.NH,
    NAV = NH.navigation;
  const history = NAV.createHistory();
  const listeners = new Set();
  let handler = null,
    generation = 0;

  const parse = () => NAV.parseHash(location.hash);
  const hashOf = (name, arg, sel, extra) => NAV.routeHash({ name, arg, sel, ...(extra || {}) });
  const changed = () => listeners.forEach((fn) => fn());
  // Every drawn page gets a new generation; a page still loading after you moved on cannot rewrite the history.
  const draw = () => {
    generation++;
    handler && handler(parse());
  };

  function go(name, arg, sel, extra) {
    const h = hashOf(name, arg, sel, extra);

    if (location.hash === h) draw();
    else leave(h);
  }
  // Setting the hash draws the next page only when hashchange fires. Retire the drawn page now, so a page still loading
  // cannot record its own selection over the step just chosen (Next pressed twice quickly).
  function leave(h) {
    generation++;
    location.hash = h;
  }
  // Open an item where it lives: its own list page, so the path and Back show the list. Items with no list (links and
  // documents in Documents folders) open in Everything. part is a heading slug to scroll to once the editor is open.
  NH.openItem = async (id, part) => {
    let listId = null;

    try {
      const item = await NH.api.items.get(id);
      listId = item && item.list_id;
    } catch {
      listId = null;
    }

    NH.pendingPart = part || null;

    if (listId) go('list', listId, id);
    else go('all', '', id);
  };
  // A page that changed its own selection without redrawing (an item in a list, a wiki page) records where it is now.
  // replace: true is for a selection the page made by itself, which must not add a step to Back.
  // token is NH.router.token() taken when the page was drawn; a call from a page that has been replaced is ignored.
  function note(name, arg, sel, extra, o = {}) {
    const h = hashOf(name, arg, sel, extra);

    if ((o.token != null && o.token !== generation) || location.hash === h) return;

    if (o.replace) {
      window.history.replaceState(null, '', h);
      history.replace(h);
    } else {
      window.history.pushState(null, '', h);
      history.visit(h);
    }

    changed();
  }
  // Back, Next and the history menu set the hash; the hashchange that follows finds the cursor already there.
  function move(offset) {
    const key = history.go(offset);

    if (!key) return false;

    if (location.hash === key || (key === '#/' && !location.hash)) draw();
    else leave(key);

    changed();
    return true;
  }

  NH.router = {
    parse,
    go,
    note,
    token: () => generation,
    href: (route) => NAV.routeHash(route),
    back: () => move(-1),
    forward: () => move(1),
    jump: (offset) => move(offset),
    canBack: () => history.canBack(),
    canForward: () => history.canForward(),
    entries: (direction) => history.list(direction),
    // The breadcrumb names the current page once its title is known, so the history menu can show it.
    label: (text) => history.label(location.hash, text),
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    start(fn) {
      handler = fn;
      window.addEventListener('hashchange', () => {
        history.visit(location.hash);
        changed();
        draw();
      });
      history.visit(location.hash);
      changed();
      draw();
    },
    refresh() {
      draw();
    }
  };
})();
