const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(
  path.join(__dirname, '../src/renderer/js/components/whiteboardImages.js'),
  'utf8'
);
const dataURL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/4L8AAAAASUVORK5CYII=';

function node(tag, attrs, ...children) {
  return {
    tag,
    attrs: attrs || {},
    children: children.filter((child) => child != null),
    hidden: false,
    value: '',
    replaceChildren(...next) {
      this.children = next.filter((child) => child != null);
    },
    append(...next) {
      this.children.push(...next.filter((child) => child != null));
    },
    addEventListener(name, handler) {
      this['on' + name] = handler;
    },
    focus() {}
  };
}

function findNode(root, className) {
  if (!root || typeof root !== 'object') return null;
  if (root.attrs && root.attrs.class === className) return root;
  for (const child of root.children || []) {
    const found = findNode(child, className);
    if (found) return found;
  }
  return null;
}

async function chooseSavedImage(testApp) {
  await testApp.session.button(testApp.React).props.onClick();
  const card = findNode(testApp.modals[0].body, 'wb-image-result');
  assert.ok(card, 'the default image gallery should show the saved image');
  await card.attrs.onclick();
}

function harness() {
  const operations = [],
    opened = [],
    modals = [],
    documentReads = [],
    confirmations = [];
  let state = { workspace: 'workspace-1', version: 'version-1' },
    elements = [],
    files = {},
    selectedElementIds = {};
  const image = (resourceId = 'resource-1') => ({
    dataURL,
    mimeType: 'image/png',
    width: 1,
    height: 1,
    source: { kind: 'image', resourceId, path: '/chosen/image.png' }
  });
  const NH = {
    dom: { h: node },
    whiteboardActionButton(React, action, className, onClick) {
      return React.createElement('button', { type: 'button', className, onClick, 'aria-label': action });
    },
    api: {
      items: {
        async list() {
          return [{ id: 43, title: 'Saved image', folder: 'Images', document: { file_name: 'saved.png' } }];
        }
      },
      whiteboards: {
        async pickImage() {
          return image();
        },
        async downloadImage() {
          return image('web-resource');
        },
        async readImageDocument(id, allowVault) {
          documentReads.push({ id, allowVault });
          return allowVault
            ? { ...image('document-' + id), source: { kind: 'image', resourceId: 'document-' + id, id: String(id) } }
            : { needsVaultConfirmation: true };
        },
        async refreshImage(source) {
          return { ...image(source.resourceId), source: { ...source } };
        },
        async openImageSource(source) {
          opened.push(source);
        },
        async applyOperation(itemId, operation, expected) {
          assert.equal(itemId, 42);
          assert.deepEqual(expected, state);
          operations.push(operation);
          state = { workspace: 'workspace-1', version: 'version-' + (operations.length + 1) };
          return state;
        }
      }
    },
    ui: {
      modal(options) {
        modals.push(options);
        return { options, close() {} };
      },
      btn(label, onClick) {
        return node('button', { onclick: onClick }, label);
      },
      empty(text) {
        return node('div', { class: 'empty' }, text);
      },
      async prompt() {
        return 'https://images.example.com/image.png';
      },
      async confirm(message) {
        confirmations.push(message);
        return true;
      },
      fail(error) {
        throw error;
      }
    },
    t: (key) => key
  };
  let id = 0;
  const window = {
    NH,
    ExcalidrawLib: { CaptureUpdateAction: { IMMEDIATELY: 'IMMEDIATELY' } },
    crypto: { randomUUID: () => 'generated-' + ++id }
  };
  vm.runInNewContext(source, { window, Promise, Object, Math, Date });
  const excal = {
    addFiles(next) {
      next.forEach((file) => {
        files[file.id] = file;
      });
    },
    getAppState() {
      return { selectedElementIds, zoom: { value: 1 }, scrollX: 0, scrollY: 0 };
    },
    getSceneElements() {
      return elements.filter((element) => !element.isDeleted);
    },
    getSceneElementsIncludingDeleted() {
      return elements;
    },
    updateScene(update) {
      elements = update.elements;
      opened.push(update);
    }
  };
  const session = NH.whiteboardImages.connect({
    item: { id: 42 },
    board: { getBoundingClientRect: () => ({ width: 800, height: 600 }) },
    getExcal: () => excal,
    getSceneState: () => state,
    setSceneState: (next) => {
      state = next;
    },
    save: async () => {}
  });
  const React = {
    Fragment: 'fragment',
    createElement(type, props, ...children) {
      return { type, props: props || {}, children };
    }
  };
  return {
    NH,
    React,
    session,
    operations,
    opened,
    modals,
    documentReads,
    confirmations,
    get elements() {
      return elements;
    },
    get files() {
      return files;
    },
    select(id) {
      selectedElementIds = { [id]: true };
    }
  };
}

test('saved image insertion persists source metadata and one Excalidraw history action', async () => {
  const testApp = harness();
  await chooseSavedImage(testApp);
  assert.equal(testApp.operations.length, 1);
  assert.equal(testApp.operations[0].type, 'add');
  assert.equal(testApp.operations[0].source.id, '43');
  assert.equal(testApp.operations[0].elements[0].type, 'image');
  assert.equal(testApp.operations[0].elements[0].customData.notehubSource.resourceId, 'document-43');
  assert.equal(testApp.elements.length, 1);
  assert.equal(testApp.files[testApp.elements[0].fileId].dataURL, dataURL);
  assert.equal(testApp.opened[0].captureUpdate, 'IMMEDIATELY');
});

test('source actions open the selected image source and refresh it as one undoable operation', async () => {
  const testApp = harness();
  await chooseSavedImage(testApp);
  const image = testApp.elements[0];
  testApp.select(image.id);
  const actions = testApp.session.sourceButtons(testApp.React).children;
  await actions[0].props.onClick();
  assert.equal(testApp.opened[1].resourceId, 'document-43');
  await actions[1].props.onClick();
  assert.equal(testApp.operations.length, 2);
  assert.equal(testApp.operations[1].type, 'replaceImage');
  assert.equal(testApp.operations[1].id, image.id);
  assert.notEqual(testApp.operations[1].fileId, image.fileId);
  assert.equal(testApp.opened[2].captureUpdate, 'IMMEDIATELY');
  assert.equal(testApp.elements[0].customData.notehubSource.resourceId, 'document-43');
});

test('saved vault images require confirmation before their snapshot is persisted', async () => {
  const testApp = harness();
  await chooseSavedImage(testApp);
  assert.deepEqual(testApp.documentReads, [
    { id: 43, allowVault: undefined },
    { id: 43, allowVault: true }
  ]);
  assert.equal(testApp.confirmations.length, 1);
  assert.equal(testApp.operations[0].source.id, '43');
  assert.equal(testApp.operations[0].source.resourceId, 'document-43');
});
