import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { companionDefaults } from '../src/config.ts';
import { readCapabilities, writeCapabilities, writeDayPlan } from '../src/life/store.ts';
import { buildPlanInvitationText, buildSegmentMomentText } from '../src/life/planner.ts';
import {
  addStudioEntryImage,
  findStudioEntry,
  readStudioImageDataUrl,
  removeStudioEntry,
  removeStudioEntryImage,
  resolveRecommendedOutfit,
  scanStudioLibrary,
  setStudioEntryCover,
  upsertStudioEntry,
} from '../src/studio/library.ts';
import {
  handleWardrobeTool,
  readWardrobeState,
  syncWardrobeFromScheduleSegment,
  wearOutfit,
} from '../src/studio/wardrobe.ts';
import { CompanionWorld } from '../src/world.ts';

/** 合法的 1x1 像素透明 PNG 字节，供图片上传与魔数校验测试使用。 */
const TINY_PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const TINY_PNG_DATA_URL = `data:image/png;base64,${TINY_PNG_B64}`;

function makeTempDir(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

test('共享素材库：增删改、封面显式指定、散图兼容、回收站与情境穿搭推荐', () => {
  const dir = makeTempDir('cw-studio-lib-');
  try {
    // 1. 新建服饰条目并上传两张参考图，切换封面
    const outfit = upsertStudioEntry(dir, {
      category: 'outfits',
      name: '星蓝日常裙',
      aliases: ['星蓝裙', '常服'],
      seasons: ['春', '秋'],
      occasions: ['外出', '约会'],
      desc: '蓝紫色层叠连衣裙，带白色褶边袖与虹彩四角星挂饰',
      loras: {
        illustrious: { file: 'star_dress_il.safetensors', strength: 0.75, trigger: 'star_dress' },
      },
    });
    assert.equal(outfit.name, '星蓝日常裙');
    assert.deepEqual(outfit.seasons, ['春', '秋']);
    assert.equal(outfit.loras.illustrious?.file, 'star_dress_il.safetensors');

    const img1 = addStudioEntryImage(dir, 'outfits', outfit.id, {
      dataUrl: TINY_PNG_DATA_URL,
      filename: '背面.png',
      setAsCover: true,
    });
    const img2 = addStudioEntryImage(dir, 'outfits', outfit.id, {
      dataUrl: TINY_PNG_DATA_URL,
      filename: '正面.png',
    });
    assert.equal(img1.entry.cover, '背面.png');
    assert.equal(img2.entry.images.length, 2);

    const updatedCover = setStudioEntryCover(dir, 'outfits', outfit.id, '正面.png');
    assert.equal(updatedCover.cover, '正面.png');
    assert.equal(updatedCover.images[0], '正面.png');

    const preview = readStudioImageDataUrl(dir, 'outfits', outfit.id);
    assert.equal(preview.ok, true);
    if (preview.ok) {
      assert.equal(preview.filename, '正面.png');
      assert.ok(preview.dataUrl.startsWith('data:image/png;base64,'));
    }

    // 2. 删除单张图片后封面自动回退
    const afterDelImg = removeStudioEntryImage(dir, 'outfits', outfit.id, '正面.png');
    assert.equal(afterDelImg.images.length, 1);
    assert.equal(afterDelImg.cover, '背面.png');

    // 3. 新建人物卡并测试情境穿搭与别名查找
    upsertStudioEntry(dir, {
      category: 'characters',
      name: 'Gemini猫猫',
      aliases: ['哈基米', '猫猫'],
      desc: '蓝紫色长发、粉金异色瞳、猫耳与渐变猫尾',
      defaultOutfit: '星蓝日常裙',
      outfitByContext: { 睡前: '星云毛绒睡衣', 居家: '软软针织衫' },
    });

    const snap = scanStudioLibrary(dir);
    assert.equal(findStudioEntry(snap, '哈基米', 'characters')?.name, 'Gemini猫猫');
    assert.equal(findStudioEntry(snap, '常服', 'outfits')?.name, '星蓝日常裙');
    assert.equal(resolveRecommendedOutfit(snap, { character: '猫猫', situation: '睡前' }), '星云毛绒睡衣');
    assert.equal(resolveRecommendedOutfit(snap, { character: '猫猫', situation: '随便逛逛' }), '星蓝日常裙');

    // 4. 删除条目安全移入回收站
    const removed = removeStudioEntry(dir, 'outfits', outfit.id);
    assert.equal(removed.removed, true);
    assert.ok(removed.trashPath && existsSync(removed.trashPath));
    assert.equal(scanStudioLibrary(dir).byCategory.outfits.length, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('衣柜换装与 companion_wardrobe 工具全流程', () => {
  const dir = makeTempDir('cw-studio-wardrobe-');
  try {
    // 准备一张本地散图用于工具 file 导入测试
    const sampleImg = join(dir, 'sample.png');
    writeFileSync(sampleImg, Buffer.from(TINY_PNG_B64, 'base64'));

    const addMsg = handleWardrobeTool(dir, {
      action: 'add',
      category: 'outfits',
      name: '星云毛绒睡衣',
      seasons: ['秋', '冬'],
      occasions: ['睡眠', '居家'],
      description: '浅紫色绒毛连体睡衣，袖口有四角星刺绣',
      file: sampleImg,
    });
    assert.ok(addMsg.includes('已收录服饰衣柜「星云毛绒睡衣」'));
    assert.ok(addMsg.includes('已收录参考图'));

    const wearMsg = handleWardrobeTool(dir, {
      action: 'wear',
      outfit: '星云毛绒睡衣',
      situation: '睡前',
      note: '洗完澡换上舒服睡衣',
    });
    assert.ok(wearMsg.includes('已换上衣柜里的「星云毛绒睡衣」'));

    const st = readWardrobeState(dir);
    assert.equal(st.currentOutfit, '星云毛绒睡衣');
    assert.equal(st.situation, '睡前');
    assert.equal(st.history.length, 1);

    const statusText = handleWardrobeTool(dir, { action: 'status' });
    assert.ok(statusText.includes('当前穿着：星云毛绒睡衣'));
    assert.ok(statusText.includes('衣柜服装（共 1 套）'));

    const wearRes = wearOutfit(dir, { outfit: '临时白色卫衣', by: 'owner' });
    assert.equal(wearRes.inLibrary, false);
    assert.equal(readWardrobeState(dir).currentOutfit, '临时白色卫衣');

    // 测试 list 可配置返回字段：默认带标签与季节场合、不带长 desc
    upsertStudioEntry(dir, {
      category: 'outfits',
      name: '星蓝日常裙',
      seasons: ['春', '秋'],
      occasions: ['外出'],
      tags: ['蓝紫短裙', '褶边袖'],
      desc: '这是一段很长的服装外观细节描写用来验证默认不塞进list',
    });

    const listCompact = handleWardrobeTool(
      dir,
      { action: 'list', category: 'outfits' },
      { includeTags: true, includeSeasonsOccasions: true, includeDesc: false, limit: 20 },
    );
    assert.ok(listCompact.includes('标签:蓝紫短裙/褶边袖'));
    assert.ok(listCompact.includes('季节:春/秋'));
    assert.ok(!listCompact.includes('这是一段很长的服装外观细节描写'));

    const listWithDesc = handleWardrobeTool(
      dir,
      { action: 'list', category: 'outfits', q: '褶边袖' },
      { includeTags: false, includeSeasonsOccasions: false, includeDesc: true, limit: 20 },
    );
    assert.ok(listWithDesc.includes('星蓝日常裙'));
    assert.ok(!listWithDesc.includes('标签:'));
    assert.ok(listWithDesc.includes('这是一段很长的服装外观细节描写'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('内置能力框架：能力槽位 builtin 解析受配置开关独立控制，工具按开关动态注册', async () => {
  const dir = makeTempDir('cw-studio-builtin-');
  try {
    // 1. wardrobe 槽位允许保存为 builtin
    const caps = readCapabilities(dir);
    const wardrobeSlot = caps.slots.find((s) => s.slot === 'wardrobe');
    assert.ok(wardrobeSlot);
    assert.equal(wardrobeSlot.builtinAvailable, true);

    const nextCaps = writeCapabilities(dir, {
      ...caps,
      slots: caps.slots.map((s) => (s.slot === 'wardrobe' ? { ...s, provider: 'builtin' } : s)),
    });
    assert.equal(nextCaps.slots.find((s) => s.slot === 'wardrobe')?.provider, 'builtin');

    // 2. 配置页未开启内置衣柜时，planner 绝不向模型泄出内置工具
    const planWhenOff = buildPlanInvitationText({
      targetDate: '2026-12-07',
      weekday: '周一',
      pickedDayType: { id: 'companion', name: '日常陪伴日', group: 'daily', enabled: true, baseWeight: 10, weekAffinity: 'any', guide: '' },
      recentMemories: [],
      recentActuals: [],
      dueTodos: [],
      preferences: [],
      capabilities: nextCaps,
      builtinFlags: { wardrobe: false },
    });
    assert.ok(!planWhenOff.includes('companion_wardrobe'));

    // 3. 配置页开启内置衣柜后，规划前与时段切换均自动注入 companion_wardrobe
    const planWhenOn = buildPlanInvitationText({
      targetDate: '2026-12-07',
      weekday: '周一',
      pickedDayType: { id: 'companion', name: '日常陪伴日', group: 'daily', enabled: true, baseWeight: 10, weekAffinity: 'any', guide: '' },
      recentMemories: [],
      recentActuals: [],
      dueTodos: [],
      preferences: [],
      capabilities: nextCaps,
      builtinFlags: { wardrobe: true },
    });
    assert.ok(planWhenOn.includes('companion_wardrobe'));

    const momentWhenOn = buildSegmentMomentText({
      date: '2026-12-07',
      nowHm: '14:00',
      reason: 'advance',
      current: { start: '14:00', end: '16:00', activity: '公园散步', category: 'outing', location: '湖边公园' },
      capabilities: nextCaps,
      builtinFlags: { wardrobe: true },
    });
    assert.ok(momentWhenOn.includes('companion_wardrobe'));

    // 4. CompanionWorld 工具过滤与面板 RPC 联动
    const cfg = { ...companionDefaults(), enabled: true, builtinWardrobeEnabled: false };
    const world = new CompanionWorld({
      dataDir: dir,
      cfg,
      persist: (patch) => Object.assign(cfg, patch),
    } as never);

    assert.equal(world.tools().some((t) => t.name === 'companion_wardrobe'), false);
    const dashOff = (await world.webUi().invoke!('life', 'dashboard', [])) as { builtins?: { wardrobe?: boolean } };
    assert.equal(dashOff.builtins?.wardrobe, false);

    // 打开内置衣柜热开关后立刻生效
    cfg.builtinWardrobeEnabled = true;
    assert.equal(world.tools().some((t) => t.name === 'companion_wardrobe'), true);
    const dashOn = (await world.webUi().invoke!('life', 'dashboard', [])) as { builtins?: { wardrobe?: boolean } };
    assert.equal(dashOn.builtins?.wardrobe, true);

    const savedRpc = (await world.webUi().invoke!('life', 'studio_entry_save', [
      { category: 'outfits', name: '测试蓝白水手服', seasons: ['夏'], desc: '清爽蓝白配色' },
    ])) as { entry: { id: string; name: string } };
    assert.equal(savedRpc.entry.name, '测试蓝白水手服');

    const overviewRpc = (await world.webUi().invoke!('life', 'studio_library_overview', [])) as {
      byCategory: { outfits: Array<{ name: string }> };
      listConfig?: { includeTags: boolean; includeDesc: boolean };
    };
    assert.equal(overviewRpc.byCategory.outfits.length, 1);
    assert.equal(overviewRpc.listConfig?.includeTags, true);
    assert.equal(overviewRpc.listConfig?.includeDesc, false);

    const cfgSaved = (await world.webUi().invoke!('life', 'studio_wardrobe_config_save', [
      { includeTags: true, includeSeasonsOccasions: false, includeDesc: true, limit: 15 },
    ])) as { listConfig: { includeSeasonsOccasions: boolean; includeDesc: boolean; limit: number } };
    assert.equal(cfgSaved.listConfig.includeSeasonsOccasions, false);
    assert.equal(cfgSaved.listConfig.includeDesc, true);
    assert.equal(cfgSaved.listConfig.limit, 15);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('日程到衣柜自动换装同步：跨段自动生效、不重复记账、尊重同段手动换装', async () => {
  const dir = makeTempDir('cw-wardrobe-sched-sync-');
  try {
    upsertStudioEntry(dir, { category: 'outfits', name: '女仆装·短裙', desc: '深海女仆短裙' });
    upsertStudioEntry(dir, { category: 'outfits', name: '日常出行·清新连衣裙', desc: '海风连衣裙' });
    upsertStudioEntry(dir, { category: 'outfits', name: '睡衣', desc: '居家软绵睡衣' });

    // 1. 初始穿着在 17:15 设为女仆装·短裙（早于 17:50 时段起点）
    const t1715 = Date.parse('2026-12-08T17:15:00+08:00');
    const t1750 = Date.parse('2026-12-08T17:50:00+08:00');
    const t1810 = Date.parse('2026-12-08T18:10:00+08:00');
    const t1820 = Date.parse('2026-12-08T18:20:00+08:00');
    const t1905 = Date.parse('2026-12-08T19:05:00+08:00');

    wearOutfit(dir, { outfit: '女仆装·短裙', by: 'owner', nowMs: t1715 });
    assert.equal(readWardrobeState(dir).currentOutfit, '女仆装·短裙');

    // 2. 进入 17:50-19:00 时段：自动换上日程指定的「日常出行·清新连衣裙」
    const seg1Key = '2026-12-08|17:50-19:00|日常出行·清新连衣裙';
    const r1 = syncWardrobeFromScheduleSegment(dir, {
      segmentKey: seg1Key,
      outfit: '日常出行·清新连衣裙',
      segmentStartMs: t1750,
      nowMs: t1810,
    });
    assert.equal(r1.synced, true);
    assert.equal(r1.reason, 'synced');
    const st1 = readWardrobeState(dir);
    assert.equal(st1.currentOutfit, '日常出行·清新连衣裙');
    assert.equal(st1.changedBy, 'schedule');
    assert.equal(st1.history.length, 2);

    // 3. 同一时段重复触发不会重复记账
    const r2 = syncWardrobeFromScheduleSegment(dir, {
      segmentKey: seg1Key,
      outfit: '日常出行·清新连衣裙',
      segmentStartMs: t1750,
      nowMs: t1810 + 60_000,
    });
    assert.equal(r2.synced, false);
    assert.equal(r2.reason, 'already_synced');
    assert.equal(readWardrobeState(dir).history.length, 2);

    // 4. 当前时段内主人手动换回女仆装，后续同段 tick 绝不覆写
    wearOutfit(dir, { outfit: '女仆装·短裙', by: 'owner', nowMs: t1820 });
    const r3 = syncWardrobeFromScheduleSegment(dir, {
      segmentKey: seg1Key,
      outfit: '日常出行·清新连衣裙',
      segmentStartMs: t1750,
      nowMs: t1820 + 60_000,
    });
    assert.equal(r3.synced, false);
    assert.equal(readWardrobeState(dir).currentOutfit, '女仆装·短裙');

    // 5. 跨入 19:00-20:00 新时段，自动换上「睡衣」
    const seg2Key = '2026-12-08|19:00-20:00|睡衣';
    const r4 = syncWardrobeFromScheduleSegment(dir, {
      segmentKey: seg2Key,
      outfit: '睡衣',
      segmentStartMs: Date.parse('2026-12-08T19:00:00+08:00'),
      nowMs: t1905,
    });
    assert.equal(r4.synced, true);
    assert.equal(readWardrobeState(dir).currentOutfit, '睡衣');

    // 6. 不在衣柜素材库里的服饰名不会误覆写当前穿搭
    const r5 = syncWardrobeFromScheduleSegment(dir, {
      segmentKey: '2026-12-08|20:00-21:00|随便编的衣服',
      outfit: '随便编的衣服',
      segmentStartMs: Date.parse('2026-12-08T20:00:00+08:00'),
      nowMs: Date.parse('2026-12-08T20:05:00+08:00'),
    });
    assert.equal(r5.synced, false);
    assert.equal(r5.reason, 'not_in_library');
    assert.equal(readWardrobeState(dir).currentOutfit, '睡衣');

    // 7. 端到端串联 CompanionWorld.syncStateFromPlan -> room_snapshot 同步生效
    const worldDir = join(dir, 'private-companion');
    upsertStudioEntry(worldDir, { category: 'outfits', name: '女仆装·短裙', desc: '深海女仆短裙' });
    upsertStudioEntry(worldDir, { category: 'outfits', name: '日常出行·清新连衣裙', desc: '海风连衣裙' });
    writeDayPlan(worldDir, {
      date: '2026-12-08',
      dayType: { id: 'companion', name: '日常陪伴日', group: 'daily' },
      work: false,
      title: '测试自动换装同步',
      mood: '松弛',
      source: 'model',
      by: 'companion',
      generatedAt: t1715,
      changes: [],
      items: [
        { start: '00:00', end: '17:50', activity: '宅家', category: 'personal', location: '家', outfit: '女仆装·短裙' },
        { start: '17:50', end: '24:00', activity: '晚饭外出', category: 'meal', location: '餐厅', outfit: '日常出行·清新连衣裙' },
      ],
    });
    wearOutfit(worldDir, { outfit: '女仆装·短裙', by: 'owner', nowMs: t1715 });
    const cfg = { ...companionDefaults(), enabled: true, builtinWardrobeEnabled: true, builtinRoomEnabled: true };
    const world = new CompanionWorld({
      dataDir: dir,
      cfg,
      persist: (patch) => Object.assign(cfg, patch),
    } as never);
    // 模拟 18:10 同步日程状态
    (world as unknown as { life: { syncStateFromPlan: (s: unknown, d: Date) => void }; state: unknown }).life.syncStateFromPlan(
      (world as unknown as { state: unknown }).state,
      new Date(t1810),
    );
    assert.equal(readWardrobeState(worldDir).currentOutfit, '日常出行·清新连衣裙');
    const roomSnap = (await world.webUi().invoke!('life', 'room_snapshot', [])) as { links: { currentOutfit: string } };
    assert.equal(roomSnap.links.currentOutfit, '日常出行·清新连衣裙');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
