import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { companionDefaults } from '../src/config.ts';
import { buildSegmentMomentText } from '../src/life/planner.ts';
import { readCapabilities, writeCapabilities } from '../src/life/store.ts';
import { formatCloudHttpError, resolveCloudSize, resolveCloudStyle, resolveCloudUrls } from '../src/studio/cloud-provider.ts';
import { composeCloudDrawPrompt } from '../src/studio/compose.ts';
import { executeStudioDraw, handleImggenTool } from '../src/studio/imggen-service.ts';
import {
  deleteGalleryRecord,
  getSecretMasks,
  readGalleryImageDataUrl,
  readGalleryRecords,
  readImggenSecrets,
  readImggenSettings,
  resolveProfileApiKey,
  resolveProfileKeyStatuses,
  saveProfileApiKey,
  writeImggenSettings,
} from '../src/studio/imggen-store.ts';
import { addStudioEntryImage, scanStudioLibrary, upsertStudioEntry } from '../src/studio/library.ts';
import { readStudioPresets, writeStudioPresets } from '../src/studio/presets.ts';
import { deliverImagesToQq, parseQqTarget } from '../src/studio/qq-sender.ts';
import { wearOutfit } from '../src/studio/wardrobe.ts';
import { CompanionWorld } from '../src/world.ts';

const TINY_PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const TINY_PNG_DATA_URL = `data:image/png;base64,${TINY_PNG_B64}`;

function makeTempDir(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

test('云端地址展开、端点补全与协议风格识别覆盖主流服务商', () => {
  const ark = resolveCloudUrls('ark');
  assert.equal(ark.generate, 'https://ark.cn-beijing.volces.com/api/v3/images/generations');

  const dash = resolveCloudUrls('bailian');
  assert.equal(dash.generate, 'https://dashscope.aliyuncs.com/compatible-mode/v1/images/generations');
  assert.equal(dash.edits, null);

  const relay = resolveCloudUrls('https://relay.example.com/v1');
  assert.equal(relay.generate, 'https://relay.example.com/v1/images/generations');
  assert.equal(relay.edits, 'https://relay.example.com/v1/images/edits');
  assert.equal(relay.chat, 'https://relay.example.com/v1/chat/completions');

  assert.equal(
    resolveCloudStyle({
      id: 'g',
      name: 'g',
      backend: 'cloud',
      endpoint: 'https://generativelanguage.googleapis.com/v1beta',
      model: 'gemini-2.5-flash-image',
      requestStyle: 'auto',
      refMode: 'auto',
      size: '1:1',
      maxRefs: 4,
      timeoutSec: 60,
      extraBody: '',
      extraHeaders: '',
      watermark: false,
    }),
    'gemini',
  );
  assert.equal(
    resolveCloudStyle({
      id: 'c',
      name: 'c',
      backend: 'cloud',
      endpoint: 'https://relay.example.com/v1/chat/completions',
      model: 'gpt-4o-image',
      requestStyle: 'auto',
      refMode: 'auto',
      size: '1024x1024',
      maxRefs: 4,
      timeoutSec: 60,
      extraBody: '',
      extraHeaders: '',
      watermark: false,
    }),
    'chat',
  );

  // 验证 Cloudflare 524 HTML 错误翻成人话，不再吐出 <!DOCTYPE html>
  const err524 = formatCloudHttpError(
    'https://newapi.0z.hk/v1/images/edits',
    524,
    '<!DOCTYPE html><!--[if lt IE 7]><html>524 A Timeout Occurred</html>',
    true,
  );
  assert.ok(err524.includes('Cloudflare 网关超时'));
  assert.ok(!err524.includes('<!DOCTYPE html>'));
});

test('关键词词表、衣柜当前穿搭自动联动与参考图排序拼词', () => {
  const dir = makeTempDir('cw-studio-compose-');
  try {
    const presets = readStudioPresets(dir);
    assert.ok(presets.situations.length >= 6);
    assert.ok(presets.lights.length >= 6);

    const updated = writeStudioPresets(dir, {
      ...presets,
      shots: [...presets.shots, { id: 'cat-pov', name: '猫猫俯拍', text: '略微仰头看着镜头的近距离视角' }],
    });
    assert.ok(updated.shots.some((s) => s.name === '猫猫俯拍'));

    const ch = upsertStudioEntry(dir, {
      category: 'characters',
      name: 'Gemini猫猫',
      desc: '蓝紫长发、粉金异色瞳、猫耳猫尾',
      expressions: '开心时尾巴会翘起来晃',
    });
    addStudioEntryImage(dir, 'characters', ch.id, { dataUrl: TINY_PNG_DATA_URL, filename: 'front.png', setAsCover: true });

    const outfit = upsertStudioEntry(dir, {
      category: 'outfits',
      name: '星蓝舞台服',
      desc: '紫蓝层叠短裙配白色褶边袖',
    });
    addStudioEntryImage(dir, 'outfits', outfit.id, { dataUrl: TINY_PNG_DATA_URL, filename: 'dress.png', setAsCover: true });
    wearOutfit(dir, { outfit: '星蓝舞台服', by: 'owner' });

    const composed = composeCloudDrawPrompt({
      dataDir: dir,
      library: scanStudioLibrary(dir),
      presets: updated,
      prompt: '在窗边捧着热可可笑眯眯看过来',
      characters: ['Gemini猫猫'],
      situation: '雨天窗边',
      expression: '开心',
      shot: '猫猫俯拍',
      currentWardrobeOutfit: '星蓝舞台服',
      maxRefs: 6,
      redrawDiscipline: true,
    });

    assert.equal(composed.refs.length, 2);
    assert.equal(composed.refs[0].category, 'characters');
    assert.equal(composed.refs[1].category, 'outfits');
    assert.ok(composed.outfitNote.includes('衣柜此刻穿着'));
    assert.ok(composed.prompt.includes('图1：人物「Gemini猫猫」'));
    assert.ok(composed.prompt.includes('图2：服饰「星蓝舞台服」'));
    assert.ok(composed.prompt.includes('不要照搬参考图里的站姿'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('云端生图端到端闭环（OpenAI JSON + Chat 多模态 + 相册持久化 + 密钥隔离 + QQ 通道）', async () => {
  const dir = makeTempDir('cw-studio-e2e-');
  const qqMirrorDir = join(dir, 'qq-images');
  const onebotCalls: Array<{ url: string; body: Record<string, unknown> }> = [];

  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const bodyText = Buffer.concat(chunks).toString('utf8');
      const parsed = bodyText ? (JSON.parse(bodyText) as Record<string, unknown>) : {};
      const url = req.url || '';

      if (url.endsWith('/images/generations')) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ data: [{ b64_json: TINY_PNG_B64 }] }));
        return;
      }
      if (url.endsWith('/chat/completions')) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: `画好啦！\n![art](data:image/png;base64,${TINY_PNG_B64})`,
                },
              },
            ],
          }),
        );
        return;
      }
      if (url.endsWith('/send_private_msg')) {
        onebotCalls.push({ url, body: parsed });
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ status: 'ok', retcode: 0, data: { message_id: 999 } }));
        return;
      }
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'not found' }));
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const settings = readImggenSettings(dir);
    writeImggenSettings(dir, {
      ...settings,
      activeProfileId: 'mock-openai',
      profiles: [
        {
          id: 'mock-openai',
          name: '测试 OpenAI',
          backend: 'cloud',
          endpoint: `${baseUrl}/v1`,
          model: 'gpt-image-1',
          requestStyle: 'openai',
          refMode: 'json',
          size: '1024x1024',
          maxRefs: 4,
          timeoutSec: 30,
          extraBody: '',
          extraHeaders: '',
          watermark: false,
        },
        {
          id: 'mock-chat',
          name: '测试 Chat 中转',
          backend: 'cloud',
          endpoint: `${baseUrl}/v1`,
          model: 'gemini-image',
          requestStyle: 'chat',
          refMode: 'json',
          size: '1024x1024',
          maxRefs: 4,
          timeoutSec: 30,
          extraBody: '',
          extraHeaders: '',
          watermark: false,
        },
      ],
      qq: {
        mode: 'onebot',
        onebotUrl: baseUrl,
        autoDiscoverSnowluma: false,
        snowlumaConfigDir: '',
        defaultTarget: 'private:123456',
        autoSend: true,
        qqImageDir: qqMirrorDir,
      },
    });

    const masks = saveProfileApiKey(dir, 'mock-openai', 'sk-test-1234567890');
    saveProfileApiKey(dir, 'mock-chat', 'sk-chat-9876543210');
    assert.equal(masks['mock-openai'], 'sk-t…7890');
    assert.equal(getSecretMasks(readImggenSecrets(dir)).profileKeyMasks['mock-openai'], 'sk-t…7890');

    // 测试自定义环境变量回退读取
    const envTestVar = 'CW_TEST_CUSTOM_KEY_VAR';
    process.env[envTestVar] = 'env-secret-99998888';
    try {
      assert.equal(resolveProfileApiKey(dir, 'unregistered-profile', envTestVar), 'env-secret-99998888');
      const statuses = resolveProfileKeyStatuses(dir, [
        { ...readImggenSettings(dir).profiles[0], id: 'unregistered-profile', apiKeyEnv: envTestVar },
      ]);
      assert.equal(statuses['unregistered-profile'].source, 'env');
      assert.ok(statuses['unregistered-profile'].label.includes(envTestVar));
    } finally {
      delete process.env[envTestVar];
    }

    // 1. OpenAI JSON 出图并自动通过 OneBot 发 QQ
    const r1 = await executeStudioDraw(dir, {
      prompt: '一只蓝紫发色猫娘在书桌边冲着镜头挥手',
      source: 'tool',
    });
    assert.equal(r1.ok, true);
    assert.equal(r1.records.length, 1);
    assert.equal(onebotCalls.length, 1);
    assert.equal(onebotCalls[0].body.user_id, 123456);

    const preview = readGalleryImageDataUrl(dir, r1.records[0].id);
    assert.equal(preview.ok, true);

    // 2. 切到 Chat 多模态中转协议出图，测试自定义 galleryDir 与 returnBlobToSession 审图提示
    const customGalleryDir = join(dir, 'my-custom-photos');
    const savedCfg = writeImggenSettings(dir, {
      ...readImggenSettings(dir),
      galleryDir: customGalleryDir,
      returnBlobToSession: true,
      compressRefs: false,
      compressRefMaxEdge: 1536,
    });
    assert.equal(savedCfg.compressRefs, false);
    assert.equal(savedCfg.compressRefMaxEdge, 1536);
    const r2 = await executeStudioDraw(dir, {
      prompt: '午后窗边发呆',
      profileId: 'mock-chat',
      sendQq: false,
      source: 'tool',
    });
    assert.equal(r2.ok, true);
    assert.equal(readGalleryRecords(dir).length, 2);
    assert.ok(r2.blobs && r2.blobs.length === 1);
    assert.ok(r2.message.includes('pet_say'));
    const localResend = await handleImggenTool(dir, { action: 'resend', to: 'local', file: r2.records[0].filename });
    assert.ok(typeof localResend === 'object' && localResend.blobs && localResend.blobs.length === 1);
    const p2 = readGalleryImageDataUrl(dir, r2.records[0].id);
    assert.equal(p2.ok, true);
    if (p2.ok) {
      assert.ok(p2.absPath.startsWith(customGalleryDir));
    }
    // 切换目录后，前面默认目录生成的 r1 依然能正常读取
    assert.equal(readGalleryImageDataUrl(dir, r1.records[0].id).ok, true);

    // 3. 测试 QQ mirror 模式
    assert.deepEqual(parseQqTarget('group:88888'), { kind: 'group', id: '88888' });
    const mirrorRes = await deliverImagesToQq({
      qq: {
        mode: 'mirror',
        onebotUrl: baseUrl,
        autoDiscoverSnowluma: false,
        snowlumaConfigDir: '',
        defaultTarget: '',
        autoSend: true,
        qqImageDir: qqMirrorDir,
      },
      onebotToken: '',
      images: [{ bytes: Buffer.from(TINY_PNG_B64, 'base64'), filePath: preview.ok ? preview.absPath : '' }],
    });
    assert.equal(mirrorRes.ok, true);
    assert.ok(mirrorRes.mirrorTags?.[0]?.startsWith('[图片:'));
    assert.ok(existsSync(join(qqMirrorDir, r1.records[0].filename)));

    // 4. 删除相册条目
    assert.equal(deleteGalleryRecord(dir, r1.records[0].id), true);
    assert.equal(readGalleryRecords(dir).length, 1);

    // 5. 工具 keywords 与 list
    const kwText = await handleImggenTool(dir, { action: 'keywords' });
    assert.ok(typeof kwText === 'string' && kwText.includes('情境 situation'));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(dir, { recursive: true, force: true });
  }
});

test('内置生图开关、能力槽 builtin 联动与 CompanionWorld 面板 RPC', async () => {
  const dir = makeTempDir('cw-studio-imggen-world-');
  try {
    const caps = readCapabilities(dir);
    const imggenSlot = caps.slots.find((s) => s.slot === 'imggen');
    assert.ok(imggenSlot);
    assert.equal(imggenSlot.builtinAvailable, true);

    const savedCaps = writeCapabilities(dir, {
      ...caps,
      slots: caps.slots.map((s) => (s.slot === 'imggen' ? { ...s, provider: 'builtin' } : s)),
    });

    const momentOff = buildSegmentMomentText({
      date: '2026-12-07',
      nowHm: '15:00',
      reason: 'advance',
      current: { start: '15:00', end: '16:30', activity: '公园逛街', category: 'outing', location: '樱花公园' },
      capabilities: savedCaps,
      builtinFlags: { imggen: false },
    });
    assert.ok(!momentOff.includes('companion_draw'));

    const momentOn = buildSegmentMomentText({
      date: '2026-12-07',
      nowHm: '15:00',
      reason: 'advance',
      current: { start: '15:00', end: '16:30', activity: '公园逛街', category: 'outing', location: '樱花公园' },
      capabilities: savedCaps,
      builtinFlags: { imggen: true },
    });
    assert.ok(momentOn.includes('companion_draw'));

    const cfg = { ...companionDefaults(), enabled: true, builtinImggenEnabled: false };
    const world = new CompanionWorld({
      dataDir: dir,
      cfg,
      persist: (patch) => Object.assign(cfg, patch),
    } as never);

    assert.equal(world.tools().some((t) => t.name === 'companion_draw'), false);
    const dashOff = (await world.webUi().invoke!('life', 'dashboard', [])) as { builtins?: { imggen?: boolean } };
    assert.equal(dashOff.builtins?.imggen, false);

    cfg.builtinImggenEnabled = true;
    assert.equal(world.tools().some((t) => t.name === 'companion_draw'), true);
    const dashOn = (await world.webUi().invoke!('life', 'dashboard', [])) as { builtins?: { imggen?: boolean } };
    assert.equal(dashOn.builtins?.imggen, true);

    const ov = (await world.webUi().invoke!('life', 'studio_imggen_overview', [])) as {
      settings: { profiles: unknown[] };
      presets: { situations: unknown[] };
    };
    assert.ok(ov.settings.profiles.length >= 2);
    assert.ok(ov.presets.situations.length >= 6);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('云端全协议尺寸智能适配与 profiles 默认尺寸提示', async () => {
  const baseProfile = {
    id: 'p',
    name: 'test',
    backend: 'cloud' as const,
    endpoint: 'https://ark.cn-beijing.volces.com/api/v3',
    model: 'doubao-seedream-5-5-261028',
    requestStyle: 'openai' as const,
    refMode: 'auto' as const,
    size: '1080x1920',
    maxRefs: 6,
    timeoutSec: 120,
    extraBody: '',
    extraHeaders: '',
  };

  // 1. 火山 Seedream：比例与口语换算为高清晰 WxH，2K 保留原样
  assert.equal(resolveCloudSize('16:9', baseProfile, 'openai'), '1920x1080');
  assert.equal(resolveCloudSize('横版', baseProfile, 'openai'), '1920x1080');
  assert.equal(resolveCloudSize('竖版', baseProfile, 'openai'), '1080x1920');
  assert.equal(resolveCloudSize('3:4', baseProfile, 'openai'), '1248x1664');
  assert.equal(resolveCloudSize('方图', baseProfile, 'openai'), '1440x1440');
  assert.equal(resolveCloudSize('2K', baseProfile, 'openai'), '2K');

  // 2. OpenAI gpt-image-*（含中转站 /images/edits）：吸附到官方合法尺寸集合
  const gptProfile = { ...baseProfile, endpoint: 'https://newapi.0z.hk/v1', model: 'gpt-image-2', refMode: 'edits' as const };
  assert.equal(resolveCloudSize('16:9', gptProfile, 'openai'), '1536x1024');
  assert.equal(resolveCloudSize('1920x1080', gptProfile, 'openai'), '1536x1024');
  assert.equal(resolveCloudSize('横图', gptProfile, 'openai'), '1536x1024');
  assert.equal(resolveCloudSize('3:4', gptProfile, 'openai'), '1024x1536');
  assert.equal(resolveCloudSize('1080x1920', gptProfile, 'openai'), '1024x1536');
  assert.equal(resolveCloudSize('1:1', gptProfile, 'openai'), '1024x1024');
  assert.equal(resolveCloudSize('auto', gptProfile, 'openai'), 'auto');

  // 3. Google Gemini 原生：像素自动吸附到标准 aspectRatio
  const gemProfile = { ...baseProfile, endpoint: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.5-flash-image-preview' };
  assert.equal(resolveCloudSize('1920x1080', gemProfile, 'gemini'), '16:9');
  assert.equal(resolveCloudSize('1080x1920', gemProfile, 'gemini'), '9:16');
  assert.equal(resolveCloudSize('3:4', gemProfile, 'gemini'), '3:4');
  assert.equal(resolveCloudSize('横版', gemProfile, 'gemini'), '16:9');

  // 4. 阿里百炼 DashScope：比例换算并转为 * 分隔
  const bailianProfile = { ...baseProfile, endpoint: 'bailian', model: 'wanx2.1-t2i-turbo' };
  assert.equal(resolveCloudSize('16:9', bailianProfile, 'openai'), '1344*768');
  assert.equal(resolveCloudSize('3:4', bailianProfile, 'openai'), '896*1152');

  // 5. companion_draw(action="profiles") 展示默认尺寸与 size 参数覆盖说明
  const dir = makeTempDir('cw-imggen-size-');
  try {
    const profilesText = await handleImggenTool(dir, { action: 'profiles' });
    assert.equal(typeof profilesText, 'string');
    assert.ok(String(profilesText).includes('默认尺寸'));
    assert.ok(String(profilesText).includes('size 参数'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
