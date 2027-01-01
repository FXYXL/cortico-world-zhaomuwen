import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import type { BlobInput } from 'cortico/core/types.ts';
import { readGalleryRecords, resolveGalleryImagePath, readImggenSettings, saveGalleryImage } from '../studio/imggen-store.ts';
import type { Pairing } from './pairing.ts';
import { attachment } from './protocol.ts';
import { MAX_MEDIA_BYTES, MAX_ORIGINAL_BYTES, type PublicMessage, type ImageConfig, type NeighborhoodImageInput, type PublicImageAttachment } from './shared-types.ts';
import { uuid } from './store.ts';

const pngMagic = Buffer.from('89504e470d0a1a0a', 'hex');
const maxSource = 32 * 1024 * 1024;
const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const invalid = () => new Error('请使用完整的 PNG 或 JPEG 图片');

function mediaId(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) throw new Error('邻里图片编号无效');
  return value;
}

function pixels(width: number, height: number) {
  if (!width || !height || width * height > 64_000_000 || Math.max(width, height) > 32768) throw invalid();
  return { width, height };
}

function stripPng(bytes: Buffer) {
  const chunks: Buffer[] = [pngMagic];
  let dimensions, data = false;
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    const end = offset + 12 + length;
    const tag = bytes.toString('latin1', offset + 4, offset + 8);
    if (end > bytes.length || (!dimensions && tag !== 'IHDR')) throw invalid();
    if (tag === 'IHDR') {
      if (dimensions || length !== 13) throw invalid();
      dimensions = pixels(bytes.readUInt32BE(offset + 8), bytes.readUInt32BE(offset + 12));
    }
    if (tag === 'IDAT' && length) data = true;
    if (['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND'].includes(tag)) chunks.push(bytes.subarray(offset, end));
    if (tag === 'IEND') {
      if (!data || length || !dimensions) throw invalid();
      return { bytes: Buffer.concat(chunks), mime: 'image/png' as const, ...dimensions };
    }
    offset = end;
  }
  throw invalid();
}

// 每个扫描段都重新寻找标记，兼容渐进式 JPEG，丢弃尾随数据和所有应用、注释段。
function stripJpeg(bytes: Buffer) {
  const chunks = [bytes.subarray(0, 2)];
  let dimensions, scan = false;
  let pos = 2;
  while (pos < bytes.length) {
    if (bytes[pos++] !== 255) throw invalid();
    while (bytes[pos] === 255) pos++;
    const marker = bytes[pos++];
    const start = pos - 2;
    if (marker === 0xd9) {
      if (!dimensions || !scan) throw invalid();
      chunks.push(bytes.subarray(start, pos));
      return { bytes: Buffer.concat(chunks), mime: 'image/jpeg' as const, ...dimensions };
    }
    if (pos + 2 > bytes.length || marker < 0xc0 || (marker >= 0xd0 && marker <= 0xd8)) throw invalid();
    const length = bytes.readUInt16BE(pos);
    if (length < 2 || pos + length > bytes.length) throw invalid();
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
      if (length < 8 || dimensions) throw invalid();
      dimensions = pixels(bytes.readUInt16BE(pos + 5), bytes.readUInt16BE(pos + 3));
    }
    pos += length;
    if (marker === 0xda) {
      if (!dimensions) throw invalid();
      scan = true;
      while (pos < bytes.length) {
        if (bytes[pos] !== 255) pos++;
        else if (bytes[pos + 1] === 0 || (bytes[pos + 1] >= 0xd0 && bytes[pos + 1] <= 0xd7)) pos += 2;
        else break;
      }
    }
    if (marker < 0xe0) chunks.push(bytes.subarray(start, pos));
  }
  throw invalid();
}

export function stripMetadata(bytes: Buffer) {
  if (bytes.length > maxSource) throw new Error('原图不能超过 32 MiB');
  if (bytes.subarray(0, 8).equals(pngMagic)) return stripPng(bytes);
  if (bytes[0] === 255 && bytes[1] === 216) return stripJpeg(bytes);
  throw invalid();
}

// 图片经标准输入输出流传递，脚本固定，尺寸和质量仅从环境变量读取。
const redraw = String.raw`
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing
$inputStream = New-Object IO.MemoryStream
[Console]::OpenStandardInput().CopyTo($inputStream)
$inputStream.Position = 0
$image = [Drawing.Image]::FromStream($inputStream)
$ratio = [Math]::Min(1.0, [double]$env:NB_SIDE / [Math]::Max($image.Width, $image.Height))
$w = [Math]::Max(1, [int]($image.Width * $ratio))
$h = [Math]::Max(1, [int]($image.Height * $ratio))
$bitmap = New-Object Drawing.Bitmap($w, $h)
$graphics = [Drawing.Graphics]::FromImage($bitmap)
$graphics.Clear([Drawing.Color]::White)
$graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$graphics.DrawImage($image, 0, 0, $w, $h)
$graphics.Dispose()
$codec = [Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq "image/jpeg" }
$params = New-Object Drawing.Imaging.EncoderParameters(1)
$params.Param[0] = New-Object Drawing.Imaging.EncoderParameter([Drawing.Imaging.Encoder]::Quality, [long]$env:NB_QUALITY)
$outputStream = New-Object IO.MemoryStream
$bitmap.Save($outputStream, $codec, $params)
$outputStream.WriteTo([Console]::OpenStandardOutput())
`;

export function cleanImage(bytes: Buffer, maxSide: number, quality: number) {
  let clean = stripMetadata(bytes);
  if (process.platform === 'win32') {
    const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', redraw], {
      windowsHide: true, timeout: 8000, maxBuffer: 8 * 1024 * 1024, input: clean.bytes,
      env: { ...process.env, NB_SIDE: String(maxSide), NB_QUALITY: String(quality) },
    });
    if (result.status === 0 && result.stdout?.length) {
      try {
        const jpeg = stripMetadata(result.stdout);
        if (jpeg.mime === 'image/jpeg' && Math.max(jpeg.width, jpeg.height) <= maxSide) clean = jpeg;
      } catch {
        // 图形组件输出异常时，只使用已剥离元数据的像素流。
      }
    }
  }
  if (clean.bytes.length > MAX_MEDIA_BYTES) throw new Error('脱敏后单张图片超过 2.5 MiB，请缩小后重试');
  return clean;
}

function upload(data: string) {
  if (typeof data !== 'string' || data.length > 4 * Math.ceil(maxSource / 3) + 32
    || !/^data:image\/(?:png|jpeg|jpg);base64,[A-Za-z0-9+/]+={0,2}$/.test(data)) throw invalid();
  return Buffer.from(data.slice(data.indexOf(',') + 1), 'base64');
}

type CleanImage = ReturnType<typeof stripMetadata>;

type Source = { galleryId: string; digest: string };
type Received = { peer: string; name: string; mediaId: string; roomId: string; original: boolean; caption?: string };

export class NeighborhoodMedia {
  private pairing: Pairing;

  constructor(pairing: Pairing) {
    this.pairing = pairing;
  }

  private get local() { return this.pairing.store.local; }

  gallery() {
    return readGalleryRecords(dirname(this.local.root)).filter(row => !row.category || row.category === 'photo')
      .sort((a, b) => b.createdAt - a.createdAt).map(({ id, createdAt }) => ({ id, createdAt }));
  }

  /** 按相册编号或文件名查找本机常规照片，绝不开放立绘/贴纸/任意磁盘路径。 */
  resolveGalleryId(ref: string): string {
    const key = ref.trim();
    if (!key || /[\\/]/.test(key) || key.includes('..')) {
      throw new Error('请填写本机相册常规照片的 galleryId 或文件名（不含路径）。');
    }
    const dir = dirname(this.local.root);
    const photos = readGalleryRecords(dir).filter(row => !row.category || row.category === 'photo');
    const matched = photos.find(row => row.id === key || row.filename === key);
    if (!matched) throw new Error('未在本机相册找到该常规照片，请核对文件名或 galleryId。');
    return matched.id;
  }

  localPhotos(ids: string[], previous: string[] = []) {
    if (!Array.isArray(ids) || ids.length > 100) throw new Error('每篇最多补贴 100 张相册照片');
    const allowed = new Set([...previous, ...this.gallery().map(row => row.id)]);
    if (ids.some(id => typeof id !== 'string' || !allowed.has(id))) throw new Error('请选择本机相册里的常规照片');
    return [...new Set(ids)];
  }

  private original(input: NeighborhoodImageInput) {
    if (input.kind === 'upload') return upload(input.dataUrl);
    if (input.kind !== 'gallery') throw invalid();
    const dir = dirname(this.local.root);
    const photo = readGalleryRecords(dir).find(row => row.id === input.galleryId && (!row.category || row.category === 'photo'));
    const file = photo && resolveGalleryImagePath(dir, photo);
    if (!file || statSync(file).size > maxSource) throw new Error('相册照片已失效或超过 32 MiB');
    return readFileSync(file);
  }

  prepare(inputs: NeighborhoodImageInput[] | undefined, config: ImageConfig) {
    if (inputs === undefined) return;
    if (!Array.isArray(inputs) || inputs.length > config.maxImagesPerMessage) {
      throw new Error('每条消息最多附 ' + config.maxImagesPerMessage + ' 张图');
    }
    return Array.from(inputs, item => {
      const bytes = this.original(item);
      const image = this.add(bytes, config, item.caption);
      if (item.kind === 'gallery') {
        const source = { galleryId: item.galleryId, digest: digest(bytes) };
        this.local.write('sources/' + image.mediaId + '.json', source);
        if (bytes.length <= MAX_ORIGINAL_BYTES) {
          image.canFetchOriginal = true;
          image.sourcePeerId = this.pairing.store.identity.peerId;
        }
      }
      return image;
    });
  }

  source(id: string) {
    return this.local.read<Source | null>('sources/' + mediaId(id) + '.json', null);
  }

  private sentKey(peer: string, id: string) {
    return 'sent/' + uuid(this.pairing.binding(peer).channelId) + '/' + mediaId(id) + '.json';
  }

  authorize(peer: string, image: PublicImageAttachment) {
    if (!image.canFetchOriginal || image.sourcePeerId !== this.pairing.store.identity.peerId) return;
    const source = this.source(image.mediaId);
    if (source) this.local.write(this.sentKey(peer, image.mediaId), source);
  }

  private originalPath(peer: string, requestId: string) {
    return 'blobs/' + uuid(this.pairing.binding(peer).channelId) + '/original-' + uuid(requestId) + '.bin';
  }

  provide(peer: string, id: string, requestId: string) {
    const perm = this.pairing.get(peer);
    if (perm.muted || !perm.lounge) return;
    const source = this.local.read<Source | null>(this.sentKey(peer, id), null);
    if (!source) return;
    const bytes = this.original({ kind: 'gallery', galleryId: source.galleryId });
    if (bytes.length > MAX_ORIGINAL_BYTES || digest(bytes) !== source.digest) return;
    // 保留原始分辨率与编码，移除定位、工作流等私有元数据。
    const clean = stripMetadata(bytes).bytes;
    const hash = digest(clean);
    this.pairing.store.shared.writeBytes(this.originalPath(peer, requestId), this.pairing.sealMedia(peer, hash, clean, true));
    return hash;
  }

  fetch(peer: string, requestId: string, hash: string) {
    const path = this.originalPath(peer, requestId);
    const shared = this.pairing.store.shared;
    const cipher = shared.readBytes(path, MAX_ORIGINAL_BYTES + 28);
    const bytes = this.pairing.openMedia(peer, mediaId(hash), cipher, true);
    const clean = stripMetadata(bytes);
    if (!clean.bytes.equals(bytes)) throw invalid();
    shared.remove(path);
    return clean;
  }

  remember(roomId: string, message: PublicMessage, name?: string) {
    const peer = message.ownerPeerId ?? message.authorId;
    if (peer === this.pairing.store.identity.peerId || !message.images?.length) return;
    const rows = this.local.read<Received[]>('received-images.json', []);
    for (const image of message.images) {
      const row = { roomId, mediaId: image.mediaId, peer, name: name || message.authorName || '伙伴',
        original: image.canFetchOriginal === true && image.sourcePeerId === peer, caption: image.caption };
      this.local.write('received/' + uuid(roomId) + '/' + mediaId(image.mediaId) + '.json', row);
      this.local.write('received/all/' + image.mediaId + '.json', row);
      rows.unshift(row);
    }
    this.local.write('received-images.json', rows.slice(0, 128));
  }

  received(value?: string, roomId?: string) {
    if (roomId) uuid(roomId);
    const row = value ? this.local.read<Received | null>('received/' + (roomId ?? 'all') + '/' + mediaId(value) + '.json', null)
      : this.local.read<Received[]>('received-images.json', []).find(item => !roomId || item.roomId === roomId);
    if (!row) throw new Error('没有找到收到的邻里图片。');
    return row;
  }

  saved(id: string) {
    const dir = dirname(this.local.root);
    const record = readGalleryRecords(dir).find(r => r.category === 'neighborhood' && r.neighborhoodMediaId === id);
    if (record && resolveGalleryImagePath(dir, record)) return {
      ok: true as const, original: record.original === true, alreadySaved: true, galleryId: record.id, note: '这张图片已在「邻里珍藏」。',
    };
  }

  collectPhoto(row: Received, caption?: string, full?: CleanImage) {
    const existing = this.saved(row.mediaId);
    if (existing) return existing;
    const dir = dirname(this.local.root);
    const { bytes, mime } = full ?? stripMetadata(this.read(row.mediaId));
    const prompt = (caption || row.caption || '来自' + row.name).slice(0, 160);
    const { record } = saveGalleryImage(dir, bytes, mime === 'image/png' ? 'png' : 'jpg', {
      category: 'neighborhood', neighborhoodMediaId: row.mediaId, sourcePeerName: row.name, original: !!full,
      profileId: 'neighborhood', profileName: '邻里珍藏', backend: 'local', model: '', source: 'panel',
      prompt, composedPrompt: prompt, scene: '来自' + row.name, characters: [], outfits: [], props: [], keywords: {}, refCount: 0,
    }, readImggenSettings(dir).galleryDir);
    return { ok: true as const, original: !!full, galleryId: record.id,
      note: full ? '原图已收录到「邻里珍藏」。' : '原图暂不可用，已将清晰缓存图收录到「邻里珍藏」。' };
  }

  add(bytes: Buffer, config: ImageConfig, caption?: string) {
    const clean = cleanImage(bytes, config.displayMaxSide, config.displayQuality);
    return this.save(clean, caption);
  }

  private save({ bytes, ...info }: CleanImage, caption?: string) {
    const id = digest(bytes);
    const image = attachment({ mediaId: id, sha256: id, size: bytes.length, ...info, caption });
    this.local.writeBytes('media/' + id + '.bin', bytes);
    this.local.write('media/' + id + '.json', { ...info, size: bytes.length, at: Date.now() });
    return image;
  }

  private read(value: unknown) {
    const id = mediaId(value);
    const bytes = this.local.readBytes('media/' + id + '.bin', MAX_MEDIA_BYTES);
    if (digest(bytes) !== id) throw new Error('邻里图片已损坏');
    return bytes;
  }

  has(id: string) {
    try {
      this.read(id);
      return true;
    } catch {
      return false;
    }
  }

  dataUrl(value: unknown) {
    const { mime, bytes } = stripMetadata(this.read(value));
    return { dataUrl: 'data:' + mime + ';base64,' + bytes.toString('base64') };
  }

  vision(image: PublicImageAttachment, config: ImageConfig): BlobInput {
    const { bytes, mime } = cleanImage(this.read(image.mediaId), config.visionMaxSide, config.visionQuality);
    return { bytes, mime, name: 'neighborhood.' + (mime === 'image/png' ? 'png' : 'jpg'), fallbackText: '[邻里图片]' };
  }

  private path(peer: string, sha256: string) {
    return 'blobs/' + uuid(this.pairing.binding(peer).channelId) + '/img-' + mediaId(sha256) + '.bin';
  }

  share(peer: string, images?: PublicImageAttachment[]) {
    for (const image of images ?? []) {
      const { sha256 } = attachment(image);
      const bytes = this.read(sha256);
      this.pairing.store.shared.writeBytes(this.path(peer, sha256), this.pairing.sealMedia(peer, sha256, bytes));
    }
  }

  receive(peer: string, images?: PublicImageAttachment[]) {
    for (const image of images ?? []) {
      const { sha256, size, mime, width, height } = attachment(image);
      const cipher = this.pairing.store.shared.readBytes(this.path(peer, sha256), MAX_MEDIA_BYTES + 28);
      const bytes = this.pairing.openMedia(peer, sha256, cipher);
      const clean = stripMetadata(bytes);
      if (size !== bytes.length || mime !== clean.mime || !bytes.equals(clean.bytes)
        || (width !== undefined && width !== clean.width) || (height !== undefined && height !== clean.height)) {
        throw new Error('邻里图片不符合声明或未脱敏');
      }
      this.save(clean);
    }
  }

  private reclaimable(id: string, referenced: ReadonlySet<string>, before: number) {
    if (referenced.has(id)) return false;
    const { at } = this.local.read('media/' + id + '.json', { at: Infinity });
    return Number.isFinite(at) && at < before;
  }

  /** 统计本机邻里媒体缓存与共享中转加密图片占用，便于用户按需安全清理。 */
  stats(referenced: ReadonlySet<string>) {
    const before = Date.now() - 60_000;
    let localCount = 0, localBytes = 0, reclaimableCount = 0, reclaimableBytes = 0;
    for (const file of this.local.list('media')) {
      if (!/^[a-f0-9]{64}\.bin$/.test(file)) continue;
      const id = file.slice(0, -4);
      const st = this.local.stat('media/' + file);
      if (!st) continue;
      localCount++;
      localBytes += st.size;
      if (this.reclaimable(id, referenced, before)) {
        reclaimableCount++;
        reclaimableBytes += st.size;
      }
    }
    let sharedCount = 0, sharedBytes = 0;
    for (const { channelId } of this.pairing.list()) {
      const dir = 'blobs/' + uuid(channelId);
      for (const file of this.pairing.store.shared.list(dir)) {
        if (!/^img-[a-f0-9]{64}\.bin$/.test(file)) continue;
        const st = this.pairing.store.shared.stat(dir + '/' + file);
        if (!st) continue;
        sharedCount++;
        sharedBytes += st.size;
      }
    }
    return { localCount, localBytes, reclaimableCount, reclaimableBytes, sharedCount, sharedBytes };
  }

  /** 安全清理未引用且早于截止时间的本机邻里图，并可选清理陈旧共享中转密文副本。 */
  collectDetailed(
    referenced: ReadonlySet<string>,
    before = Date.now() - 30 * 86400_000,
    opts: { cleanShared?: boolean; sharedBefore?: number } = {},
  ) {
    let localRemoved = 0, localFreedBytes = 0, sharedRemoved = 0, sharedFreedBytes = 0;
    for (const file of this.local.list('media')) {
      if (!/^[a-f0-9]{64}\.json$/.test(file)) continue;
      const id = file.slice(0, -5);
      if (this.reclaimable(id, referenced, before)) {
        const binStat = this.local.stat('media/' + id + '.bin');
        if (binStat) {
          localFreedBytes += binStat.size;
          localRemoved++;
        }
        this.local.remove('media/' + id + '.bin');
        this.local.remove('media/' + file);
      }
    }
    if (opts.cleanShared === true) {
      const sharedCutoff = Math.min(opts.sharedBefore ?? Infinity, Date.now() - 30 * 86400_000);
      for (const { channelId } of this.pairing.list()) {
        const dir = 'blobs/' + uuid(channelId);
        for (const file of this.pairing.store.shared.list(dir)) {
          const match = /^img-([a-f0-9]{64})\.bin$/.exec(file);
          if (!match) continue;
          const id = match[1];
          if (referenced.has(id)) continue;
          const key = dir + '/' + file;
          const st = this.pairing.store.shared.stat(key);
          if (st && st.mtimeMs < sharedCutoff) {
            this.pairing.store.shared.remove(key);
            sharedRemoved++;
            sharedFreedBytes += st.size;
          }
        }
      }
    }
    return { localRemoved, localFreedBytes, sharedRemoved, sharedFreedBytes };
  }

  collect(referenced: ReadonlySet<string>, before = Date.now() - 30 * 86400_000) {
    return this.collectDetailed(referenced, before).localRemoved;
  }
}
