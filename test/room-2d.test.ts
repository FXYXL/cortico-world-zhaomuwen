/**
 * 内置 2D 温馨小房间与人物 Q 版贴纸单元测试：
 * 覆盖人物卡 chibiSprites 存储、内置猫猫/小鲸鱼预设读取、日程自动落位推演、
 * 自定义交互物件落盘、以及 companion_room 工具全部动作。
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { classifyPlanItem } from '../src/life/schedule.ts';
import { buildSegmentMomentText } from '../src/life/planner.ts';
import { readCapabilities } from '../src/life/store.ts';
import { buildRoomNowPreview, buildRoomSnapshot, handleRoomTool, inferRoomPresence } from '../src/room/service.ts';
import {
  addRoomNote,
  defaultRoomState,
  readBuiltinPresetSpriteDataUrl,
  readRoomState,
  saveRoomAsset,
  writeRoomState,
} from '../src/room/store.ts';
import { executeStudioDraw, handleImggenTool, previewStudioDrawPrompt } from '../src/studio/imggen-service.ts';
import { readImggenSettings, saveGalleryImage, saveProfileApiKey, writeImggenSettings } from '../src/studio/imggen-store.ts';
import {
  readStudioChibiDataUrl,
  readStudioChibiRefDataUrl,
  removeStudioChibiRef,
  removeStudioChibiSprite,
  removeStudioCustomChibiPose,
  saveStudioChibiRef,
  saveStudioChibiSprite,
  scanStudioLibrary,
  upsertStudioCustomChibiPose,
  upsertStudioEntry,
} from '../src/studio/library.ts';
import { readWardrobeState, setActiveCharacter, wearOutfit } from '../src/studio/wardrobe.ts';

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=',
  'base64',
);
const TINY_PNG_DATA_URL = `data:image/png;base64,${TINY_PNG.toString('base64')}`;

function makeTempDir(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

test('内置猫猫与小鲸鱼预设透明 Q 版贴纸（idle / sit / sleep）全部可正常读取', () => {
  for (const presetId of ['cat', 'whale'] as const) {
    for (const pose of ['idle', 'sit', 'sleep'] as const) {
      const hit = readBuiltinPresetSpriteDataUrl(presetId, pose);
      assert.ok(hit, `缺少内置预设贴纸 ${presetId}/${pose}`);
      assert.equal(hit.pose, pose);
      assert.ok(hit.dataUrl.startsWith('data:image/png;base64,'));
    }
  }
});

test('人物人设卡支持保存、回退读取与移除 Q 版透明贴纸', () => {
  const dir = makeTempDir('cw-chibi-lib-');
  try {
    const entry = upsertStudioEntry(dir, {
      category: 'characters',
      name: '测试猫猫',
    });
    const saved = saveStudioChibiSprite(dir, entry.id, 'idle', { dataUrl: TINY_PNG_DATA_URL });
    assert.equal(saved.filename, 'idle.png');
    assert.equal(saved.entry.chibiSprites?.idle, 'idle.png');

    // 请求尚未配置的 sleep 姿态，开启回退时应优雅回退到 idle
    const fallback = readStudioChibiDataUrl(dir, entry.id, 'sleep', true);
    assert.equal(fallback.ok, true);
    if (fallback.ok) assert.equal(fallback.pose, 'idle');

    // 移除后刷新为空
    const afterRemove = removeStudioChibiSprite(dir, entry.id, 'idle');
    assert.ok(afterRemove);
    assert.equal(afterRemove.chibiSprites, undefined);
    const snap = scanStudioLibrary(dir);
    assert.equal(snap.byCategory.characters[0].chibiSprites, undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('小房间按日程自动落位（睡觉/书桌/外出），并支持相框、纸条与自定义点击动作持久化', () => {
  const dir = makeTempDir('cw-room-state-');
  try {
    const base = defaultRoomState();

    // 睡觉 -> bed/sleep
    const sleepPres = inferRoomPresence({
      state: base,
      sleeping: true,
      activity: '睡觉',
      location: '卧室',
    });
    assert.equal(sleepPres.spot, 'bed');
    assert.equal(sleepPres.pose, 'sleep');

    // 折腾/写代码 -> desk/sit
    const deskPres = inferRoomPresence({
      state: base,
      sleeping: false,
      activity: '在书桌前写代码',
      location: '书房',
    });
    assert.equal(deskPres.spot, 'desk');
    assert.equal(deskPres.pose, 'sit');

    // 外出 -> away + 外出纸条
    const awayPres = inferRoomPresence({
      state: base,
      sleeping: false,
      activity: '出门散步买奶茶',
      location: '街角咖啡店',
    });
    assert.equal(awayPres.spot, 'away');
    assert.ok(awayPres.awayNote?.includes('出门'));

    // 保存自定义贴纸与自定义动作物件
    const asset = saveRoomAsset(dir, TINY_PNG_DATA_URL, 'obj');
    const gal = saveGalleryImage(dir, TINY_PNG, 'png', {
      profileId: 'p1',
      profileName: '测试',
      backend: 'cloud',
      model: 'm',
      prompt: '夕阳下的海边',
      composedPrompt: '夕阳下的海边',
      characters: [],
      outfits: [],
      scene: '',
      props: [],
      keywords: {},
      refCount: 0,
      source: 'panel',
    });

    const cur = readRoomState(dir);
    writeRoomState(dir, {
      ...cur,
      theme: 'starlight',
      objects: [
        ...cur.objects,
        {
          id: 'custom-vinyl',
          label: '黑胶唱片机',
          visible: true,
          x: 60,
          y: 55,
          scale: 1.1,
          zIndex: 25,
          image: { kind: 'room_asset', ref: asset.filename },
          badge: 'none',
          action: { type: 'send_cue', text: '帮我挑一首适合今晚的歌吧' },
        },
      ],
    });
    addRoomNote(dir, { by: 'owner', text: '晚上记得喝热牛奶' });

    const snap = buildRoomSnapshot({
      dataDir: dir,
      tz: 'Asia/Shanghai',
      now: new Date('2026-12-08T13:30:00Z'),
      sleeping: false,
      activity: '翻手账',
      location: '房间里',
      weather: {
        at: new Date().toISOString(),
        city: '上海',
        latitude: 31.23,
        longitude: 121.47,
        temperature: 12,
        precipitation: 1.2,
        weatherCode: 61,
        windSpeed: 8,
      },
      journal: [],
      openTodosCount: 2,
      openPromisesCount: 1,
    });
    assert.equal(snap.state.theme, 'starlight');
    assert.equal(snap.env.weatherKind, 'rain');
    assert.equal(snap.env.lampOn, true);
    assert.equal(snap.frame.galleryId, gal.record.id);
    assert.ok(snap.links.customAssetDataUrls[asset.filename]?.startsWith('data:image/png;base64,'));
    assert.equal(snap.state.notes[0].text, '晚上记得喝热牛奶');
    assert.equal(snap.sprite.source, 'preset');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('companion_room 工具支持 look / move / note / lamp / frame 全部动作', () => {
  const dir = makeTempDir('cw-room-tool-');
  try {
    const ctx = {
      tz: 'Asia/Shanghai',
      sleeping: false,
      activity: '画画',
      location: '房间里',
      weather: null,
    };

    const moveRes = handleRoomTool(dir, { action: 'move', spot: 'window', note: '看窗外云朵' }, ctx);
    assert.ok(moveRes.includes('落地窗边'));

    const noteRes = handleRoomTool(dir, { action: 'note', note: '今天心情超好' }, ctx);
    assert.ok(noteRes.includes('今天心情超好'));

    const lampRes = handleRoomTool(dir, { action: 'lamp', lamp: 'on' }, ctx);
    assert.ok(lampRes.includes('常亮'));

    const lookRes = handleRoomTool(dir, { action: 'look' }, ctx);
    assert.ok(lookRes.includes('落地窗边'));
    assert.ok(lookRes.includes('今天心情超好'));
    assert.ok(lookRes.includes('暖灯开着'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('衣柜主角色设定在换装后保持不丢，且小房间自动跟随主角色并格式化当前时间', () => {
  const dir = makeTempDir('cw-room-active-char-');
  try {
    const cat = upsertStudioEntry(dir, { category: 'characters', name: '猫猫' });
    const whale = upsertStudioEntry(dir, { category: 'characters', name: '小鲸鱼' });
    saveStudioChibiSprite(dir, cat.id, 'idle', { dataUrl: TINY_PNG_DATA_URL });
    saveStudioChibiSprite(dir, whale.id, 'idle', { dataUrl: TINY_PNG_DATA_URL });

    // 设定当前主角色为小鲸鱼
    const afterSet = setActiveCharacter(dir, whale.id);
    assert.equal(afterSet.activeCharacterId, whale.id);

    // 换装后主角色不应被覆盖
    wearOutfit(dir, { outfit: '海盐水手服', by: 'owner' });
    assert.equal(readWardrobeState(dir).activeCharacterId, whale.id);

    // 小房间 characterId 留空时应自动跟随主角色，同时时间正确格式化为 HH:MM
    const snap = buildRoomSnapshot({
      dataDir: dir,
      tz: 'Asia/Shanghai',
      now: new Date('2026-12-08T13:30:00Z'),
      sleeping: false,
      activity: '看窗外',
      location: '房间里',
      weather: null,
      journal: [],
      openTodosCount: 0,
      openPromisesCount: 0,
    });
    assert.equal(snap.activeCharacterId, whale.id);
    assert.equal(snap.sprite.source, 'library');
    assert.ok(snap.sprite.label.includes('小鲸鱼'));
    assert.ok(snap.sprite.dataUrl.startsWith('data:image/png;base64,'));
    assert.equal(snap.env.time, '21:30');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('人物人设卡支持保存、读取与删除常驻 Q 版三视图参考图，且不混入常规立绘或姿态贴纸', () => {
  const dir = makeTempDir('cw-chibi-ref-');
  try {
    const entry = upsertStudioEntry(dir, { category: 'characters', name: '三视图测试角色' });
    const saved = saveStudioChibiRef(dir, entry.id, { dataUrl: TINY_PNG_DATA_URL });
    assert.equal(saved.filename, 'ref.png');
    assert.equal(saved.entry.chibiRef, 'ref.png');
    assert.equal(saved.entry.images.length, 0);
    assert.equal(saved.entry.chibiSprites, undefined);

    const read = readStudioChibiRefDataUrl(dir, entry.id);
    assert.equal(read.ok, true);
    if (read.ok) {
      assert.equal(read.filename, 'ref.png');
      assert.ok(read.dataUrl.startsWith('data:image/png;base64,'));
    }

    const removed = removeStudioChibiRef(dir, entry.id);
    assert.ok(removed);
    assert.equal(removed.chibiRef, undefined);
    const readAfter = readStudioChibiRefDataUrl(dir, entry.id);
    assert.equal(readAfter.ok, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('睡眠时段手动切换停留位置与姿态预览不被拦截，且 autoWardrobe=false 时现画不强塞当前衣柜穿搭', () => {
  const dir = makeTempDir('cw-manual-and-outfit-');
  try {
    // 1. 睡眠时段显式手动切到书桌前预览坐姿，应当立即生效
    const base = defaultRoomState();
    const nowMs = Date.now();
    const manual = inferRoomPresence({
      state: {
        ...base,
        character: {
          ...base.character,
          manualSpot: 'desk',
          manualPose: 'sit',
          manualStatus: '在书桌前待着',
          manualSetAt: nowMs,
        },
      },
      sleeping: true,
      activity: '午休补觉',
      location: '卧室',
      nowMs,
    });
    assert.equal(manual.source, 'manual');
    assert.equal(manual.spot, 'desk');
    assert.equal(manual.pose, 'sit');

    // 2. 衣柜此刻穿着某套衣服时，autoWardrobe=false 绝不自动注入该服饰参考或提示词
    upsertStudioEntry(dir, {
      category: 'outfits',
      name: '星夜旗袍',
      desc: '深蓝色修身旗袍',
    });
    wearOutfit(dir, { outfit: '星夜旗袍', by: 'owner' });

    const withAuto = previewStudioDrawPrompt(dir, { prompt: 'Q版小猫摆件', autoWardrobe: true });
    assert.ok(withAuto.outfitNote.includes('星夜旗袍'));

    const withoutAuto = previewStudioDrawPrompt(dir, { prompt: 'Q版小猫摆件', autoWardrobe: false });
    assert.equal(withoutAuto.outfitNote, '');
    assert.ok(!withoutAuto.prompt.includes('旗袍'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('图库用途分类隔离：房间默认挂画与工具相册列表自动跳过 Q 版/摆件/底图现画', async () => {
  const dir = makeTempDir('cw-gallery-cat-');
  try {
    const photo = saveGalleryImage(dir, TINY_PNG, 'png', {
      profileId: 'p1',
      profileName: '云端',
      backend: 'cloud',
      model: 'm',
      prompt: '海边夕阳自拍',
      composedPrompt: '海边夕阳自拍',
      characters: [],
      outfits: [],
      scene: '',
      props: [],
      keywords: {},
      refCount: 0,
      source: 'panel',
      category: 'photo',
    });
    saveGalleryImage(dir, TINY_PNG, 'png', {
      profileId: 'p1',
      profileName: '云端',
      backend: 'cloud',
      model: 'm',
      prompt: '绿幕Q版站立贴纸',
      composedPrompt: '绿幕Q版站立贴纸',
      characters: [],
      outfits: [],
      scene: '',
      props: [],
      keywords: {},
      refCount: 0,
      source: 'panel',
      category: 'chibi',
    });

    const snap = buildRoomSnapshot({
      dataDir: dir,
      tz: 'Asia/Shanghai',
      sleeping: false,
      activity: '看书',
      location: '房间',
      weather: null,
      journal: [],
      openTodosCount: 0,
      openPromisesCount: 0,
    });
    assert.equal(snap.frame.galleryId, photo.record.id);

    const listText = await handleImggenTool(dir, { action: 'list', limit: 10 });
    assert.equal(typeof listText, 'string');
    assert.ok(String(listText).includes('海边夕阳自拍'));
    assert.ok(!String(listText).includes('绿幕Q版站立贴纸'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('云端生图异步模式秒返不阻塞，上游 502 失败时通过 onAsyncDone 主动唤醒通知角色', async () => {
  const dir = makeTempDir('cw-cloud-async-');
  const server = createServer((_req, res) => {
    res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Gateway');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  try {
    const baseSettings = readImggenSettings(dir);
    writeImggenSettings(dir, {
      ...baseSettings,
      cloudAsyncTool: true,
      activeProfileId: 'mock-cloud',
      profiles: [
        {
          id: 'mock-cloud',
          name: '测试云端',
          backend: 'cloud',
          endpoint: `http://127.0.0.1:${port}/v1/images/generations`,
          model: 'mock-img',
          requestStyle: 'openai_json',
          refMode: 'none',
          size: '1024x1024',
          maxRefs: 4,
          timeoutSec: 5,
          extraBody: '',
          extraHeaders: '',
          watermark: false,
        },
      ],
    });
    saveProfileApiKey(dir, 'mock-cloud', 'sk-test-key');

    let asyncOutcome: { ok: boolean; text: string } | null = null;
    const donePromise = new Promise<void>((resolve) => {
      void executeStudioDraw(
        dir,
        {
          prompt: '猫咖打卡照',
          profileId: 'mock-cloud',
          source: 'tool',
        },
        {
          onAsyncDone: (payload) => {
            asyncOutcome = { ok: payload.ok, text: payload.text };
            resolve();
          },
        },
      ).then((ret) => {
        assert.equal(ret.ok, true);
        assert.equal(ret.queued, true);
        assert.ok(ret.message.includes('切勿提前假装图片已经发出'));
      });
    });

    await donePromise;
    assert.ok(asyncOutcome);
    assert.equal(asyncOutcome!.ok, false);
    assert.ok(asyncOutcome!.text.includes('云端生图失败'));
    assert.ok(asyncOutcome!.text.includes('502'));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(dir, { recursive: true, force: true });
  }
});

test('阶段2：自定义房间位置与人物自定义 Q 版姿势自动联动日程与 companion_room 工具', () => {
  const dir = makeTempDir('cw-room-stage2-');
  try {
    const ch = upsertStudioEntry(dir, { category: 'characters', name: '猫猫' });
    const { pose } = upsertStudioCustomChibiPose(dir, ch.id, {
      id: 'gaming',
      label: '打游戏',
      keywords: ['游戏', '手柄'],
      promptHint: '双手握着掌机专注微笑',
    });
    assert.equal(pose.id, 'gaming');
    saveStudioChibiSprite(dir, ch.id, 'gaming', { dataUrl: TINY_PNG_DATA_URL });

    const cur = readRoomState(dir);
    writeRoomState(dir, {
      ...cur,
      spots: [
        ...cur.spots,
        {
          id: 'game-corner',
          label: '游戏角',
          builtin: false,
          isAway: false,
          x: 62,
          y: 68,
          scale: 1.08,
          defaultPose: 'gaming',
          keywords: ['游戏', 'switch'],
        },
      ],
    });

    // 日程自动推演：命中自定义位置与自定义姿势
    const snap = buildRoomSnapshot({
      dataDir: dir,
      tz: 'Asia/Shanghai',
      sleeping: false,
      activity: '窝着玩 Switch 游戏',
      location: '房间里',
      weather: null,
      journal: [],
      openTodosCount: 0,
      openPromisesCount: 0,
    });
    assert.equal(snap.presence.spot, 'game-corner');
    assert.equal(snap.presence.spotLabel, '游戏角');
    assert.equal(snap.presence.x, 62);
    assert.equal(snap.presence.y, 68);
    assert.equal(snap.presence.pose, 'gaming');
    assert.equal(snap.sprite.source, 'library');
    assert.equal(snap.sprite.pose, 'gaming');
    assert.ok(snap.activeCharacterPoses.some((p) => p.id === 'gaming' && p.hasSprite));

    // AI 工具动态感知：look 列出自定义位置/姿态，move 支持中文名移动
    const ctx = {
      tz: 'Asia/Shanghai',
      sleeping: false,
      activity: '发呆',
      location: '房间里',
      weather: null,
    };
    const look = handleRoomTool(dir, { action: 'look' }, ctx);
    assert.ok(look.includes('游戏角(game-corner)'));
    assert.ok(look.includes('打游戏(gaming)'));

    const move = handleRoomTool(dir, { action: 'move', spot: '游戏角', pose: '打游戏', note: '正在打 boss' }, ctx);
    assert.ok(move.includes('游戏角'));
    assert.equal(readRoomState(dir).character.manualSpot, 'game-corner');
    assert.equal(readRoomState(dir).character.manualPose, 'gaming');

    // 重新全量保存人物人设卡（replace 模式）绝不丢失已添加的自定义姿势
    const reSavedChar = upsertStudioEntry(dir, {
      category: 'characters',
      id: ch.id,
      name: '猫猫',
      desc: '更新了一句人物描述',
    });
    assert.equal(reSavedChar.customChibiPoses?.length, 1);
    assert.equal(reSavedChar.customChibiPoses?.[0].id, 'gaming');

    // 「此刻」迷你橱窗预览同步携带可见内置摆件
    const withProp = readRoomState(dir);
    writeRoomState(dir, {
      ...withProp,
      objects: [
        ...withProp.objects,
        {
          id: 'prop-vinyl-1',
          label: '复古黑胶唱片机',
          visible: true,
          x: 42,
          y: 58,
          scale: 1.1,
          zIndex: 24,
          image: { kind: 'builtin', ref: 'vinyl_player' },
          badge: 'none',
          action: { type: 'room_note' },
        },
      ],
    });
    const nowPrev = buildRoomNowPreview({
      dataDir: dir,
      tz: 'Asia/Shanghai',
      sleeping: false,
      activity: '听歌',
      location: '房间里',
      weather: null,
      journal: [],
      openTodosCount: 0,
      openPromisesCount: 0,
    });
    assert.ok(nowPrev.props?.some((p) => p.builtinRef === 'vinyl_player' && p.x === 42 && p.y === 58));

    // 删除自定义姿态会同步清理贴纸与元数据
    const afterDel = removeStudioCustomChibiPose(dir, ch.id, 'gaming');
    assert.ok(afterDel);
    assert.equal(afterDel.customChibiPoses, undefined);
    assert.equal(afterDel.chibiSprites?.gaming, undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('小房间防睡衣误判：洗澡换睡衣不落床上睡觉，真正入睡仍正常落床', () => {
  const baseState = readRoomState(makeTempDir('cw-room-sleep-fp-'));
  // 即使旧 room-state.json 的 bed.keywords 里仍残留单字「睡」，也不应把「洗澡，换上睡衣」误判为睡觉
  const stateWithLegacyBed = {
    ...baseState,
    spots: (baseState.spots ?? []).map((s) =>
      s.id === 'bed' ? { ...s, keywords: ['睡', '午休', '补觉', '入梦'] } : s,
    ),
  };

  const showerSeg = {
    start: '19:00',
    end: '20:00',
    activity: '洗澡，换上睡衣',
    category: 'personal' as const,
    location: '家',
    outfit: '睡衣',
  };
  assert.equal(classifyPlanItem(showerSeg), 'free');

  const shower = inferRoomPresence({
    state: stateWithLegacyBed,
    sleeping: false,
    activity: '洗澡，换上睡衣',
    location: '家',
    currentSegment: showerSeg,
  });
  assert.notEqual(shower.spot, 'bed');
  assert.notEqual(shower.pose, 'sleep');

  const realSleep = inferRoomPresence({
    state: stateWithLegacyBed,
    sleeping: false,
    activity: '慢慢关灯睡觉',
    location: '家',
    currentSegment: {
      start: '22:30',
      end: '24:00',
      activity: '慢慢关灯睡觉',
      category: 'sleep',
      location: '家',
    },
  });
  assert.equal(realSleep.spot, 'bed');
  assert.equal(realSleep.pose, 'sleep');

  // 内置槽位切回 builtin 后，运行时自动屏蔽旧外接工具备注（通用防串台）
  const capsDir = makeTempDir('cw-room-slot-clean-');
  try {
    const caps = readCapabilities(capsDir);
    const pollutedCaps = {
      ...caps,
      slots: caps.slots.map((s) =>
        s.slot === 'room'
          ? {
              ...s,
              provider: 'builtin' as const,
              executeTools: [{ toolName: 'legacy_room_tool', purpose: '旧外接房间工具' }],
              promptNote: '进入新活动时请顺手调用 legacy_room_tool 同步姿势',
            }
          : s,
      ),
    };
    const momentText = buildSegmentMomentText({
      date: '2026-12-08',
      nowHm: '20:00',
      reason: 'advance',
      current: {
        start: '20:00',
        end: '22:00',
        activity: '听歌翻书',
        category: 'personal',
        location: '家',
        roomPose: 'reading',
      },
      capabilities: pollutedCaps,
      builtinFlags: { room: true },
    });
    assert.ok(momentText.includes('companion_room'));
    assert.ok(momentText.includes('pose='));
    assert.ok(!momentText.includes('legacy_room_tool'));
  } finally {
    rmSync(capsDir, { recursive: true, force: true });
  }
});
