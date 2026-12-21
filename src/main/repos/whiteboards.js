const { tr } = require('../../shared/i18n');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const operations = require('../../shared/whiteboardOps');

// Whiteboards live on disk, one Excalidraw file per whiteboard: <base>/whiteboards/wb-<item id>.excalidraw.
// The database only holds the item (title, list, people, tags, links). A drawing, including images pasted into it, is just that file.
module.exports = function createWhiteboards({ config }) {
  const file = (id) => {
    const number = Number(id);
    if (!Number.isSafeInteger(number) || number <= 0) throw new Error(tr('This whiteboard ID is invalid.'));
    return path.join(config.dir('whiteboards'), 'wb-' + number + '.excalidraw');
  };
  const MAX = 200 * 1024 * 1024;
  const workspace = () =>
    crypto
      .createHash('sha256')
      .update(path.resolve(config.baseDir) + '\0' + String(config.workspaceId || ''))
      .digest('hex');
  const state = (id) => {
    const f = file(id);
    let json;
    try {
      json = fs.readFileSync(f, 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      json = null;
    }
    return {
      json,
      workspace: workspace(),
      version: crypto.createHash('sha256').update(json == null ? '\0' : json).digest('hex')
    };
  };

  function assertCurrent(id, expected) {
    const current = state(id);
    if (!expected || expected.workspace !== current.workspace)
      throw new Error(tr('The workspace changed. Reopen this whiteboard before saving.'));
    if (expected.version !== current.version)
      throw new Error(tr('This whiteboard changed elsewhere. Reopen it before saving.'));
    return current;
  }

  function writeText(id, text) {
    if (Buffer.byteLength(text) > MAX) throw new Error(tr('This whiteboard is larger than 200 MB. Remove some images.'));
    JSON.parse(text);
    const f = file(id),
      tmp = f + '.tmp';
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, f);
    return { bytes: Buffer.byteLength(text) };
  }

  function writeState(id, json, expected) {
    assertCurrent(id, expected);
    writeText(id, String(json));
    return state(id);
  }

  return {
    read(id) {
      try {
        return fs.readFileSync(file(id), 'utf8');
      } catch (e) {
        return null;
      }
    },
    readState(id) {
      return state(id);
    },
    // Written to a temporary file first, so a crash never leaves a half-written drawing.
    write(id, json) {
      const text = String(json);
      return writeText(id, text);
    },
    writeState,
    applyOperation(id, operation, expected, options) {
      const current = assertCurrent(id, expected);
      const applied = operations.apply(current.json, operation, options);
      const json = JSON.stringify(applied.scene);
      const written = writeState(id, json, current);
      return {
        ...written,
        undo: { json: current.json, workspace: current.workspace, version: written.version }
      };
    },
    restore(id, snapshot) {
      assertCurrent(id, snapshot);
      if (snapshot.json == null) {
        try {
          fs.unlinkSync(file(id));
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
        return state(id);
      }
      writeText(id, snapshot.json);
      return state(id);
    },
    remove(id) {
      try {
        fs.unlinkSync(file(id));
      } catch (e) {
        /* no drawing yet */
      }
    },
    path: file
  };
};
