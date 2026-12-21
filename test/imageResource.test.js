const test = require('node:test');
const assert = require('node:assert/strict');
const images = require('../src/shared/imageResource');

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/4L8AAAAASUVORK5CYII=',
  'base64'
);

test('image inspection sniffs PNG content and reads dimensions', () => {
  assert.deepEqual(images.inspect(png, 'image/png'), {
    mimeType: 'image/png',
    width: 1,
    height: 1,
    size: png.length
  });
  assert.deepEqual(images.inspectDataURL('data:image/png;base64,' + png.toString('base64')), {
    mimeType: 'image/png',
    width: 1,
    height: 1,
    size: png.length
  });
});

test('image inspection rejects unsupported, mismatched, oversized and excessive-pixel data', () => {
  assert.throws(() => images.inspect(Buffer.from('<svg></svg>')), /PNG, JPEG or WebP/);
  assert.throws(() => images.inspect(png, 'image/jpeg'), /does not match/);
  assert.throws(() => images.inspect(Buffer.alloc(images.MAX_BYTES + 1)), /at most 10 MB/);

  const huge = Buffer.from(png);
  huge.writeUInt32BE(12001, 16);
  assert.throws(() => images.inspect(huge), /12,000 pixels/);
});

test('JPEG dimensions are read from a start-of-frame segment', () => {
  const jpeg = Buffer.from([
    0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x01, 0x00, 0x01, 0x03,
    0x01, 0x11, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00, 0xff, 0xd9
  ]);
  assert.deepEqual(images.inspect(jpeg, 'image/jpeg'), {
    mimeType: 'image/jpeg',
    width: 1,
    height: 1,
    size: jpeg.length
  });
});

test('WebP extended dimensions are read from the image header', () => {
  const webp = Buffer.alloc(30);
  webp.write('RIFF', 0);
  webp.writeUInt32LE(22, 4);
  webp.write('WEBP', 8);
  webp.write('VP8X', 12);
  webp.writeUInt32LE(10, 16);
  webp[24] = 0;
  webp[27] = 0;
  assert.deepEqual(images.inspect(webp, 'image/webp'), {
    mimeType: 'image/webp',
    width: 1,
    height: 1,
    size: webp.length
  });
});
