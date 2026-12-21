const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../src/renderer/js/components/whiteboardLibraries.js'), 'utf8');
const item = {
  id: 'library-item-1',
  status: 'published',
  created: 1,
  name: 'Box',
  elements: [{ id: 'shape-1', type: 'rectangle', x: 0, y: 0, width: 20, height: 20 }]
};
const copy = (value) => JSON.parse(JSON.stringify(value));

function harness(initial) {
  let state = copy(initial);
  let sequence = 0;
  const NH = {
    dom: { h: () => ({}) },
    api: {
      libraries: {
        async read() {
          return copy(state);
        },
        async save(changes) {
          assert.equal(changes.expectedVersion, state.version);
          const catalogs = state.catalogs.map((catalog) => {
            const update = (changes.updates || []).find((entry) => entry.id === catalog.id);
            return update ? { ...catalog, libraryItems: copy(update.libraryItems) } : catalog;
          });
          if (changes.newLibraryItems && changes.newLibraryItems.length)
            catalogs.push({
              id: 'library-' + ++sequence,
              name: 'My library',
              enabled: true,
              libraryItems: copy(changes.newLibraryItems)
            });
          state = { catalogs, version: 'version-' + ++sequence };
          return copy(state);
        }
      }
    },
    ui: { fail(error) { throw error; } },
    t(key) {
      return key;
    }
  };
  const window = { NH };
  vm.runInNewContext(source, { window, Promise, Map, JSON, console });
  return {
    NH,
    get state() {
      return copy(state);
    }
  };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test('native library initialization loads enabled catalogs and persists item edits', async () => {
  const initial = {
    catalogs: [
      { id: 'catalog-1', name: 'Shapes', enabled: true, libraryItems: [item] },
      { id: 'catalog-2', name: 'Disabled', enabled: false, libraryItems: [] }
    ],
    version: 'version-1'
  };
  const testApp = harness(initial);
  const session = await testApp.NH.whiteboardLibraries.connect();
  assert.equal(JSON.stringify(session.initialItems), JSON.stringify([item]));

  const excal = {
    async updateLibrary({ libraryItems }) {
      session.onLibraryChange(libraryItems);
    }
  };
  session.ready(excal);
  await tick();
  session.onLibraryChange([{ ...item, name: 'Renamed in Excalidraw' }]);
  await tick();
  assert.equal(testApp.state.catalogs[0].libraryItems[0].name, 'Renamed in Excalidraw');
  assert.deepEqual(testApp.state.catalogs[1].libraryItems, []);
});

test('new native library items create a default app-wide catalog when none is enabled', async () => {
  const testApp = harness({ catalogs: [], version: 'version-0' });
  const session = await testApp.NH.whiteboardLibraries.connect();
  const excal = { async updateLibrary() {} };
  session.ready(excal);
  await tick();
  session.onLibraryChange([item]);
  await tick();
  assert.equal(testApp.state.catalogs.length, 1);
  assert.equal(testApp.state.catalogs[0].name, 'My library');
  assert.deepEqual(testApp.state.catalogs[0].libraryItems, [item]);
});
