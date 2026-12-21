// Encrypted storage for sensitive files. AES-256-GCM, key derived with scrypt from a user password.
// The key lives only in memory while unlocked. A lost password cannot be recovered.
const { tr } = require('../../shared/i18n');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const CHECK = Buffer.from('notehub-vault-v1');

class Vault {
  constructor(getDir, getAutoLockMin) {
    this.getDir = getDir;
    this.getAutoLockMin = getAutoLockMin || (() => 10);
    this.key = null;
    this.timer = null;
    this.temps = [];
  }
  get meta() {
    return path.join(this.getDir(), 'vault.json');
  }
  status() {
    return { initialized: fs.existsSync(this.meta), unlocked: !!this.key };
  }
  _derive(pw, salt) {
    return crypto.scryptSync(String(pw), salt, 32, SCRYPT);
  }
  _seal(buf, key) {
    const iv = crypto.randomBytes(12),
      c = crypto.createCipheriv('aes-256-gcm', key, iv);
    const ct = Buffer.concat([c.update(buf), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), ct]);
  }
  _open(buf, key) {
    const d = crypto.createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
    d.setAuthTag(buf.subarray(12, 28));
    return Buffer.concat([d.update(buf.subarray(28)), d.final()]);
  }
  _arm() {
    clearTimeout(this.timer);
    const min = this.getAutoLockMin();

    if (min > 0) {
      this.timer = setTimeout(() => this.lock(), min * 60000);

      if (this.timer.unref) this.timer.unref();
    }
  }
  init(pw) {
    if (this.status().initialized) throw new Error(tr('Vault already exists'));

    if (!pw || String(pw).length < 8) throw new Error(tr('Use at least 8 characters'));

    const salt = crypto.randomBytes(16),
      key = this._derive(pw, salt);
    fs.mkdirSync(this.getDir(), { recursive: true });
    fs.writeFileSync(
      this.meta,
      JSON.stringify({ v: 1, salt: salt.toString('base64'), check: this._seal(CHECK, key).toString('base64') })
    );
    this.key = key;
    this._arm();
  }
  unlock(pw) {
    const m = JSON.parse(fs.readFileSync(this.meta, 'utf8'));
    const key = this._derive(pw, Buffer.from(m.salt, 'base64'));

    try {
      if (!this._open(Buffer.from(m.check, 'base64'), key).equals(CHECK)) throw new Error();
    } catch (e) {
      throw new Error(tr('Wrong password'));
    }

    this.key = key;
    this._arm();
  }
  lock() {
    this.key = null;
    clearTimeout(this.timer);
    this.temps.forEach((p) => {
      try {
        fs.rmSync(path.dirname(p), { recursive: true, force: true });
      } catch (e) {
        /* ignore */
      }
    });
    this.temps = [];
  }
  _need() {
    if (!this.key) throw new Error(tr('Vault is locked'));

    this._arm();
    return this.key;
  }
  encryptFile(src, name) {
    const key = this._need();
    const dest = path.join(this.getDir(), `${Date.now()}-${name.replace(/[^\w.\- ]/g, '_')}.enc`);
    fs.writeFileSync(dest, this._seal(fs.readFileSync(src), key));
    return dest;
  }
  decryptBuffer(encPath) {
    return this._open(fs.readFileSync(encPath), this._need());
  }
  // Decrypted copy in a temp folder so the OS can open it; removed on lock and quit.
  decryptToTemp(encPath, fileName) {
    const buf = this.decryptBuffer(encPath);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notehub-'));
    const p = path.join(dir, fileName);
    fs.writeFileSync(p, buf);
    this.temps.push(p);
    return p;
  }
}

module.exports = { Vault };
