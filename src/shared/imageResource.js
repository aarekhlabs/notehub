// Validates bounded raster images used by whiteboards.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.NH = root.NH || {};
    root.NH.imageResource = api;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // Interface text goes through the shared translation core (src/shared/i18n.js).
  var tr = typeof module === 'object' && module.exports ? require('./i18n').tr : function (t, v) { return self.NH.i18nCore.tr(t, v); };
  const MAX_BYTES = 10 * 1024 * 1024;
  const MAX_DIMENSION = 12000;
  const MAX_PIXELS = 40000000;
  const TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

  function bytesOf(value) {
    if (value instanceof Uint8Array) return value;
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    throw new Error(tr('Image data is invalid.'));
  }

  function ascii(bytes, offset, length) {
    return String.fromCharCode(...bytes.subarray(offset, offset + length));
  }

  function dimensions(bytes, type) {
    if (type === 'image/png') {
      if (bytes.length < 24 || ascii(bytes, 0, 8) !== '\x89PNG\r\n\x1a\n' || ascii(bytes, 12, 4) !== 'IHDR')
        throw new Error(tr('The image file is not a valid PNG.'));
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      return { width: view.getUint32(16), height: view.getUint32(20) };
    }

    if (type === 'image/jpeg') {
      if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8)
        throw new Error(tr('The image file is not a valid JPEG.'));
      const frameMarkers = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
      let offset = 2;
      while (offset + 4 <= bytes.length) {
        if (bytes[offset] !== 0xff) throw new Error(tr('The image file is not a valid JPEG.'));
        while (bytes[offset] === 0xff) offset++;
        const marker = bytes[offset++];
        if (marker === 0xd9 || marker === 0xda) break;
        if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
        if (offset + 2 > bytes.length) break;
        const length = (bytes[offset] << 8) | bytes[offset + 1];
        if (length < 2 || offset + length > bytes.length) throw new Error(tr('The image file is not a valid JPEG.'));
        if (frameMarkers.has(marker)) {
          if (length < 7) throw new Error(tr('The image file is not a valid JPEG.'));
          return {
            height: (bytes[offset + 3] << 8) | bytes[offset + 4],
            width: (bytes[offset + 5] << 8) | bytes[offset + 6]
          };
        }
        offset += length;
      }
      throw new Error(tr('The JPEG image has no valid dimensions.'));
    }

    if (type === 'image/webp') {
      if (bytes.length < 20 || ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WEBP')
        throw new Error(tr('The image file is not a valid WebP.'));
      const chunk = ascii(bytes, 12, 4);
      if (chunk === 'VP8X' && bytes.length >= 30) {
        return {
          width: 1 + bytes[24] + (bytes[25] << 8) + (bytes[26] << 16),
          height: 1 + bytes[27] + (bytes[28] << 8) + (bytes[29] << 16)
        };
      }
      if (chunk === 'VP8 ' && bytes.length >= 30 && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
        return {
          width: ((bytes[27] & 0x3f) << 8) | bytes[26],
          height: ((bytes[29] & 0x3f) << 8) | bytes[28]
        };
      }
      if (chunk === 'VP8L' && bytes.length >= 25 && bytes[20] === 0x2f) {
        return {
          width: 1 + ((bytes[22] & 0x3f) << 8) + bytes[21],
          height: 1 + ((bytes[24] & 0x0f) << 10) + (bytes[23] << 2) + (bytes[22] >> 6)
        };
      }
      throw new Error(tr('The WebP image has no supported dimensions.'));
    }

    throw new Error(tr('Choose a PNG, JPEG or WebP image.'));
  }

  function inspect(input, mimeHint) {
    const bytes = bytesOf(input);
    if (!bytes.length || bytes.length > MAX_BYTES)
      throw new Error(tr('Images must be at most 10 MB.'));

    let type;
    if (bytes.length >= 8 && ascii(bytes, 0, 8) === '\x89PNG\r\n\x1a\n') type = 'image/png';
    else if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8) type = 'image/jpeg';
    else if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') type = 'image/webp';
    if (!type || !TYPES.has(type)) throw new Error(tr('Choose a PNG, JPEG or WebP image.'));
    if (mimeHint && String(mimeHint).toLowerCase().split(';')[0].trim() !== type)
      throw new Error(tr('The image content does not match its file type.'));

    const size = dimensions(bytes, type);
    if (
      !Number.isSafeInteger(size.width) ||
      !Number.isSafeInteger(size.height) ||
      size.width < 1 ||
      size.height < 1 ||
      size.width > MAX_DIMENSION ||
      size.height > MAX_DIMENSION ||
      size.width * size.height > MAX_PIXELS
    )
      throw new Error(tr('Images must be no larger than 12,000 pixels on either side or 40 megapixels.'));
    return { mimeType: type, width: size.width, height: size.height, size: bytes.length };
  }

  function inspectDataURL(dataURL) {
    const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/i.exec(String(dataURL || ''));
    if (!match) throw new Error(tr('Only embedded PNG, JPEG or WebP images can be added to a whiteboard.'));
    const base64 = match[2];
    if (base64.length > Math.ceil(MAX_BYTES / 3) * 4) throw new Error(tr('Images must be at most 10 MB.'));
    let bytes;
    if (typeof Buffer !== 'undefined') bytes = new Uint8Array(Buffer.from(base64, 'base64'));
    else {
      const decoded = atob(base64);
      bytes = Uint8Array.from(decoded, (character) => character.charCodeAt(0));
    }
    return inspect(bytes, match[1]);
  }

  return { MAX_BYTES, MAX_DIMENSION, MAX_PIXELS, inspect, inspectDataURL };
});
