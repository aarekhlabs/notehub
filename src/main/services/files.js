const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MIME = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.csv': 'text/csv',
  '.json': 'application/json',
  '.html': 'text/html',
  '.xml': 'application/xml',
  '.yml': 'text/yaml',
  '.yaml': 'text/yaml',
  '.log': 'text/plain',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
};
const TEXT_EXT = new Set(['.txt', '.md', '.csv', '.json', '.log', '.html', '.xml', '.yml', '.yaml']);
const MAX_TEXT = 200 * 1024;

const mimeOf = (name) => MIME[path.extname(name).toLowerCase()] || 'application/octet-stream';
const isText = (name) => TEXT_EXT.has(path.extname(name).toLowerCase());

function sha256File(p) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(p)
      .on('data', (d) => h.update(d))
      .on('end', () => resolve(h.digest('hex')))
      .on('error', reject);
  });
}

// "name.pdf" -> "name (1).pdf" when the name is taken.
function uniquePath(dir, name) {
  const ext = path.extname(name),
    base = path.basename(name, ext);
  let p = path.join(dir, name),
    n = 1;

  while (fs.existsSync(p)) p = path.join(dir, `${base} (${n++})${ext}`);

  return p;
}

function copyInto(src, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const dest = uniquePath(dir, path.basename(src));
  fs.copyFileSync(src, dest);
  return dest;
}

// Plain-text formats only. Other formats are stored without extracted text.
function extractText(p) {
  if (!isText(p)) return '';

  try {
    return fs.readFileSync(p, 'utf8').slice(0, MAX_TEXT);
  } catch (e) {
    return '';
  }
}

module.exports = { mimeOf, isText, sha256File, uniquePath, copyInto, extractText, MAX_TEXT };
