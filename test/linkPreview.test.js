const test = require('node:test');
const assert = require('node:assert');
const createLinkPreview = require('../src/main/services/linkPreview');

const html = (head) => Buffer.from('<html><head>' + head + '</head><body>x</body></html>');
const page = (body, type = 'text/html; charset=utf-8') => ({ statusCode: 200, headers: { 'content-type': type }, body });
const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }];

test('parsePreview reads Open Graph tags in either attribute order and falls back to <title>', () => {
  const p = createLinkPreview.parsePreview(
    '<meta content="Card title" property="og:title"><meta name="description" content="Tom &amp; Jerry">' +
      '<meta property="og:image" content="/img/a.png"><meta property="og:site_name" content="Site"><title>Ignored</title>',
    'https://example.org/post/1'
  );
  assert.deepStrictEqual(p, {
    title: 'Card title',
    description: 'Tom & Jerry',
    image: 'https://example.org/img/a.png',
    site: 'Site'
  });
  const q = createLinkPreview.parsePreview("<title>\n  Plain   title </title><meta property='og:image' content='javascript:x'>", 'https://a.org/');
  assert.strictEqual(q.title, 'Plain title');
  assert.strictEqual(q.image, '');
});

test('preview is refused while the setting is off and fetches nothing', async () => {
  let calls = 0;
  const lp = createLinkPreview({ config: { data: { linkPreviews: false } }, request: async () => (calls++, page(html(''))) });
  const r = await lp.preview('https://news.org/a');
  assert.match(r.error, /off/);
  assert.strictEqual(calls, 0);
});

test('preview refuses private addresses, private DNS answers and redirects to them', async () => {
  const config = { data: { linkPreviews: true } };
  let calls = 0;
  const request = async () => (calls++, { statusCode: 302, headers: { location: 'http://127.0.0.1/admin' }, body: Buffer.alloc(0) });
  const lp = createLinkPreview({ config, lookup: publicLookup, request });
  assert.match((await lp.preview('http://192.168.1.1/')).error, /public/);
  assert.match((await lp.preview('http://localhost/')).error, /public/);
  assert.match((await lp.preview('https://news.org/a')).error, /public/);
  assert.strictEqual(calls, 1);
  const lp2 = createLinkPreview({ config, lookup: async () => [{ address: '10.0.0.5', family: 4 }], request });
  assert.match((await lp2.preview('https://intranet.example.com/')).error, /public/);
});

test('preview returns title, description and the picture as a data URL, and caches the result', async () => {
  const seen = [];
  const request = async (url, dest, opts) => {
    seen.push(url.href);
    assert.strictEqual(dest.address, '93.184.216.34');
    if (url.pathname === '/pic.png') return page(Buffer.from([1, 2, 3]), 'image/png');
    return page(html('<meta property="og:title" content="Hello"><meta property="og:description" content="World"><meta property="og:image" content="/pic.png">'));
  };
  const lp = createLinkPreview({ config: { data: { linkPreviews: true } }, lookup: publicLookup, request });
  const r = await lp.preview('https://www.news.org/a#frag');
  assert.strictEqual(r.title, 'Hello');
  assert.strictEqual(r.description, 'World');
  assert.strictEqual(r.host, 'news.org');
  assert.strictEqual(r.image, 'data:image/png;base64,AQID');
  await lp.preview('https://www.news.org/a');
  assert.deepStrictEqual(seen, ['https://www.news.org/a', 'https://www.news.org/pic.png']);
});

test('the real request connects to the pinned address whatever the host name resolves to', async () => {
  const http = require('node:http');
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<title>Pinned ' + req.headers.host + '</title>');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const url = new URL('http://preview.invalid:' + server.address().port + '/');
    const r = await createLinkPreview.requestPage(url, { address: '127.0.0.1', family: 4 }, {
      accept: 'text/html',
      maxBytes: 1024,
      types: /^text\/html$/
    });
    assert.strictEqual(r.statusCode, 200);
    assert.match(r.body.toString(), /Pinned preview\.invalid/);
  } finally {
    server.close();
  }
});

test('title reads a public page whatever the preview setting, and refuses private addresses and redirects to them', async () => {
  const config = { data: { linkPreviews: false } };
  const seen = [];
  const request = async (url, dest) => {
    seen.push(url.href + ' @' + dest.address);
    if (url.pathname === '/moved') return { statusCode: 301, headers: { location: 'http://169.254.169.254/latest/meta-data' }, body: Buffer.alloc(0) };
    return page(html('<title>Plain &amp; simple</title>'));
  };
  const lp = createLinkPreview({ config, lookup: publicLookup, request });
  assert.deepStrictEqual(await lp.title('https://news.org/a'), { title: 'Plain & simple' });
  assert.match((await lp.title('http://127.0.0.1:8080/')).error, /public/);
  assert.match((await lp.title('http://localhost/')).error, /public/);
  assert.match((await lp.title('https://news.org/moved')).error, /public/);
  assert.match((await lp.title('file:///etc/passwd')).error, /http/);
  assert.deepStrictEqual(seen, ['https://news.org/a @93.184.216.34', 'https://news.org/moved @93.184.216.34']);
  const lp2 = createLinkPreview({ config, lookup: async () => [{ address: '192.168.0.10', family: 4 }], request });
  assert.match((await lp2.title('https://router.example.com/')).error, /public/);
});

test('title reports pages that are not HTML or have no title', async () => {
  const lp = createLinkPreview({
    config: { data: {} },
    lookup: publicLookup,
    request: async (url) => (url.pathname === '/none' ? page(html('')) : page(Buffer.from('%PDF'), 'application/pdf'))
  });
  assert.deepStrictEqual(await lp.title('https://news.org/none'), { title: null, error: 'No title found' });
  assert.ok((await lp.title('https://news.org/file.pdf')).error);
});
