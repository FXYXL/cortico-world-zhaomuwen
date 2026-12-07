import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { companionDefaults } from '../src/config.ts';
import { readCapabilities, writeCapabilities } from '../src/life/store.ts';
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
import { handleWardrobeTool, readWardrobeState, wearOutfit } from '../src/studio/wardrobe.ts';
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
