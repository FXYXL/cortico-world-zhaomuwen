import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { companionDefaults } from '../src/config.ts';
import { StudioComfyQueue } from '../src/studio/comfy-queue.ts';
import { mergeComfyLoras } from '../src/studio/comfy-workflow.ts';
import { readStudioPresets, writeStudioPresets } from '../src/studio/presets.ts';
import { inspectLoraTriggerFromDisk, readLoraCatalog, writeLoraCatalog } from '../src/studio/comfy-lora-meta.ts';
import {
  buildImggenEnvLine, collectGalleryToLibrary, executeStudioDraw, handleImggenTool, parseExtraLoras, parseToolExtraRefs, previewStudioDrawPrompt,
} from '../src/studio/imggen-service.ts';
import {
  readImggenSettings, saveProfileApiKey, studioGalleryIndexPath, writeImggenSettings,
} from '../src/studio/imggen-store.ts';
import { upsertStudioEntry } from '../src/studio/library.ts';
import { addCustomRef, updateCustomRef } from '../src/studio/ref-library.ts';
import { CompanionWorld } from '../src/world.ts';

const chinese = '清晨的阳光穿过窗帘，  在木桌上留下斑驳的光影。\n\n'.repeat(230) + '正向末尾：窗台的蓝铃花';
const english = 'Soft light  falls on the wooden desk.\n\n'.repeat(120) + 'FINAL BLUEBELL';
const negative = '避免过曝，  avoid harsh shadows.\n'.repeat(80) + '负向末尾 NO WATERMARK';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const profiles = [
  { id: 'cloud', name: '云端', backend: 'cloud', endpoint: 'https://mock.invalid/v1', model: 'mock', requestStyle: 'openai' },
  { id: 'local', name: '本地', backend: 'comfyui', comfyArch: 'illustrious', comfyDefaultModel: 'test.safetensors', comfyNegative: 'blurry' },
];

function multiline(text: string) {
  return '  ' + text.replaceAll('\n', '\r\n') + '\r\n ';
}

function setup(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'studio-long-prompt-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'private-companion');
  writeImggenSettings(dir, { profiles, returnBlobToSession: false });
  return dir;
}

for (const profileId of ['cloud', 'local']) {
  test(`${profileId} 预览完整保留中英文长段落、空行和负向词`, (t) => {
    const dir = setup(t);
    for (const prompt of [chinese, english]) {
      const preview = previewStudioDrawPrompt(dir, { profileId, prompt: multiline(prompt), negative: multiline(negative) });
      if (profileId === 'cloud') {
        assert.equal(preview.prompt, `【画面】${prompt}\n【避免出现】${negative}`);
        assert.equal(preview.negative, negative);
      } else {
        assert.equal(preview.prompt, prompt);
        assert.equal(preview.negative, `blurry, ${negative}`);
      }
    }
  });
}

test('档案、画风和 LoRA 长提示词保存后重新读取仍与原文一致', (t) => {
  const dir = setup(t);
  const trigger = 'soft  lighting '.repeat(90) + '\nTRIGGER END';
  const guide = chinese + '写词指南末尾';
  const hint = english + ' STYLE END';
  const saved = writeImggenSettings(dir, {
    profiles: [{
      ...profiles[1],
      comfyPositivePrefix: multiline(chinese),
      comfyPositiveSuffix: multiline(english),
      comfyNegative: multiline(negative),
      comfyPromptGuide: multiline(guide),
      comfyDefaultLoras: [{ file: 'light.safetensors', strength: 1, trigger: multiline(trigger) }],
    }],
    stylePresets: [{ id: 'ink', name: '水墨', promptHint: multiline(hint), loras: { qwen: { trigger: multiline(trigger) } } }],
  });
  const settings = readImggenSettings(dir);
  assert.deepEqual(settings, saved);
  const profile = settings.profiles[0];
  assert.equal(profile.comfyPositivePrefix, chinese);
  assert.equal(profile.comfyPositiveSuffix, english);
  assert.equal(profile.comfyNegative, negative);
  assert.equal(profile.comfyPromptGuide, guide);
  assert.ok(buildImggenEnvLine(dir).includes(guide));
  assert.equal(profile.comfyDefaultLoras?.[0].trigger, trigger);
  assert.equal(settings.stylePresets?.[0].promptHint, hint);
  assert.equal(settings.stylePresets?.[0].loras.qwen.trigger, trigger);
  assert.equal(parseExtraLoras([{ file: 'light.safetensors', trigger: multiline(trigger) }])[0].trigger, trigger);
  const preview = previewStudioDrawPrompt(dir, { prompt: '水边', style: 'ink' });
  assert.equal(preview.prompt, [chinese, trigger, '水边', hint, english].join(', '));
  assert.equal(preview.negative, negative);
});

test('素材库描述、绑定激活词和 LoRA 词典的长文本完整参与拼词', (t) => {
  const dir = setup(t);
  const trigger = 'misty  morning '.repeat(90) + 'END';
  upsertStudioEntry(dir, {
    category: 'scenes', name: '书房', desc: multiline(chinese),
    loras: { illustrious: { file: '', trigger: multiline(trigger) } },
  });
  writeLoraCatalog(dir, { 'light.safetensors': { trigger: multiline(english) } });
  const input = { prompt: '窗边', scene: '书房' };
  assert.ok(previewStudioDrawPrompt(dir, input).prompt.includes(chinese));
  const preview = previewStudioDrawPrompt(dir, {
    ...input, profileId: 'local', extraLoras: [{ file: 'light.safetensors' }],
  });
  assert.ok(preview.prompt.includes(trigger));
  assert.ok(preview.prompt.includes(english));
});

test('WebUI 预览同时保留参考图库长描述和本次补充说明', async (t) => {
  const dir = setup(t);
  const ref = addCustomRef(dir, { title: '光影', bytes: png, desc: multiline(chinese) });
  assert.equal(ref.desc, chinese);
  assert.equal(parseToolExtraRefs([{ source: ref.id, desc: multiline(chinese) }])[0].note, chinese);
  updateCustomRef(dir, ref.id, { desc: multiline(english) });
  const cfg = { ...companionDefaults(), enabled: true, builtinImggenEnabled: true };
  const world = new CompanionWorld({ dataDir: join(dir, '..'), cfg, persist: () => {} } as never);
  const preview = await world.webUi().invoke!('life', 'studio_imggen_preview_prompt', [{
    prompt: '窗边', extraRefs: [{ refId: ref.id, note: multiline(chinese) }],
  }]) as { prompt: string };
  assert.ok(preview.prompt.includes(english));
  assert.ok(preview.prompt.includes(chinese));
});

test('companion_draw 发出的提示词和相册落盘原文与预览一致', async (t) => {
  const dir = setup(t);
  saveProfileApiKey(dir, 'cloud', 'mock-key');
  let cloudPrompt = '';
  let localPrompt = '';
  let localNegative = '';
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    switch (new URL(url).pathname) {
      case '/v1/images/generations':
        cloudPrompt = JSON.parse(String(init.body)).prompt;
        return Response.json({ data: [{ b64_json: png.toString('base64') }] });
      case '/system_stats': return Response.json({ devices: [] });
      case '/history': return Response.json({});
      case '/prompt': {
        const graph = JSON.parse(String(init.body)).prompt;
        localPrompt = graph['5'].inputs.text;
        localNegative = graph['6'].inputs.text;
        return Response.json({ prompt_id: 'job' });
      }
      case '/history/job': return Response.json({ job: { outputs: { '1': { images: [{ filename: 'test.png' }] } } } });
      case '/view': return new Response(png, { headers: { 'content-type': 'image/png' } });
      default: throw new Error(`未预期的请求：${url}`);
    }
  });
  for (const profile of ['cloud', 'local']) {
    const input = { prompt: multiline(chinese), negative: multiline(negative) };
    const preview = previewStudioDrawPrompt(dir, { profileId: profile, ...input });
    const result = await handleImggenTool(dir, { action: 'draw', profile, ...input });
    assert.equal(typeof result, 'string', JSON.stringify(result));
    const [record] = JSON.parse(readFileSync(studioGalleryIndexPath(dir), 'utf8'));
    assert.equal(record.prompt, chinese);
    assert.equal(record.composedPrompt, preview.prompt);
    assert.equal(profile === 'cloud' ? cloudPrompt : localPrompt, preview.prompt);
  }
  assert.equal(localNegative, `blurry, ${negative}`);
  const [record] = JSON.parse(readFileSync(studioGalleryIndexPath(dir), 'utf8'));
  for (const desc of ['', multiline(english)]) {
    const res = collectGalleryToLibrary(dir, {
      category: 'scenes', galleryId: record.id, newName: desc ? '客厅' : '阳台', desc,
    });
    assert.equal(res.entry.desc, desc ? english : chinese);
  }
});

test('填词每组保留两百条，长描写、别名、场景和激活词备注均可读回', (t) => {
  const dir = setup(t);
  const long = '晨'.repeat(130);
  const situations = Array.from({ length: 201 }, (_, i) => ({
    id: 'row' + i, name: long, aliases: [long], scene: long, outfit: long, light: long,
    desc: i === 199 ? multiline(chinese) : '', text: i === 199 ? multiline(english) : '',
  }));
  writeStudioPresets(dir, { situations });
  const items = readStudioPresets(dir).situations;
  assert.equal(items.length, 200);
  assert.deepEqual(items[199], {
    id: 'row199', name: long.slice(0, 80), aliases: [long.slice(0, 64)], scene: long.slice(0, 120),
    outfit: long.slice(0, 120), light: long.slice(0, 120), desc: chinese, text: english,
  });
  writeLoraCatalog(dir, { 'sun.safetensors': { note: multiline(chinese) } });
  assert.equal(readLoraCatalog(dir)['sun.safetensors'].note, chinese);
  for (const ext of ['.info', '.civitai.info']) {
    const base = join(dir, 'sun' + ext);
    writeFileSync(base + '.safetensors', '');
    writeFileSync(base + ext, JSON.stringify({ trainedWords: ['光', '光 ', '风', '雨', '云', '雾', english] }));
    assert.equal(inspectLoraTriggerFromDisk(base + '.safetensors'), '光, 风, 雨, 云, 雾, ' + english);
  }
});

test('路径分隔符和大小写变化时同一 LoRA 仅挂一次，后层调权且拼词仍按层去重', (t) => {
  const dir = setup(t);
  const defaults = [{ file: 'Light\\Sun.safetensors', strength: 1, trigger: 'gold, Warm' }];
  const extraLoras = parseExtraLoras(['light/sun.safetensors:0.55:warm, dusk']);
  assert.deepEqual(mergeComfyLoras([defaults, extraLoras], 'custom'), [
    { file: 'light/sun.safetensors', strength: 0.55, trigger: 'gold, Warm, dusk' },
  ]);
  writeImggenSettings(dir, { profiles: [{ ...profiles[1], comfyDefaultLoras: defaults }] });
  const preview = previewStudioDrawPrompt(dir, { prompt: '余晖', extraLoras });
  assert.match(preview.prompt, /gold, Warm, dusk/);
});

test('本地和云端同步异步均在落盘后通知一次，回调抛错不影响成图', { timeout: 30000 }, async (t) => {
  const dir = setup(t);
  saveProfileApiKey(dir, 'cloud', 'mock-key');
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    switch (new URL(url).pathname) {
      case '/v1/images/generations': return Response.json({ data: [{ b64_json: png.toString('base64') }] });
      case '/system_stats': return Response.json({ devices: [] });
      case '/history': return Response.json({});
      case '/prompt': return Response.json({ prompt_id: 'job' });
      case '/history/job': return Response.json({ job: { outputs: { '1': { images: [{ filename: 'test.png' }] } } } });
      case '/view': return new Response(png, { headers: { 'content-type': 'image/png' } });
      default: throw new Error('未预期的请求：' + url);
    }
  });
  for (const profileId of ['local', 'cloud']) {
    for (const asyncMode of [false, true]) {
      const source = asyncMode ? 'tool' : 'panel';
      const prompt = profileId + source;
      const saved: unknown[] = [];
      const done = Promise.withResolvers<boolean>();
      const response = await executeStudioDraw(dir, { profileId, asyncMode, source, prompt }, {
        queue: new StudioComfyQueue(),
        onAsyncDone: (event) => done.resolve(event.ok),
        onImagesSaved(records, ctx) {
          const [latest] = JSON.parse(readFileSync(studioGalleryIndexPath(dir), 'utf8'));
          saved.push({ ...ctx, count: records.length, stored: latest.id === records[0].id });
          throw new Error('模拟联动写入失败');
        },
      });
      assert.ok(response.ok, response.message);
      if (asyncMode) {
        assert.ok(response.queued);
        assert.ok(await done.promise);
      }
      assert.deepEqual(saved, [{ prompt, source, count: 1, stored: true }]);
    }
  }
});
