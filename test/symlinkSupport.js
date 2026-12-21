// Whether this computer can create symlinks. Windows allows it only with Developer Mode on or as an administrator, so
// the tests that prove a symlink cannot reach outside a workspace are skipped there, with the reason shown, instead of
// failing. They always run in CI.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function canCreateSymlinks() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nh-link-'));

  try {
    fs.symlinkSync(dir, path.join(dir, 'probe'), 'dir');
    return true;
  } catch {
    return false;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

module.exports = {
  skipWithoutSymlinks: canCreateSymlinks() ? false : 'this computer cannot create symlinks (on Windows, turn on Developer Mode)'
};
