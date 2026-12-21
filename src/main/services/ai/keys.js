// Where AI keys are kept. They are encrypted with the operating system's own protection (Keychain on macOS, Windows data
// protection on Windows, the desktop's secret service on Linux) through Electron's safeStorage, and the encrypted text is
// saved in one file in the app's per-user data folder. Never in a workspace, so backups, templates and shared
// folders cannot carry a key. Only the main process ever sees a key; the window only learns whether one is saved.
const { tr } = require('../../../shared/i18n');
const fs = require('fs');
const path = require('path');

module.exports = function createKeys({ safeStorage, file }) {
  const read = () => {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (e) {
      return {};
    }
  };
  const write = (data) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(data, null, 2), { mode: 0o600 });
  };
  // On Linux without a keyring, Electron falls back to a "basic_text" store that is not protected. Treat that as unavailable.
  const backend = () => {
    try {
      return safeStorage.getSelectedStorageBackend ? safeStorage.getSelectedStorageBackend() : process.platform;
    } catch (e) {
      return process.platform;
    }
  };
  const available = () => {
    try {
      return safeStorage.isEncryptionAvailable() && backend() !== 'basic_text';
    } catch (e) {
      return false;
    }
  };

  return {
    status: () => ({ available: available(), backend: backend() }),
    has: (id) => !!read()[id],
    get(id) {
      const enc = read()[id];

      if (!enc || !available()) return '';

      try {
        return safeStorage.decryptString(Buffer.from(enc, 'base64'));
      } catch (e) {
        return '';
      }
    },
    set(id, key) {
      const k = String(key || '').trim();

      if (!k) throw new Error(tr('Paste a key first.'));

      if (!available())
        throw new Error(
          tr('This computer cannot protect the key (no system keychain is available), so Note Hub will not save it.')
        );

      write({ ...read(), [id]: safeStorage.encryptString(k).toString('base64') });
    },
    remove(id) {
      const data = read();
      delete data[id];
      write(data);
    }
  };
};
