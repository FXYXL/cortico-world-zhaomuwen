/**
 * 模块联动与记忆健康体检单元测试：
 * 覆盖日历相册联动、纪念卡片封面、相册一键收录进素材库、附加相册多图参考与只读记忆体检引擎。
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { buildCalendarDayDetail, buildCalendarMonth } from '../src/life/calendar.ts';
import { readMilestones, upsertMilestone } from '../src/life/milestones.ts';
import { analyzeMemoryHealth } from '../src/memory-health.ts';
import type { MemoryRecord } from '../src/memory-store.ts';
import { collectGalleryToLibrary, previewStudioDrawPrompt } from '../src/studio/imggen-service.ts';
import { saveGalleryImage } from '../src/studio/imggen-store.ts';
import { scanStudioLibrary } from '../src/studio/library.ts';

/** 两张不同像素的 1x1 合法 PNG 字节，用于测试落盘、去重与文件头校验。 */
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=',
  'base64',
);
const TINY_PNG_2 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

function makeTempDir(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

test('日历按月/按日聚合当日生图相册，纪念卡片支持持久化与清除 coverGalleryId', () => {
  const dir = makeTempDir('cw-cal-gallery-');
  try {
    const saved = saveGalleryImage(dir, TINY_PNG, 'png', {
      profileId: 'local-qwen',
      profileName: '本地 Qwen',
      backend: 'comfyui',
      model: 'qwen',
      prompt: '阳台上喝热可可的猫猫',
      composedPrompt: '阳台上喝热可可的猫猫',
      characters: ['gemini猫猫'],
      outfits: ['软糯针织衫'],
      scene: '傍晚阳台',
      props: [],
      keywords: {},
      refCount: 1,
      source: 'panel',
    });

    const today = saved.record.date;
    const month = buildCalendarMonth(today.slice(0, 7), {
      dataDir: dir,
      tz: 'Asia/Shanghai',
      today,
      records: [],
      journal: [],
      todos: [],
      holidays: {},
      gallery: [saved.record],
    });
    const todayCell = month.days.find((d) => d.date === today);
    assert.ok(todayCell);
    assert.equal(todayCell.galleryCount, 1);

    const card = upsertMilestone(dir, {
      date: today,
      title: '傍晚阳台热可可',
      kind: 'moment',
      userNote: '很暖的一天',
      coverGalleryId: saved.record.id,
    });
    assert.equal(card.coverGalleryId, saved.record.id);

    const detail = buildCalendarDayDetail(today, {
      dataDir: dir,
      tz: 'Asia/Shanghai',
      today,
      records: [],
      journal: [],
      todos: [],
      holidays: {},
      gallery: [saved.record],
    });
    assert.equal(detail.gallery.length, 1);
    assert.equal(detail.gallery[0].id, saved.record.id);
    assert.equal(detail.milestones[0].coverGalleryId, saved.record.id);

    // 清空封面
    const cleared = upsertMilestone(dir, { id: card.id, coverGalleryId: '' });
    assert.equal(cleared.coverGalleryId, undefined);
    assert.equal(readMilestones(dir)[0].coverGalleryId, undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('相册照片可一键新建并追加收录进衣柜/素材库，且预览拼词可附加相册参考图', () => {
  const dir = makeTempDir('cw-studio-collect-');
  try {
    const img1 = saveGalleryImage(dir, TINY_PNG, 'png', {
      profileId: 'cloud-1',
      profileName: '云端',
      backend: 'cloud',
      model: 'test',
      prompt: '浅蓝星海连衣裙，裙摆带四角星刺绣',
      composedPrompt: '浅蓝星海连衣裙',
      characters: [],
      outfits: ['星海连衣裙'],
      scene: '',
      props: [],
      keywords: {},
      refCount: 0,
      source: 'panel',
    });
    const img2 = saveGalleryImage(dir, TINY_PNG_2, 'png', {
      profileId: 'cloud-1',
      profileName: '云端',
      backend: 'cloud',
      model: 'test',
      prompt: '同一条裙子的背面视角',
      composedPrompt: '背面视角',
      characters: [],
      outfits: [],
      scene: '',
      props: [],
      keywords: {},
      refCount: 0,
      source: 'panel',
    });

    // 1. 新建条目收录进衣柜
    const first = collectGalleryToLibrary(dir, {
      galleryId: img1.record.id,
      category: 'outfits',
      newName: '星海连衣裙',
      setAsCover: true,
    });
    assert.equal(first.created, true);
    assert.equal(first.entry.name, '星海连衣裙');
    assert.equal(first.entry.images.length, 1);

    // 2. 追加到已有条目
    const second = collectGalleryToLibrary(dir, {
      galleryId: img2.record.id,
      category: 'outfits',
      targetId: first.entry.id,
      setAsCover: false,
    });
    assert.equal(second.created, false);
    assert.equal(second.entry.images.length, 2);

    const snap = scanStudioLibrary(dir);
    assert.equal(snap.byCategory.outfits.length, 1);

    // 3. 预览拼词附加相册参考图（自动去重）
    const preview = previewStudioDrawPrompt(dir, {
      prompt: '在海边散步',
      extraRefGalleryIds: [img1.record.id, img1.record.id, img2.record.id],
    });
    const galleryRefs = preview.refs.filter((r) => r.category === 'gallery');
    assert.equal(galleryRefs.length, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('记忆健康体检准确检出重复对、逾期/久挂约定、淡忘高价值回忆与休眠低权碎片', () => {
  const now = Date.parse('2026-12-08T02:00:00Z');
  const daysAgo = (d: number) => new Date(now - d * 86_400_000).toISOString();

  const makeRec = (partial: Partial<MemoryRecord> & { id: string; kind: MemoryRecord['kind']; text: string }): MemoryRecord => ({
    id: partial.id,
    kind: partial.kind,
    ts: partial.ts ?? daysAgo(1),
    text: partial.text,
    scope: 'direct:owner',
    importance: partial.importance ?? 0.6,
    confidence: 0.9,
    source: 'chat',
    tags: partial.tags ?? [],
    archived: partial.archived ?? false,
    reviewStatus: 'approved',
    useCount: partial.useCount ?? 0,
    details: partial.details,
    updatedAt: partial.updatedAt,
  });

  const records: MemoryRecord[] = [
    // 一对高度相似的经历
    makeRec({
      id: 'dup-old',
      kind: 'episode',
      ts: daysAgo(5),
      text: '今天和老大一起调通了本地 Qwen-Image 重绘速度，从超时优化到三十多秒',
      importance: 0.7,
    }),
    makeRec({
      id: 'dup-new',
      kind: 'episode',
      ts: daysAgo(1),
      text: '今天和老大一起调通了本地 Qwen-Image 重绘速度，从超时优化到三十多秒非常顺利',
      importance: 0.75,
    }),
    // 一条逾期约定
    makeRec({
      id: 'th-overdue',
      kind: 'thread',
      ts: daysAgo(10),
      text: '周末一起去买热乎乎的烤红薯',
      details: { status: 'open', what: '买烤红薯', due: '2026-12-01' },
    }),
    // 一条久挂未更新约定
    makeRec({
      id: 'th-stagnant',
      kind: 'thread',
      ts: daysAgo(20),
      text: '有空一起整理老照片',
      details: { status: 'open', what: '整理老照片' },
    }),
    // 一条正在淡忘的高价值回忆（未锁定）
    makeRec({
      id: 'fade-high',
      kind: 'episode',
      ts: daysAgo(40),
      text: '第一次一起通宵搭出朝暮温工作台，凌晨看着灯亮起来很感动',
      importance: 0.85,
      useCount: 0,
    }),
    // 一条已锁定的老回忆（绝不应出现在淡忘或碎片中）
    makeRec({
      id: 'pinned-old',
      kind: 'episode',
      ts: daysAgo(90),
      text: '我们挑定的四角星发饰设定',
      importance: 0.9,
      details: { pinned: true },
    }),
    // 一条超过 30 天、低权无感受碎片
    makeRec({
      id: 'frag-low',
      kind: 'episode',
      ts: daysAgo(45),
      text: '随手瞄了一眼窗外飘过一片云',
      importance: 0.2,
      useCount: 0,
    }),
  ];

  const report = analyzeMemoryHealth(records, { now, tz: 'Asia/Shanghai' });
  assert.equal(report.duplicates.length, 1);
  assert.equal(report.duplicates[0].newer.id, 'dup-new');
  assert.equal(report.duplicates[0].older.id, 'dup-old');

  assert.equal(report.staleThreads.length, 2);
  assert.equal(report.staleThreads[0].id, 'th-overdue');
  assert.equal(report.staleThreads[0].reason, 'overdue');
  assert.equal(report.staleThreads[1].id, 'th-stagnant');
  assert.equal(report.staleThreads[1].reason, 'stagnant');

  assert.ok(report.fadingImportant.some((item) => item.id === 'fade-high'));
  assert.ok(!report.fadingImportant.some((item) => item.id === 'pinned-old'));

  assert.equal(report.lowValueFragments.length, 1);
  assert.equal(report.lowValueFragments[0].id, 'frag-low');

  assert.ok(report.score >= 40 && report.score < 100);
});
