// Finds the title in a web page's HTML (like Confluence does when you paste a link): og:title, then <title>.
// The page itself is read by services/linkPreview.js (title()), which allows public addresses only.
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decode(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&([a-z]+);/gi, (m, n) => (ENT[n.toLowerCase()] !== undefined ? ENT[n.toLowerCase()] : m));
}

function parseTitle(html) {
  const head = String(html || '');
  const og =
    /<meta\s[^>]*?(?:property|name)\s*=\s*["'](?:og:title|twitter:title)["'][^>]*?content\s*=\s*["']([^"']*)["']/i.exec(
      head
    ) ||
    /<meta\s[^>]*?content\s*=\s*["']([^"']*)["'][^>]*?(?:property|name)\s*=\s*["'](?:og:title|twitter:title)["']/i.exec(
      head
    );
  const t = og ? og[1] : (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(head) || [])[1];
  return t ? decode(t).replace(/\s+/g, ' ').trim().slice(0, 200) : '';
}

module.exports = { parseTitle };
