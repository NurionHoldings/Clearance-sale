import jpeg from 'jpeg-js';
import { MAX_CATALOG_PHOTO_BYTES, MAX_CATALOG_PHOTO_BASE64 } from '../../../js/catalog-photos.mjs';
import { OpsError } from './domain.mjs';

export const MAX_REPRESENTATIVE_PIXELS = 4_000_000;
export const MAX_REPRESENTATIVE_EDGE = 2048;
const invalid = () => new OpsError('지원하는 정상 JPEG 사진을 선택하세요.', 400);

// Reject malformed headers, oversized frames and unsupported color formats before
// decoding. This is a JPEG-only endpoint; uploaded metadata is never published.
function dimensions(data) {
  if (data.length < 10 || data[0] !== 0xff || data[1] !== 0xd8 ||
      data.at(-2) !== 0xff || data.at(-1) !== 0xd9) throw invalid();
  let offset = 2, frame;
  while (offset < data.length - 2) {
    if (data[offset++] !== 0xff) throw invalid();
    while (data[offset] === 0xff) offset++;
    const marker = data[offset++];
    if (marker === 0xda) {
      if (!frame || offset + 2 > data.length - 2) throw invalid();
      const size = data.readUInt16BE(offset);
      if (size < 6 || offset + size >= data.length - 2) throw invalid();
      return frame;
    }
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x00 ||
        (marker >= 0xd0 && marker <= 0xd7) || offset + 2 > data.length - 2) throw invalid();
    const size = data.readUInt16BE(offset), end = offset + size;
    if (size < 2 || end > data.length - 2) throw invalid();
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (frame || ![0xc0, 0xc1, 0xc2].includes(marker) || size < 8 || data[offset+2] !== 8) throw invalid();
      const height = data.readUInt16BE(offset+3), width = data.readUInt16BE(offset+5);
      const components = data[offset+7];
      if (![1,3].includes(components) || size !== 8+components*3 || width < 1 || height < 1 ||
          width > MAX_REPRESENTATIVE_EDGE || height > MAX_REPRESENTATIVE_EDGE ||
          width*height > MAX_REPRESENTATIVE_PIXELS) throw invalid();
      frame = { width, height };
    }
    offset = end;
  }
  throw invalid();
}

export function representativeJPEG(value) {
  if (typeof value !== 'string' || !value.length || value.length > MAX_CATALOG_PHOTO_BASE64 ||
      value.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new OpsError('대표 사진은 384KiB 이하 JPEG 파일이어야 합니다.', 400);
  }
  const data = Buffer.from(value, 'base64');
  if (data.length > MAX_CATALOG_PHOTO_BYTES || data.toString('base64') !== value) throw invalid();
  const expected = dimensions(data);
  try {
    // Decode actual image pixels and generate a fresh JPEG; never copy uploaded
    // APP/COM/EXIF/ICC bytes, comments, embedded data, or trailing payload.
    const decoded = jpeg.decode(data, { useTArray: true, formatAsRGBA: true,
      tolerantDecoding: false, maxResolutionInMP: 4, maxMemoryUsageInMB: 48 });
    if (decoded.width !== expected.width || decoded.height !== expected.height ||
        decoded.data.length !== expected.width*expected.height*4) throw invalid();
    for (const quality of [86, 74, 62, 48]) {
      const result = jpeg.encode({ data: decoded.data, width: expected.width, height: expected.height }, quality).data;
      if (result.length <= MAX_CATALOG_PHOTO_BYTES) {
        dimensions(result);
        return Buffer.from(result);
      }
    }
    throw new OpsError('사진의 해상도 또는 용량을 줄이세요.', 413);
  } catch (error) {
    if (error instanceof OpsError) throw error;
    throw invalid();
  }
}
