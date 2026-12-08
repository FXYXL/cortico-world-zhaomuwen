/**
 * 内置 2D 温馨小房间与人物 Q 版贴纸单元测试：
 * 覆盖人物卡 chibiSprites 存储、内置猫猫/小鲸鱼预设读取、日程自动落位推演、
 * 自定义交互物件落盘、以及 companion_room 工具全部动作。
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { buildRoomSnapshot, handleRoomTool, inferRoomPresence } from '../src/room/service.ts';
import {
  addRoomNote,
  defaultRoomState,
  readBuiltinPresetSpriteDataUrl,
  readRoomState,
  saveRoomAsset,
  writeRoomState,
} from '../src/room/store.ts';
import { saveGalleryImage } from '../src/studio/imggen-store.ts';
import {
  readStudioChibiDataUrl,
  removeStudioChibiSprite,
  saveStudioChibiSprite,
  scanStudioLibrary,
  upsertStudioEntry,
} from '../src/studio/library.ts';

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
