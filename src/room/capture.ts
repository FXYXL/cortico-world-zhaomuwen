import { crc32 } from 'node:zlib';
import { readImggenSettings, saveGalleryImage } from '../studio/imggen-store.ts';

const prefix = 'data:image/png;base64,';
const limit = 12 * 1024 * 1024;

// 在解码前限制体积，再检查画布尺寸、数据块边界与校验和，拒绝截断图和伪装的文件。
function readCapture(value: unknown) {
  const invalid = new Error('请提供完整的 PNG 盲盒照片');
  if (typeof value !== 'string' || !value.startsWith(prefix)) throw invalid;
  if (value.length > prefix.length + limit * 4 / 3) throw new Error('盲盒照片不能超过 12 MB');
  const encoded = value.slice(prefix.length);
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.length < 57 || bytes.toString('base64') !== encoded ||
    bytes.toString('hex', 0, 16) !== '89504e470d0a1a0a0000000d49484452') throw invalid;
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
  if (!width || !height || width > 8192 || height > 8192 || width * height > 16777216) throw invalid;
  let image = false;
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    const end = offset + 8 + length;
    if (end + 4 > bytes.length || crc32(bytes.subarray(offset + 4, end)) !== bytes.readUInt32BE(end)) throw invalid;
    const type = bytes.toString('latin1', offset + 4, offset + 8);
    if (type === 'IDAT' && length) image = true;
    if (type === 'IEND') {
      if (image && !length && end + 4 === bytes.length) return bytes;
      throw invalid;
    }
    offset = end + 4;
  }
  throw invalid;
}

export function captureRoomGallery(dataDir: string, payload: unknown, fallbackCaption: string) {
  const input = (payload ?? {}) as Record<string, unknown>;
  const roomName = typeof input.roomName === 'string' ? input.roomName.trim().slice(0, 80) : '';
  if (!roomName) throw new Error('请指定拍照的房间');
  const bytes = readCapture(input.dataUrl);
  const caption = typeof input.caption === 'string' && input.caption.trim().slice(0, 200);
  const prompt = '「' + roomName + '」 · ' + (caption || fallbackCaption);
  const { record } = saveGalleryImage(dataDir, bytes, 'png', {
    profileId: 'room-capture', profileName: '3D 盲盒拍立得', backend: 'local', model: '',
    source: 'panel', category: 'photo', prompt, composedPrompt: prompt, scene: roomName,
    characters: [], outfits: [], props: [], keywords: {}, refCount: 0,
  }, readImggenSettings(dataDir).galleryDir);
  return { ok: true, record };
}
