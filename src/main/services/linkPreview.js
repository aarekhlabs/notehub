// Reads a web page's title, description and picture for the hover card on web links (Settings > Editor > Link previews),
// and a page's title when a link is added or refreshed. Previews are off by default because they contact the site; the
// title is read only when you add or refresh a link. Both use the same guards as whiteboard image downloads: public addresses
// only, DNS pinned to the checked address, every redirect checked again, size and time limits. Results are cached.
const { tr } = require('../../shared/i18n');
const dns = require('dns').promises;
const http = require('http');
const https = require('https');
const net = require('net');
const { parsePublicUrl, ipIsPublic } = require('./whiteboardImages');
const { parseTitle } = require('./pageTitle');

const PUBLIC_ONLY = 'Only public web addresses can be read.';
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 8000;
const PAGE_BYTES = 512 * 1024;
const IMAGE_BYTES = 1024 * 1024;
const CACHE_SIZE = 100;
const CACHE_MS = 30 * 60 * 1000;
const PAGE_TYPES = /^(text\/html|application\/xhtml\+xml)$/;
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decode(s) {
  return String(s)
    .replace(/&#x([0-9a-f]+);/gi, (m, x) => safeCode(parseInt(x, 16), m))
    .replace(/&#(\d+);/g, (m, d) => safeCode(+d, m))
    .replace(/&([a-z]+);/gi, (m, n) => (ENT[n.toLowerCase()] !== undefined ? ENT[n.toLowerCase()] : m));
}
function safeCode(n, fallback) {
  try {
    return String.fromCodePoint(n);
  } catch (e) {
    return fallback;
  }
}
const clean = (s, max) => decode(s || '').replace(/\s+/g, ' ').trim().slice(0, max);

// Reads <meta> tags in either attribute order, plus <title>. Returns { title, description, image, site }.
function parsePreview(html, baseUrl) {
  const head = String(html || '').slice(0, PAGE_BYTES);
  const metas = {};
  const re = /<meta\s[^>]*>/gi;
  let m;
  while ((m = re.exec(head))) {
    const tag = m[0];
    const key = (/\b(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag) || [])[1];
    const val = (/\bcontent\s*=\s*"([^"]*)"/i.exec(tag) || /\bcontent\s*=\s*'([^']*)'/i.exec(tag) || [])[1];
    if (key && val != null && !(key.toLowerCase() in metas)) metas[key.toLowerCase()] = val;
  }
  const title =
    clean(metas['og:title'] || metas['twitter:title'], 200) ||
    clean((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(head) || [])[1], 200);
  const description = clean(metas['og:description'] || metas['twitter:description'] || metas.description, 300);
  const site = clean(metas['og:site_name'], 80);
  let image = '';
  const raw = clean(metas['og:image'] || metas['og:image:url'] || metas['twitter:image'], 2048);
  if (raw) {
    try {
      const u = new URL(raw, baseUrl);
      if (u.protocol === 'http:' || u.protocol === 'https:') image = u.href;
    } catch (e) {
      image = '';
    }
  }
  return { title, description, image, site };
}

function publicUrl(value) {
  try {
    return parsePublicUrl(value);
  } catch (e) {
    throw new Error(PUBLIC_ONLY);
  }
}

function createLinkPreview({ config, lookup = dns.lookup, request = requestPage, now = Date.now } = {}) {
  const cache = new Map();

  async function resolvePublic(url) {
    const hostname = url.hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(hostname)) {
      if (!ipIsPublic(hostname)) throw new Error(PUBLIC_ONLY);
      return [{ address: hostname, family: net.isIP(hostname) }];
    }
    let records, timer;
    try {
      records = await Promise.race([
        lookup(hostname, { all: true, verbatim: true }),
        new Promise((resolve, reject) => {
          timer = setTimeout(() => reject(new Error(tr('The address lookup timed out.'))), 5000);
        })
      ]);
    } catch (error) {
      if (error.message && /timed out/.test(error.message)) throw error;
      throw new Error(tr('The site could not be reached.'));
    } finally {
      clearTimeout(timer);
    }
    if (!Array.isArray(records) || !records.length || records.some((r) => !ipIsPublic(r.address)))
      throw new Error(PUBLIC_ONLY);
    // IPv4 first: many networks have no IPv6 route. Every address was checked above; each is tried in turn.
    return records.slice().sort((a, b) => (a.family === 4 ? 0 : 1) - (b.family === 4 ? 0 : 1)).slice(0, 4);
  }

  // Follows redirects itself so each hop is checked. Returns { url, type, body }.
  async function get(rawUrl, accept, maxBytes, types) {
    let url = publicUrl(rawUrl);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const destinations = await resolvePublic(url);
      let response;
      for (let k = 0; k < destinations.length && !response; k++) {
        try {
          response = await request(url, destinations[k], { accept, maxBytes, types });
        } catch (error) {
          if (error.message && /timed out|large|type/i.test(error.message)) throw error;
          if (k === destinations.length - 1) throw new Error(tr('The site could not be reached.'));
        }
      }
      if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
        const location = response.headers.location;
        if (!location) throw new Error(tr('The site returned an invalid redirect.'));
        url = publicUrl(new URL(location, url).href);
        continue;
      }
      if (response.statusCode !== 200) throw new Error(tr('The site answered with an error ({statusCode}).', { statusCode: response.statusCode }));
      const type = String(response.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      return { url, type, headers: response.headers, body: Buffer.from(response.body) };
    }
    throw new Error(tr('The address redirected too many times.'));
  }

  function text(page) {
    const charset = (/charset=([\w-]+)/i.exec(String(page.headers['content-type'] || '')) || [])[1] || 'utf-8';
    try {
      return new TextDecoder(charset).decode(page.body);
    } catch (e) {
      return page.body.toString('utf8');
    }
  }

  async function picture(src) {
    try {
      const img = await get(src, 'image/png, image/jpeg, image/webp, image/gif', IMAGE_BYTES, IMAGE_TYPES);
      if (!IMAGE_TYPES.has(img.type) || !img.body.length) return '';
      return 'data:' + img.type + ';base64,' + img.body.toString('base64');
    } catch (e) {
      return '';
    }
  }

  async function load(href) {
    const page = await get(href, 'text/html,application/xhtml+xml', PAGE_BYTES, PAGE_TYPES);
    if (!PAGE_TYPES.test(page.type)) throw new Error(tr('That address is not a web page.'));
    const meta = parsePreview(text(page), page.url.href);
    const image = meta.image ? await picture(meta.image) : '';
    return {
      url: href,
      host: page.url.hostname.replace(/^www\./, ''),
      title: meta.title,
      description: meta.description,
      site: meta.site,
      image
    };
  }

  async function preview(rawUrl) {
    if (!config || !config.data || !config.data.linkPreviews)
      return { error: 'Link previews are off. Turn them on in Settings > Editor.' };
    let href;
    try {
      href = publicUrl(rawUrl).href;
    } catch (e) {
      return { error: e.message };
    }
    const hit = cache.get(href);
    if (hit && now() - hit.at < CACHE_MS) {
      cache.delete(href);
      cache.set(href, hit);
      return hit.value;
    }
    let value;
    try {
      value = await load(href);
    } catch (e) {
      value = { url: href, error: e.message || 'The site could not be reached.' };
    }
    cache.set(href, { at: now(), value });
    while (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value);
    return value;
  }

  // The title of a page, for a link you add or refresh. Same guards as the preview; not cached, not behind the setting.
  async function title(rawUrl) {
    if (!/^https?:\/\//i.test(String(rawUrl || ''))) return { title: null, error: 'Only http and https links can be read' };
    try {
      const page = await get(rawUrl, 'text/html,application/xhtml+xml', PAGE_BYTES, PAGE_TYPES);
      if (!PAGE_TYPES.test(page.type)) return { title: null, error: 'Not a web page (' + page.type + ')' };
      const found = parseTitle(text(page));
      return found ? { title: found } : { title: null, error: 'No title found' };
    } catch (e) {
      return { title: null, error: e.message || 'Could not reach the page' };
    }
  }

  return { preview, title, clear: () => cache.clear() };
}

function requestPage(url, destination, { accept, maxBytes, types }) {
  return new Promise((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http;
    const req = client.request(
      {
        hostname: url.hostname.replace(/^\[|\]$/g, ''),
        port: url.port || undefined,
        method: 'GET',
        path: url.pathname + url.search,
        agent: false,
        headers: { Accept: accept, 'User-Agent': 'Mozilla/5.0 (compatible; NoteHub link preview)' },
        // Pinned to the checked address. Node asks for a list when options.all is set (it does since Node 20).
        lookup: (_hostname, options, callback) =>
          options && options.all
            ? callback(null, [{ address: destination.address, family: destination.family }])
            : callback(null, destination.address, destination.family)
      },
      (response) => {
        const statusCode = Number(response.statusCode) || 0;
        const headers = response.headers || {};
        if (statusCode !== 200) {
          response.destroy();
          resolve({ statusCode, headers, body: Buffer.alloc(0) });
          return;
        }
        const type = String(headers['content-type'] || '').split(';')[0].trim().toLowerCase();
        const okType = types instanceof RegExp ? types.test(type) : types.has(type);
        if (!okType) {
          response.destroy();
          reject(new Error(tr('That address returned the wrong type of content.')));
          return;
        }
        const size = Number(headers['content-length']);
        // Pages are read up to the limit (the <head> is near the top); pictures over the limit are skipped.
        if (!(types instanceof RegExp) && Number.isFinite(size) && size > maxBytes) {
          response.destroy();
          reject(new Error(tr('The picture is too large.')));
          return;
        }
        const chunks = [];
        let length = 0,
          done = false;
        const finish = () => {
          if (done) return;
          done = true;
          resolve({ statusCode, headers, body: Buffer.concat(chunks) });
        };
        response.on('data', (chunk) => {
          if (done) return;
          if (length + chunk.length > maxBytes) {
            if (!(types instanceof RegExp)) {
              done = true;
              response.destroy();
              reject(new Error(tr('The picture is too large.')));
              return;
            }
            chunks.push(chunk.subarray(0, maxBytes - length));
            length = maxBytes;
            response.destroy();
            finish();
            return;
          }
          length += chunk.length;
          chunks.push(chunk);
        });
        response.on('end', finish);
        response.on('error', (e) => (done ? null : reject(e)));
      }
    );
    req.setTimeout(TIMEOUT_MS, () => req.destroy(new Error(tr('The site took too long to answer (timed out).'))));
    req.on('error', reject);
    req.end();
  });
}

createLinkPreview.parsePreview = parsePreview;
createLinkPreview.requestPage = requestPage;
module.exports = createLinkPreview;
