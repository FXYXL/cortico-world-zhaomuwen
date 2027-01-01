import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildMonthMemoryBook } from '../src/life/month-book.ts';
import { saveGalleryImage } from '../src/studio/imggen-store.ts';
import type { MilestoneCard } from '../src/life/types.ts';

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7Z0WQAAAAASUVORK5CYII=',
  'base64',
);

test('月度回忆册导出：聚合手记、双人纪念卡时间线与常规照片，严格过滤贴纸并转义 HTML', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cw-month-book-'));
  const savedPhoto = saveGalleryImage(dir, TINY_PNG, 'png', {
    profileId: 'p1',
    profileName: 'Krea2',
    backend: 'comfyui',
    model: 'krea2',
    prompt: 'sunlit afternoon tea <script>alert(1)</script>',
    composedPrompt: 'sunlit afternoon tea',
    characters: ['小鲸鱼'],
    outfits: ['优雅日常'],
    scene: '',
    props: [],
    keywords: {},
    refCount: 0,
    stylePreset: '水彩绘本',
    source: 'panel',
    category: 'photo',
  });
  // 手动把记录日期与时间戳固定在 2026-12-05，并造一张需被过滤掉的 chibi 贴纸
  const fixedTs = Date.parse('2026-12-05T08:00:00Z');
  const photoRec = { ...savedPhoto.record, date: '2026-12-05', createdAt: fixedTs };
  const chibiRec = {
    ...saveGalleryImage(dir, TINY_PNG, 'png', {
      profileId: 'p1',
      profileName: 'Krea2',
      backend: 'comfyui',
      model: 'krea2',
      prompt: 'chibi sticker should be excluded',
      composedPrompt: 'chibi',
      characters: ['小鲸鱼'],
      outfits: [],
      scene: '',
      props: [],
      keywords: {},
      refCount: 0,
      source: 'panel',
      category: 'chibi',
    }).record,
    date: '2026-12-05',
    createdAt: fixedTs,
  };

  const milestones: MilestoneCard[] = [
    {
      id: 'ms-1',
      date: '2025-12-08',
      title: '初遇纪念日',
      kind: 'anniversary',
      repeatYearly: true,
      theme: 'rose',
      userNote: '第一句寄语',
      userUpdatedAt: '2026-12-08T01:00:00Z',
      companionNote: '她的第一句回应',
      companionMood: '开心',
      companionUpdatedAt: '2026-12-08T02:00:00Z',
      entries: [
        { id: 'e2', author: 'user', text: '晚上又补了一句', createdAt: '2026-12-08T12:00:00Z' },
      ],
      author: 'both',
      coverGalleryId: photoRec.id,
      createdAt: '2026-12-08T01:00:00Z',
      updatedAt: '2026-12-08T12:00:00Z',
    },
  ];

  const journal = [
    { ts: '2026-12-05T08:30:00Z', kind: '日常', text: '今天下午一起喝了热可可。' },
    { ts: '2026-11-20T08:30:00Z', kind: '日常', text: '上个月的手记不应混进来。' },
  ];

  const md = buildMonthMemoryBook({
    dataDir: dir,
    month: '2026-12',
    tz: 'Asia/Shanghai',
    format: 'markdown',
    petName: '小雪',
    userName: '阿暖',
    journal,
    milestones,
    gallery: [photoRec, chibiRec],
  });
  assert.equal(md.filename, 'zhaomuwen-memories-2026-12.md');
  assert.equal(md.stats.journalCount, 1);
  assert.equal(md.stats.milestoneCount, 1);
  assert.equal(md.stats.photoCount, 1);
  assert.match(md.content, /初遇纪念日/);
  assert.match(md.content, /水彩绘本/);
  assert.doesNotMatch(md.content, /chibi sticker should be excluded/);
  assert.doesNotMatch(md.content, /上个月的手记/);
  // 验证纪念卡片双人留言严格按时间正序出现
  assert.ok(md.content.indexOf('第一句寄语') < md.content.indexOf('她的第一句回应'));
  assert.ok(md.content.indexOf('她的第一句回应') < md.content.indexOf('晚上又补了一句'));

  const html = buildMonthMemoryBook({
    dataDir: dir,
    month: '2026-12',
    tz: 'Asia/Shanghai',
    format: 'html',
    petName: '小雪',
    userName: '阿暖',
    journal,
    milestones,
    gallery: [photoRec, chibiRec],
    includeImages: true,
  });
  assert.equal(html.filename, 'zhaomuwen-memories-2026-12.html');
  assert.equal(html.stats.embeddedImageCount, 1);
  assert.match(html.content, /data:image\/png;base64,/);
  assert.match(html.content, /class="zoomable-img"/);
  assert.match(html.content, /id="cw-lb"/);
  assert.doesNotMatch(html.content, /<script>alert\(1\)<\/script>/);
  assert.match(html.content, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);

  // 延迟分批装订模式：返回占位符与 pendingImageIds，不把图片塞进单次 RPC
  const deferred = buildMonthMemoryBook({
    dataDir: dir,
    month: '2026-12',
    tz: 'Asia/Shanghai',
    format: 'html',
    petName: '小雪',
    userName: '阿暖',
    journal,
    milestones,
    gallery: [photoRec, chibiRec],
    includeImages: true,
    deferImages: true,
  });
  assert.deepEqual(deferred.pendingImageIds, [photoRec.id]);
  assert.match(deferred.content, new RegExp(`__CW_BOOK_IMG_${photoRec.id}__`));
});
