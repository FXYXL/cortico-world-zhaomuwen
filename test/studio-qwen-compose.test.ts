import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { composeLocalDrawPrompt, type ComposeExtraRef, type ComposeLocalDrawInput } from '../src/studio/compose.ts';
import { defaultStudioImggenSettings } from '../src/studio/imggen-store.ts';
import { addStudioEntryImage, scanStudioLibrary, upsertStudioEntry } from '../src/studio/library.ts';
import { defaultStudioPresets } from '../src/studio/presets.ts';

const tinyImage = {
  dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==',
  filename: 'ref.png',
  setAsCover: true,
};
const galleryOutfit: ComposeExtraRef = {
  path: '',
  sourceKind: 'gallery',
  entryId: 'gallery-outfit',
  label: 'img-232615-f8adb4e6.png',
  purpose: 'outfit',
};

function makeInput(t: TestContext): ComposeLocalDrawInput {
  const dataDir = mkdtempSync(join(tmpdir(), 'studio-qwen-compose-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  const cat = upsertStudioEntry(dataDir, {
    category: 'characters', name: 'gemini猫猫', desc: '百褶裙、荷叶袖、堆堆袜',
  });
  addStudioEntryImage(dataDir, 'characters', cat.id, tinyImage);
  upsertStudioEntry(dataDir, { category: 'scenes', name: '书房', desc: '靠窗的木书桌' });
  return {
    dataDir,
    library: scanStudioLibrary(dataDir),
    presets: defaultStudioPresets(),
    profile: { ...defaultStudioImggenSettings().profiles[0], backend: 'comfyui', comfyArch: 'qwen' },
    prompt: '猫猫坐在书桌旁，托着腮读书',
    characters: ['gemini猫猫'],
    maxRefs: 6,
  };
}

test('Qwen 默认直写，人物和场景描述均不自动追加', (t) => {
  const input = makeInput(t);
  const result = composeLocalDrawPrompt({ ...input, scene: '书房' });
  assert.equal(result.promptMode, 'direct');
  assert.ok(result.prompt.startsWith(input.prompt));
  assert.doesNotMatch(result.prompt, /百褶裙|靠窗的木书桌/);
  assert.match(result.prompt, /<image1>.*gemini猫猫/);
});

test('Qwen 显式追加描述时，相册换装只保留非人物描述和用户说明', (t) => {
  const input = makeInput(t);
  input.profile.comfyPromptMode = 'append_desc';
  const { prompt, refs } = composeLocalDrawPrompt({
    ...input, scene: '书房', extraRefs: [{ ...galleryOutfit, note: '保留腰间蝴蝶结' }],
  });
  assert.equal(refs.length, 2);
  assert.match(prompt, /托着腮读书/);
  assert.match(prompt, /靠窗的木书桌/);
  assert.doesNotMatch(prompt, /百褶裙|荷叶袖|堆堆袜|img-.*\.png|Reference mapping/);
  assert.match(prompt, /完全换穿<image2>中的服装与配饰/);
  assert.match(prompt, /忽略<image1>原本的衣服/);
  assert.match(prompt, /不要复制<image2>的脸/);
  assert.match(prompt, /保留腰间蝴蝶结/);
});

test('Qwen 英文换装映射去除文件名并明确忽略原服装', (t) => {
  const input = makeInput(t);
  const { prompt } = composeLocalDrawPrompt({
    ...input, prompt: 'Read a book at the desk.', extraRefs: [galleryOutfit],
  });
  assert.match(prompt, /desk\.\nReference mapping \(.*<image1>.*<image2>: outfit reference/);
  assert.match(prompt, /ignore the original clothing in the character reference/);
  assert.match(prompt, /do not copy the face from <image2>/);
  assert.doesNotMatch(prompt, /img-.*\.png/);
});

test('只有服装图时保留无图人物的描述，不把服装图当作人物图', (t) => {
  const input = makeInput(t);
  input.profile.comfyPromptMode = 'append_desc';
  upsertStudioEntry(input.dataDir, { category: 'characters', name: '同桌', desc: '短发戴眼镜' });
  input.library = scanStudioLibrary(input.dataDir);
  const { prompt } = composeLocalDrawPrompt({
    ...input, characters: ['同桌'], extraRefs: [{ ...galleryOutfit, label: '蓝格洋装' }],
  });
  assert.match(prompt, /短发戴眼镜/);
  assert.match(prompt, /完全换穿<image1>.*蓝格洋装/);
  assert.doesNotMatch(prompt, /忽略<image1>/);
});

test('未换装时仅跳过有图的人物，禁用参考图后恢复人物描述', (t) => {
  const input = makeInput(t);
  input.profile.comfyPromptMode = 'append_desc';
  upsertStudioEntry(input.dataDir, { category: 'characters', name: '同桌', desc: '短发戴眼镜' });
  input.library = scanStudioLibrary(input.dataDir);
  input.characters = ['gemini猫猫', '同桌'];
  const { prompt } = composeLocalDrawPrompt(input);
  assert.doesNotMatch(prompt, /百褶裙/);
  assert.match(prompt, /短发戴眼镜/);
  input.profile.comfyUseRefs = false;
  assert.match(composeLocalDrawPrompt(input).prompt, /百褶裙/);
});

test('自定义多图工作流换穿素材库服装时保留服装描述，跳过所有人物描述', (t) => {
  const input = makeInput(t);
  input.profile = { ...input.profile, comfyArch: 'custom', comfyUseRefs: true, comfyPromptMode: 'append_desc' };
  const outfit = upsertStudioEntry(input.dataDir, { category: 'outfits', name: '礼服', desc: '深蓝色长裙' });
  addStudioEntryImage(input.dataDir, 'outfits', outfit.id, tinyImage);
  upsertStudioEntry(input.dataDir, { category: 'characters', name: '同桌', desc: '格纹衬衫' });
  input.library = scanStudioLibrary(input.dataDir);
  const { prompt } = composeLocalDrawPrompt({ ...input, characters: ['gemini猫猫', '同桌'], outfits: ['礼服'] });
  assert.match(prompt, /深蓝色长裙/);
  assert.match(prompt, /完全换穿<image2>/);
  assert.doesNotMatch(prompt, /百褶裙|格纹衬衫/);
});

test('中文重绘按底图顺延编号，姿势和构图由各自的参考图决定', (t) => {
  const input = makeInput(t);
  const { prompt } = composeLocalDrawPrompt({
    ...input, hasInitImage: true,
    extraRefs: [
      { ...galleryOutfit, purpose: 'pose', label: '托腮坐姿', note: '左手托腮' },
      { ...galleryOutfit, purpose: 'composition' },
      { ...galleryOutfit, purpose: 'style' },
      { ...galleryOutfit, purpose: 'scene' },
    ],
  });
  assert.match(prompt, /基于<image1>重绘/);
  assert.match(prompt, /<image2>.*gemini猫猫/);
  assert.match(prompt, /严格采用<image3>的身体姿势与动作.*不要复制<image3>的脸和服装/);
  assert.match(prompt, /托腮坐姿.*左手托腮/);
  assert.match(prompt, /<image4>的构图与机位/);
  assert.match(prompt, /<image5>的画风与光影/);
  assert.match(prompt, /<image6>的背景环境/);
  assert.doesNotMatch(prompt, /重新构图|Reference mapping/);
});
