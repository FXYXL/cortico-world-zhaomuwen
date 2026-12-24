import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { composeCloudDrawPrompt, composeLocalDrawPrompt } from '../src/studio/compose.ts';
import { handleImggenTool, previewStudioDrawPrompt } from '../src/studio/imggen-service.ts';
import { defaultStudioImggenSettings, writeImggenSettings } from '../src/studio/imggen-store.ts';
import { addStudioEntryImage, scanStudioLibrary, upsertStudioEntry } from '../src/studio/library.ts';
import { defaultStudioPresets } from '../src/studio/presets.ts';
import {
  addCustomRef,
  deleteCustomRef,
  formatCustomRefList,
  readCustomRefs,
  resolveCustomRefImagePath,
  updateCustomRef,
} from '../src/studio/ref-library.ts';
import { wearOutfit } from '../src/studio/wardrobe.ts';

/** 1x1 合法 PNG 像素字节。 */
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==',
  'base64',
);

function makeTempDir(): string {
  return mkdtempSync(join(tmpdir(), 'cw-custom-refs-'));
}

test('自定义参考图库 CRUD 与可配置返回字段裁剪', () => {
  const dir = makeTempDir();
  try {
    const poseRef = addCustomRef(dir, {
      title: '窗边托腮坐姿',
      purpose: 'pose',
      tags: ['坐姿', '窗边'],
      desc: '单手托腮歪头看着窗外，双腿微屈坐在地毯上',
      bytes: TINY_PNG,
      source: 'owner',
    });
    const outfitRef = addCustomRef(dir, {
      title: '天蓝学院水手服',
      purpose: 'outfit',
      tags: ['学院', '夏季'],
      desc: '白蓝水手领配藏青百褶裙',
      bytes: TINY_PNG,
      source: 'companion',
    });

    assert.equal(readCustomRefs(dir).length, 2);

    const updated = updateCustomRef(dir, poseRef.id, { desc: '单手托腮歪头，轻靠飘窗抱枕' });
    assert.match(updated.desc, /飘窗抱枕/);

    // 默认关掉描述预览时，列表不应带描述文字，但带用途与标签
    const compactText = formatCustomRefList(readCustomRefs(dir), {
      includeTags: true,
      includeDesc: false,
      limit: 10,
    });
    assert.match(compactText, /窗边托腮坐姿/);
    assert.match(compactText, /用途:姿势动作/);
    assert.match(compactText, /坐姿\/窗边/);
    assert.doesNotMatch(compactText, /飘窗抱枕/);

    // 开启描述预览并限制条数与用途筛选
    const filteredText = formatCustomRefList(readCustomRefs(dir), {
      purpose: 'pose',
      includeTags: false,
      includeDesc: true,
      limit: 1,
    });
    assert.match(filteredText, /飘窗抱枕/);
    assert.doesNotMatch(filteredText, /天蓝学院水手服/);
    assert.doesNotMatch(filteredText, /用途:姿势动作/);

    const del = deleteCustomRef(dir, outfitRef.id);
    assert.equal(del.removed, true);
    assert.equal(readCustomRefs(dir).length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('云端与本地 Qwen 动态用途拼词：姿势参考不与纪律词打架，服装参考跳过衣柜，重绘编号自动顺延', () => {
  const dir = makeTempDir();
  try {
    const charEntry = upsertStudioEntry(dir, { category: 'characters', name: '小鲸鱼', desc: '蓝发鱼鳍耳少女' }, 'merge');
    const outfitEntry = upsertStudioEntry(dir, { category: 'outfits', name: '女仆装', desc: '黑白蕾丝女仆裙' }, 'merge');
    const charImg = join(dir, 'char.png');
    const outfitImg = join(dir, 'outfit.png');
    const poseImg = join(dir, 'pose.png');
    const tempOutfitImg = join(dir, 'temp-outfit.png');
    writeFileSync(charImg, TINY_PNG);
    writeFileSync(outfitImg, TINY_PNG);
    writeFileSync(poseImg, TINY_PNG);
    writeFileSync(tempOutfitImg, TINY_PNG);
    addStudioEntryImage(dir, 'characters', charEntry.id, { filePath: charImg, filename: 'char.png', setAsCover: true });
    addStudioEntryImage(dir, 'outfits', outfitEntry.id, { filePath: outfitImg, filename: 'outfit.png', setAsCover: true });
    wearOutfit(dir, { outfit: '女仆装', by: 'owner' });

    const lib = scanStudioLibrary(dir);
    const presets = defaultStudioPresets();

    // 1. 云端带姿势参考图：图1=人物、图2=衣柜服饰、图3=姿势参考，且纪律词明确按图3取姿势、不再写“不要照搬参考图里的站姿”
    const cloudPose = composeCloudDrawPrompt({
      dataDir: dir,
      library: lib,
      presets,
      prompt: '午后在窗边安静发呆',
      characters: ['小鲸鱼'],
      currentWardrobeOutfit: '女仆装',
      extraRefs: [
        { path: poseImg, sourceKind: 'ref_library', entryId: 'r1', label: '窗边托腮坐姿', purpose: 'pose', note: '单手托腮歪头' },
      ],
      maxRefs: 6,
      redrawDiscipline: true,
    });
    assert.equal(cloudPose.refs.length, 3);
    assert.match(cloudPose.prompt, /图3：姿势参考「窗边托腮坐姿」/);
    assert.match(cloudPose.prompt, /身体姿势与动作严格参照姿势参考图（图3）/);
    assert.doesNotMatch(cloudPose.prompt, /但构图、视角、景别、姿势、动作与表情一律按上面的文字重新安排/);

    // 2. 云端带服装参考图且未显式指定 outfits：自动不套衣柜女仆装，避免两套衣服打架
    const cloudOutfit = composeCloudDrawPrompt({
      dataDir: dir,
      library: lib,
      presets,
      prompt: '站在樱花树下微笑',
      characters: ['小鲸鱼'],
      currentWardrobeOutfit: '女仆装',
      extraRefs: [
        { path: tempOutfitImg, sourceKind: 'ref_library', entryId: 'r2', label: '蓝格洋装', purpose: 'outfit' },
      ],
      maxRefs: 6,
      redrawDiscipline: true,
    });
    assert.deepEqual(cloudOutfit.usedOutfits, []);
    assert.equal(cloudOutfit.refs.length, 2);
    assert.match(cloudOutfit.prompt, /图2：服装参考「蓝格洋装」/);
    assert.match(cloudOutfit.prompt, /服装穿搭严格参照服装参考图（图2）/);

    // 3. 本地 Qwen 重绘模式（hasInitImage: true）：<image1> 留给底图，人物与姿势参考从 <image2>/<image3> 顺延
    const qwenProfile = {
      ...defaultStudioImggenSettings().profiles[0],
      id: 'local-qwen',
      name: '本地 Qwen',
      backend: 'comfyui' as const,
      comfyArch: 'qwen',
      comfyUseRefs: true,
      comfyAllowRedraw: true,
      maxRefs: 4,
    };
    const qwenRedraw = composeLocalDrawPrompt({
      dataDir: dir,
      library: lib,
      presets,
      profile: qwenProfile,
      prompt: 'keep the girl and change pose to sitting by the window',
      characters: ['小鲸鱼'],
      disableAutoOutfit: true,
      extraRefs: [
        { path: poseImg, sourceKind: 'ref_library', entryId: 'r1', label: '窗边托腮坐姿', purpose: 'pose' },
      ],
      hasInitImage: true,
      maxRefs: 4,
    });
    assert.match(qwenRedraw.prompt, /<image1>: base image to redraw/);
    assert.match(qwenRedraw.prompt, /<image2>: character「小鲸鱼」/);
    assert.match(qwenRedraw.prompt, /<image3>: pose reference「窗边托腮坐姿」/);
    assert.match(qwenRedraw.prompt, /strictly match the body pose and posture from <image3>/);
    assert.doesNotMatch(qwenRedraw.prompt, /camera angle/);

    // 4. 自定义工作流档案（arch=custom）勾选 comfyUseRefs: true 时同样拼入参考图用途映射
    const customRefProfile = {
      ...qwenProfile,
      id: 'local-custom-ref',
      name: '自定义多图工作流',
      comfyArch: 'custom',
      comfyUseRefs: true,
    };
    const customComposed = composeLocalDrawPrompt({
      dataDir: dir,
      library: lib,
      presets,
      profile: customRefProfile,
      prompt: 'sitting by the window with warm light',
      characters: ['小鲸鱼'],
      disableAutoOutfit: true,
      extraRefs: [
        { path: poseImg, sourceKind: 'ref_library', entryId: 'r1', label: '窗边托腮坐姿', purpose: 'pose', note: '高角度俯拍强透视' },
      ],
      maxRefs: 4,
    });
    assert.match(customComposed.prompt, /Reference mapping/);
    assert.match(customComposed.prompt, /<image2>: pose reference「窗边托腮坐姿」/);
    assert.match(customComposed.prompt, /高角度俯拍强透视/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('重绘与多图参考防呆拦截 + companion_draw 收录聊天附件 log:... 与预览联动', async () => {
  const dir = makeTempDir();
  try {
    const baseSettings = defaultStudioImggenSettings();
    writeImggenSettings(dir, {
      ...baseSettings,
      activeProfileId: 'volces-seedream',
      profiles: [
        ...baseSettings.profiles,
        {
          id: 'local-krea2',
          name: '本地 Krea2',
          backend: 'comfyui',
          endpoint: '',
          model: '',
          requestStyle: 'auto',
          refMode: 'none',
          size: '1024x1024',
          maxRefs: 0,
          timeoutSec: 300,
          extraBody: '',
          extraHeaders: '',
          watermark: false,
          comfyArch: 'krea2',
          comfyUseRefs: false,
          comfyAllowRedraw: true,
        },
        {
          id: 'local-no-redraw',
          name: '本地禁重绘',
          backend: 'comfyui',
          endpoint: '',
          model: '',
          requestStyle: 'auto',
          refMode: 'none',
          size: '1024x1024',
          maxRefs: 0,
          timeoutSec: 300,
          extraBody: '',
          extraHeaders: '',
          watermark: false,
          comfyArch: 'anima',
          comfyUseRefs: false,
          comfyAllowRedraw: false,
        },
      ],
    });

    // 1. profiles 列表清晰标明 [多图参考] 与 [可重绘]
    const profilesOut = await handleImggenTool(dir, { action: 'profiles' });
    assert.equal(typeof profilesOut, 'string');
    assert.match(profilesOut as string, /火山方舟 · Seedream.*\[多图参考\]/);
    assert.match(profilesOut as string, /本地 Krea2.*\[可重绘\]/);

    // 2. 通过聊天附件句柄 log:chat-pose.png 直接收录进自定义参考图库
    const hooks = {
      readChatBlob: (handle: string) => (handle === 'log:chat-pose.png' ? { bytes: TINY_PNG, mime: 'image/png' } : null),
    };
    const addRes = await handleImggenTool(
      dir,
      {
        action: 'refs_add',
        title: '聊天发来的托腮图',
        file: '[blob log:chat-pose.png]',
        purpose: 'pose',
        desc: '单手托腮看镜头',
        tags: ['托腮', '特写'],
      },
      hooks,
    );
    assert.equal(typeof addRes, 'string');
    assert.match(addRes as string, /已将图片收录进自定义参考图库：「聊天发来的托腮图」/);

    const listRes = await handleImggenTool(dir, { action: 'refs_list' });
    assert.match(String(listRes), /聊天发来的托腮图/);

    const getRes = await handleImggenTool(dir, { action: 'refs_get', title: '聊天发来的托腮图' });
    assert.match(String(getRes), /单手托腮看镜头/);

    // 3. 免费预览也能直接带上自定义参考图并自动生成姿势参考映射；即使额外传了短 note，库内详细 desc 仍保留不被覆盖
    const preview = previewStudioDrawPrompt(dir, {
      prompt: '在咖啡馆窗边发呆',
      extraRefs: [{ refId: '聊天发来的托腮图', note: '保持微醺眼神' }],
    });
    assert.match(preview.prompt, /图1：姿势参考「聊天发来的托腮图」/);
    assert.match(preview.prompt, /单手托腮看镜头/);
    assert.match(preview.prompt, /本次补充：保持微醺眼神/);
    assert.doesNotMatch(preview.prompt, /其余构图、视角与景别/);

    // 4. 防呆 A：云端档案调用 redraw 必须拦截并列出可重绘本地档案
    const cloudRedrawRes = await handleImggenTool(
      dir,
      { action: 'redraw', prompt: '重绘成夜景', source_file: '聊天发来的托腮图' },
      hooks,
    );
    assert.equal(typeof cloudRedrawRes, 'object');
    assert.equal((cloudRedrawRes as { failed?: boolean }).failed, true);
    assert.match((cloudRedrawRes as { text: string }).text, /云端档案，不支持图生图重绘/);
    assert.match((cloudRedrawRes as { text: string }).text, /本地 Krea2/);

    // 5. 防呆 B：关闭了 comfyAllowRedraw 的本地档案调用 redraw 必须拦截
    const noRedrawRes = await handleImggenTool(
      dir,
      { action: 'redraw', profile: 'local-no-redraw', prompt: '重绘成夜景', source_file: '聊天发来的托腮图' },
      hooks,
    );
    assert.equal((noRedrawRes as { failed?: boolean }).failed, true);
    assert.match((noRedrawRes as { text: string }).text, /未开启图生图重绘/);

    // 6. 防呆 C：不支持参考图的本地 Krea2 传入 refs 必须拦截并提示支持参考图的档案
    const kreaRefRes = await handleImggenTool(
      dir,
      {
        action: 'draw',
        profile: 'local-krea2',
        prompt: 'sitting by window',
        refs: [{ source: '聊天发来的托腮图', purpose: 'pose' }],
      },
      hooks,
    );
    assert.equal((kreaRefRes as { failed?: boolean }).failed, true);
    assert.match((kreaRefRes as { text: string }).text, /不支持传入参考图/);
    assert.match((kreaRefRes as { text: string }).text, /火山方舟 · Seedream/);

    // 7. 删除自定义参考图
    const rmRes = await handleImggenTool(dir, { action: 'refs_remove', title: '聊天发来的托腮图' });
    assert.match(String(rmRes), /已从自定义参考图库删除/);
    assert.equal(readCustomRefs(dir).length, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('自定义参考图支持原地替换图片文件并清理旧扩展名文件', () => {
  const dir = makeTempDir();
  try {
    const added = addCustomRef(dir, {
      title: '坐姿参考',
      purpose: 'pose',
      desc: '原说明',
      tags: ['坐姿'],
      bytes: TINY_PNG,
    });
    assert.equal(added.ext, 'png');
    const oldPath = resolveCustomRefImagePath(dir, added)!;
    assert.ok(oldPath.endsWith('.png'));

    // 换一张极简合法 JPEG 图片（SOI + SOF0 + EOI），验证保留 ID 与元信息并清理旧 .png 文件。
    const tinyJpg = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
      0x00, 0x01, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x10, 0x00, 0x20, 0x01, 0x01, 0x11,
      0x00, 0xff, 0xd9,
    ]);
    const updated = updateCustomRef(dir, added.id, { bytes: tinyJpg, desc: '换图后说明' });
    assert.equal(updated.id, added.id);
    assert.equal(updated.title, '坐姿参考');
    assert.equal(updated.desc, '换图后说明');
    assert.equal(updated.ext, 'jpg');
    assert.equal(updated.bytes, tinyJpg.length);
    assert.equal(existsSync(oldPath), false);
    assert.ok(resolveCustomRefImagePath(dir, updated)?.endsWith('.jpg'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
