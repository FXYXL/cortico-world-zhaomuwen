import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { COMPANION_WORLD } from '../src/definition.ts';
import { TurnScheduler } from '../src/neighborhood/lounge/scheduler.ts';
import { NeighborhoodRuntime } from '../src/neighborhood/runtime.ts';
import {
  DEFAULT_NEIGHBORHOOD_BUDGET_CONFIG,
  type LocalNeighborhoodMeal,
  type LocalNeighborhoodTrip,
  type LoungeRoomState,
  type PublicMessage,
  type TurnGrant,
} from '../src/neighborhood/shared-types.ts';
import { neighborhoodTool } from '../src/neighborhood/tools.ts';
import { saveGalleryImage } from '../src/studio/imggen-store.ts';

const { create, defaults } = COMPANION_WORLD;

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const TINY_PNG_2 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

function temp(t: test.TestContext, prefix = 'zhaomu-r19-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}

async function until(ready: () => boolean, message: string) {
  for (let i = 0; i < 200 && !ready(); i++) await delay(20);
  assert.ok(ready(), message);
}

async function makePeerNode(root: string, name: string) {
  const privateDir = join(root, name);
  mkdirSync(privateDir, { recursive: true });
  const queue: any[] = [];
  const bubbles: any[] = [];
  const runtime = new NeighborhoodRuntime({
    privateDir,
    sharedDir: join(root, 'shared'),
    displayName: name,
    ownerName: '主人',
    host: {
      pushDeferred(event) {
        queue.push(event);
      },
      store: {
        latestCursor: () => bubbles.length,
        range: ({ fromCursor, toCursor }) => bubbles.filter(b => b.cursor >= fromCursor && (toCursor === undefined || b.cursor <= toCursor)),
      },
    },
    busy: () => false,
    change() {},
    error(err) {
      throw err instanceof Error ? err : new Error(String(err));
    },
  });
  await runtime.start();
  return {
    runtime,
    privateDir,
    queue,
    bubbles,
    say(text: string) {
      bubbles.push({
        source: 'desktop-pet',
        senderKey: 'desktop-pet.self',
        meta: { kind: 'say' },
        text,
        cursor: bubbles.length + 1,
      });
    },
    deliverNext(replyText?: string) {
      const ev = queue.shift();
      assert.ok(ev, `${name} 应收到发言授权事件`);
      const rendered = ev.render();
      assert.ok(rendered, `${name} 渲染授权不应为空`);
      runtime.speaker.settled(ev.meta.grantId, false);
      if (replyText !== undefined) this.say(replyText);
      runtime.speaker.end();
      return rendered;
    },
  };
}

async function pair(a: Awaited<ReturnType<typeof makePeerNode>>, b: Awaited<ReturnType<typeof makePeerNode>>) {
  const card = a.runtime.pairing.create();
  b.runtime.pairing.accept(card);
  a.runtime.pairing.confirm(card.inviteId, card.code);
  b.runtime.pairing.confirm(card.inviteId, card.code);
  a.runtime.pairing.poll();
  b.runtime.pairing.poll();
  a.runtime.transport.refreshPresence();
  b.runtime.transport.refreshPresence();
  await until(
    () => a.runtime.onlinePeers().some(p => p.peerId === b.runtime.snapshot().identity.peerId)
      && b.runtime.onlinePeers().some(p => p.peerId === a.runtime.snapshot().identity.peerId),
    '双方应建立在线连接',
  );
}

test('R19-1：口语直呼其名优先先手（长名优先防短名误命中），不改 mention_only 语义', t => {
  const members = [
    { peerId: 'p-short', displayName: '猫' },
    { peerId: 'p-cat', displayName: '猫猫' },
    { peerId: 'p-whale', displayName: '小鲸鱼' },
  ];
  const room: LoungeRoomState = { roomId: 'r1', hostId: 'p-short', roomSeq: 1, messages: [], members };
  const config = { ...DEFAULT_NEIGHBORHOOD_BUDGET_CONFIG, turnOrderMode: 'random' as const, maxFollowUpsPerRound: 0 };
  const seen: string[] = [];
  const scheduler = new TurnScheduler(
    'boot',
    () => ({ bootId: 'boot' }),
    (_, grant) => { if (grant) seen.push(grant.speakerId); },
    () => config,
  );
  // 即使随机先手偏向最后一位，正文明确叫了「猫猫」也会把猫猫排在第一先手，且不误命中「猫」。
  t.mock.method(Math, 'random', () => 0.99);
  const run = (text: string) => {
    seen.length = 0;
    const owner: PublicMessage = {
      id: randomUUID(), rootId: randomUUID(), roomSeq: ++room.roomSeq, role: 'owner',
      authorId: 'p-short', hop: 0, text, sentAt: Date.now(),
    };
    scheduler.begin(room, owner);
    while (scheduler.current(room.roomId)) {
      const cur = scheduler.current(room.roomId)!;
      scheduler.finish(room, cur.grantId, true);
    }
    return [...seen];
  };

  assert.deepEqual(run('好了吗，猫猫，再发一次啦~'), ['p-cat', 'p-whale', 'p-short']);
  // 提到全员时不改随机顺序。
  assert.deepEqual(run('猫、猫猫和小鲸鱼都在吗'), ['p-whale', 'p-short', 'p-cat']);
  // mention_only 模式仍严格只认 @ 点名。
  config.turnOrderMode = 'mention_only';
  assert.deepEqual(run('猫猫来一下'), []);
  assert.equal(room.recentTraces?.at(-1)?.stopReason, '仅回应点名模式（未点名成员）');
});

test('R19-2：首轮礼貌让话不计熔断且不掐断自动接话；手动续聊成功后自动平滑接回自由接话循环（方案 A）', async t => {
  const root = temp(t);
  const whale = await makePeerNode(root, '小鲸鱼');
  const cat = await makePeerNode(root, '猫猫');
  t.after(async () => { await whale.runtime.stop(); await cat.runtime.stop(); });
  await pair(whale, cat);
  for (const n of [whale, cat]) {
    n.runtime.invoke('neighborhood_budget_config_save', {
      turnOrderMode: 'fixed',
      fixedSpeakerOrder: [whale.runtime.snapshot().identity.peerId, cat.runtime.snapshot().identity.peerId],
      maxFollowUpsPerRound: 4,
      autoReplyCooldownSec: 0,
      roundTimeoutSec: 0,
    });
  }
  const room = whale.runtime.lounge.openPublic([cat.runtime.snapshot().identity.peerId]);
  await until(
    () => room.members.length === 2 && cat.runtime.lounge.rooms.get(room.roomId)?.members.length === 2,
    '双方应全部入座客厅',
  );

  // 主人发话没点名，按固定顺序小鲸鱼先手 -> 小鲸鱼礼貌让话（无气泡）-> 不记熔断 -> 猫猫首轮发言 -> 自动接力给小鲸鱼 hop:2 -> 猫猫 hop:3。
  whale.runtime.lounge.owner(room.roomId, '快发张新照片看看呀');
  await until(() => whale.queue.length === 1, '小鲸鱼应收到首轮先手授权');
  whale.deliverNext(undefined);
  assert.equal(whale.runtime.snapshot().budget.failures, 0, '多人房首轮礼貌让话绝不计熔断');
  assert.equal(room.lastSkips?.find(s => s.peerId === whale.runtime.snapshot().identity.peerId)?.reason, '礼貌让话');

  await until(() => cat.queue.length === 1, '猫猫应收到首轮顺位授权');
  cat.deliverNext('来咯来咯！新照片发出来啦~');

  // 关键断言：之前这里因 spoken.length < 2 直接卡死；现在必须立刻把 hop:2 递给小鲸鱼！
  await until(() => whale.queue.length === 1, '猫猫发完话后必须自动把接力棒递回给首轮礼貌让话的小鲸鱼');
  whale.deliverNext('收到了，画得真不错！');

  // 小鲸鱼 hop:2 夸完后，猫猫继续拿到 hop:3 接话！
  await until(() => cat.queue.length === 1, '小鲸鱼 hop:2 接话后应继续把 hop:3 递回猫猫');
  cat.deliverNext('嘿嘿，谢谢夸夸！');
  await until(() => room.messages.at(-1)?.text === '嘿嘿，谢谢夸夸！', '房主应收到猫猫的 hop:3 夸夸回复');

  // 主动结束本轮，再测试「方案 A」：手动续聊唤醒后平滑续接自动接话循环。
  whale.runtime.lounge.control(room.roomId, 'round_stop');
  assert.ok(room.recentTraces?.at(-1)?.endedAt !== undefined);
  whale.queue.length = 0;
  cat.queue.length = 0;

  whale.runtime.lounge.control(room.roomId, 'round_continue');
  await until(() => whale.queue.length === 1, '手动续聊先唤醒上次没发言的小鲸鱼');
  whale.deliverNext('对了，晚上咱们吃火锅吧？');

  // 方案 A 核心断言：手动续聊小鲸鱼说完后，自动把下一跳接力棒递给猫猫，且客机 valid(grant) 放行！
  await until(() => cat.queue.length === 1, '方案 A：手动续聊成功后应自动续接自由接话把接力棒递给猫猫');
  cat.deliverNext('好耶！我要加肥牛卷！');
  await until(() => room.messages.at(-1)?.text === '好耶！我要加肥牛卷！', '房主应收到方案 A 续接回复');

  // 当 maxFollowUpsPerRound = 0 时，手动续聊只补 1 句就正常收尾。
  whale.runtime.lounge.control(room.roomId, 'round_stop');
  whale.runtime.invoke('neighborhood_budget_config_save', { maxFollowUpsPerRound: 0 });
  whale.queue.length = 0;
  cat.queue.length = 0;
  whale.runtime.lounge.control(room.roomId, 'round_continue');
  await until(() => whale.queue.length === 1, '关闭自动接话时的手动续聊仍可唤醒');
  whale.deliverNext('那就这么定了。');
  await delay(60);
  assert.equal(cat.queue.length, 0);
  assert.equal(room.recentTraces?.at(-1)?.stopReason, '已完成手动续聊');
});

test('R19-3：lounge_chat 支持客机与房主发本机常规相册图、尊重人工审核且拦截非法路径/非 photo 资产，hd_asset 已声明且守恒 23 工具', async t => {
  assert.equal(COMPANION_WORLD.describe.tools.length, 23);
  assert.ok(COMPANION_WORLD.describe.events.some(e => e.type === 'companion.studio.hd_asset'));

  const root = temp(t);
  const whale = await makePeerNode(root, '小鲸鱼');
  const cat = await makePeerNode(root, '猫猫');
  t.after(async () => { await whale.runtime.stop(); await cat.runtime.stop(); });
  await pair(whale, cat);
  const room = whale.runtime.lounge.openPublic([cat.runtime.snapshot().identity.peerId]);
  await until(
    () => room.members.length === 2 && cat.runtime.lounge.rooms.get(room.roomId)?.members.length === 2,
    '双方应入座客厅',
  );

  // 在猫猫（客机）本机相册写一张常规照片 + 一张贴纸（非 photo 分类，不同像素防同秒哈希重名）。
  const { record: duoRec } = saveGalleryImage(cat.privateDir, TINY_PNG, 'png', {
    prompt: '合影', composedPrompt: '合影', keywords: {}, props: [], characters: [], outfits: [],
    model: 'local', backend: 'comfy', source: 'tool', refCount: 0, category: 'photo',
  });
  const { record: stickerRec } = saveGalleryImage(cat.privateDir, TINY_PNG_2, 'png', {
    prompt: '贴纸', composedPrompt: '贴纸', keywords: {}, props: [], characters: [], outfits: [],
    model: 'local', backend: 'comfy', source: 'tool', refCount: 0, category: 'sticker',
  });

  // 拒绝目录穿越和非 photo 分类资产。
  await assert.rejects(
    neighborhoodTool(cat.runtime, { action: 'lounge_chat', roomId: room.roomId, text: '偷图', file: '../secret.png' }),
    /不含路径/,
  );
  await assert.rejects(
    neighborhoodTool(cat.runtime, { action: 'lounge_chat', roomId: room.roomId, text: '发贴纸', file: stickerRec.filename }),
    /未在本机相册找到该常规照片/,
  );

  // 客机调 lounge_chat(file=duoRec.filename) 发图文 -> 房主收到并解密入缓存 -> 唤醒小鲸鱼看图。
  const toolReply = await neighborhoodTool(cat.runtime, {
    action: 'lounge_chat',
    roomId: room.roomId,
    text: '新画好的合影来咯！',
    file: duoRec.filename,
    caption: '咖啡厅合影',
  });
  assert.match(toolReply, /附 1 张图/);
  await until(() => room.messages.at(-1)?.text === '新画好的合影来咯！', '房主应落盘客机发来的图文消息');
  const lastMsg = room.messages.at(-1)!;
  assert.equal(lastMsg.images?.length, 1);
  assert.equal(lastMsg.images?.[0].caption, '咖啡厅合影');
  assert.equal(lastMsg.images?.[0].missing, undefined);
  assert.equal(whale.runtime.transport.media.has(lastMsg.images![0].mediaId), true);
  await until(() => whale.queue.length === 1, '带图 lounge_chat 应唤醒房主小鲸鱼看图回复');

  // 人工审核模式：带图 lounge_chat 进入草稿等待审核，且草稿包含图片附件。
  whale.runtime.lounge.control(room.roomId, 'round_stop');
  cat.runtime.pairing.save(whale.runtime.snapshot().identity.peerId, { publishMode: 'manual_confirm' });
  const pendingReply = await neighborhoodTool(cat.runtime, {
    action: 'lounge_chat',
    roomId: room.roomId,
    text: '待审带图发言',
    galleryId: duoRec.id,
  });
  assert.match(pendingReply, /待审草稿/);
  assert.equal(cat.runtime.speaker.drafts.length, 1);
  assert.equal(cat.runtime.speaker.drafts[0].images?.length, 1);

  // 验证异步生图完成回推（onAsyncDone）在近期有客厅活动时，会给出直接可调用的带 file 的 lounge_chat 引导。
  const worldDir = join(root, 'async-world');
  const pushed: Array<{ type?: string; text?: string }> = [];
  const asyncWorld = create({
    cfg: { ...defaults(), builtinNeighborhoodEnabled: true, neighborhoodSharedDir: join(root, 'shared-async'), proactiveEnabled: false },
    dataDir: worldDir, timezone: 'Asia/Shanghai', botName: '猫猫', secret: () => '',
  } as never) as any;
  await asyncWorld.start({
    pushEvent: (ev: { type?: string; text?: string }) => { pushed.push(ev); return { cursor: pushed.length, contextDelivery: 'deliver' }; },
    pushDeferred: () => {},
    store: { latestCursor: () => 0, range: () => [] },
    log: { info() {}, warn() {}, error() {} },
  });
  try {
    const r = asyncWorld.neighborhood.lounge.create();
    asyncWorld.recentNeighborhood = { scene: '邻里客厅', at: Date.now(), roomId: r.roomId };
    await asyncWorld.studioDrawHooks().onAsyncDone({
      ok: true,
      jobId: 'job-1',
      text: '【本地生图工坊】已成图。',
      meta: { jobId: 'job-1', filenames: ['img-144138-duo.png'], recordIds: ['gal-1'] },
    });
    const ev = pushed.find(e => e.type === 'companion.studio.draw_done');
    assert.ok(ev?.text);
    assert.match(ev!.text!, new RegExp(`companion_neighborhood\\(action="lounge_chat", roomId="${r.roomId}", text="想说的话", file="img-144138-duo\\.png"\\)`));
    assert.match(ev!.text!, /单宠轮次的 pet_say 不会同步进客厅/);
  } finally {
    await asyncWorld.stop();
  }
});

test('R19-4：时光年鉴多宠回忆可配置开关、本宠真实名、可配置邀请正文与预览一致，且单宠关闭态严格零泄露', async t => {
  const root = temp(t);
  const sharedDir = join(root, 'shared');
  const pushedEvents: Array<{ type?: string; text?: string }> = [];
  const cfg = {
    ...defaults(),
    builtinNeighborhoodEnabled: true,
    neighborhoodSharedDir: sharedDir,
    proactiveEnabled: false,
    lifeEngineEnabled: true,
    petCustomName: '小雪本体名',
  };
  // 先初始化一次获取本机邻里目录与身份，再写入真实邻里食记/邮筒文件后重启加载进内存。
  const seedWorld = create({
    cfg,
    dataDir: join(root, 'whale'),
    timezone: 'Asia/Shanghai',
    botName: '小雪本体名',
    secret: () => '',
  } as never) as any;
  await seedWorld.start({
    pushEvent: () => ({ cursor: 1, contextDelivery: 'deliver' }),
    pushDeferred: () => {},
    store: { latestCursor: () => 0, range: () => [] },
    log: { info() {}, warn() {}, error() {} },
  });
  const seedNb = seedWorld.neighborhood as NeighborhoodRuntime;
  const peerId = randomUUID();
  const today = new Date().toISOString().slice(0, 10);
  const year = today.slice(0, 4);
  const now = Date.now();
  // 修改邻里身份名以验证年鉴读的是主面板真实名字，绝不拿邻里卡片名顶替。
  seedNb.pairing.store.local.write('identity.json', { ...seedNb.pairing.store.identity, displayName: '邻里卡片假名' });
  seedNb.pairing.store.local.write('bindings.json', {
    [peerId]: {
      peerId,
      displayName: '猫猫邻居',
      channelId: randomUUID(),
      sharedKey: createHash('sha256').update('k').digest('hex'),
      createdAt: now,
    },
  });
  seedNb.pairing.store.local.write('activities/meals.json', [{
    id: 'm1',
    activityId: 'act-m1',
    savedAt: now,
    myNote: '仅本机私密感想',
    starred: false,
    publicResult: {
      activityId: 'act-m1',
      hostId: seedNb.pairing.store.identity.peerId,
      title: '跨年暖锅局',
      mode: 'cook',
      dishes: [{ name: '番茄牛腩锅' }],
      stage: 'finished',
      revision: 3,
      createdAt: now - 60_000,
      finishedAt: now,
      participants: [
        { peerId: seedNb.pairing.store.identity.peerId, displayName: '邻里卡片假名', status: 'joined' },
        { peerId, displayName: '猫猫邻居', status: 'joined' },
      ],
      actions: [],
    },
  }]);
  seedNb.pairing.store.local.write('mailbox/mails.json', [{
    id: randomUUID(),
    direction: 'in',
    peerId,
    fromName: '猫猫邻居',
    kind: 'note',
    title: '冬日问候',
    body: '绝不能泄露进年鉴的私信正文XYZ999',
    createdAt: now,
  }]);
  await seedWorld.stop();

  const world = create({
    cfg,
    dataDir: join(root, 'whale'),
    timezone: 'Asia/Shanghai',
    botName: '小雪本体名',
    secret: () => '',
  } as never) as any;
  await world.start({
    pushEvent: (ev: { type?: string; text?: string }) => {
      pushedEvents.push(ev);
      return { cursor: pushedEvents.length, contextDelivery: 'deliver' };
    },
    pushDeferred: () => {},
    store: { latestCursor: () => 0, range: () => [] },
    log: { info() {}, warn() {}, error() {} },
  });

  try {
    // 1. 默认状态（未勾选开关）：导出与邀请保持纯净，不含邻里回忆。
    const defaultMd = await world.webUi().invoke('life', 'life_year_book_export', [{ year, format: 'markdown' }]);
    assert.doesNotMatch(defaultMd.content, /猫猫邻居|跨年暖锅局|绝不能泄露进年鉴的私信正文XYZ999/);
    assert.match(defaultMd.content, /小雪本体名的回信/);
    assert.doesNotMatch(defaultMd.content, /邻里卡片假名/);

    // 2. 开启两项开关 + 自定义邀请正文模板并保存。
    const customInviteConfig = {
      intro: '跨年钟声要响啦，来一起封存这精彩的一年吧！',
      guidance: '挑两件最温暖的事慢慢写就好。',
      closing: '记得写一句给明年此刻的暗号～',
      includeStats: true,
      includeOuting: false,
      includeDining: true,
      includeMilestones: true,
      includeOwnerNote: true,
      includeNeighborhood: true,
    };
    await world.webUi().invoke('life', 'life_year_book_save', [{
      key: year,
      ownerNote: '新的一年也一起看烟花。',
      includeNeighborhoodInExport: true,
      includeNeighborhoodInInvite: true,
      inviteConfig: customInviteConfig,
    }]);

    // 3. 导出 HTML 与 Markdown 均纳入同期邻里回忆，但绝不含私信正文。
    const mdWithNb = await world.webUi().invoke('life', 'life_year_book_export', [{ year, format: 'markdown' }]);
    assert.match(mdWithNb.content, /朝暮邻里 · 同期共同回忆/);
    assert.match(mdWithNb.content, /猫猫邻居/);
    assert.match(mdWithNb.content, /跨年暖锅局/);
    assert.doesNotMatch(mdWithNb.content, /绝不能泄露进年鉴的私信正文XYZ999/);

    const htmlWithNb = await world.webUi().invoke('life', 'life_year_book_export', [{ year, format: 'html' }]);
    assert.match(htmlWithNb.content, /朝暮邻里 · 同期共同回忆/);
    assert.match(htmlWithNb.content, /猫猫邻居/);
    assert.match(htmlWithNb.content, /小雪本体名的回信/);
    assert.doesNotMatch(htmlWithNb.content, /邻里卡片假名|绝不能泄露进年鉴的私信正文XYZ999/);

    // 4. 预览与真实邀请正文一字不差，包含自定义文案与同期邻里摘要，不含私信正文。
    const preview = await world.webUi().invoke('life', 'life_year_book_invite_preview', [{
      key: year,
      prompt: '聊聊这顿跨年锅吧',
    }]);
    assert.match(preview.text, /跨年钟声要响啦/);
    assert.match(preview.text, /挑两件最温暖的事慢慢写就好/);
    assert.match(preview.text, /记得写一句给明年此刻的暗号～/);
    assert.match(preview.text, /同期朝暮邻里共同回忆摘要/);
    assert.match(preview.text, /猫猫邻居/);
    assert.doesNotMatch(preview.text, /绝不能泄露进年鉴的私信正文XYZ999/);

    pushedEvents.length = 0;
    await world.webUi().invoke('life', 'life_year_book_invite', [{ key: year, prompt: '聊聊这顿跨年锅吧' }]);
    const sent = pushedEvents.find(e => e.type === 'companion.life.yearbook')?.text ?? '';
    assert.equal(sent, preview.text, '真实推送的年度回信邀请正文必须与预览完全一致');
  } finally {
    await world.stop();
  }

  // 5. 关闭邻里重启：即使磁盘仍存有开关 true，也必须严格零泄露且不报错！
  const closedEvents: Array<{ type?: string; text?: string }> = [];
  const closedWorld = create({
    cfg: { ...cfg, builtinNeighborhoodEnabled: false },
    dataDir: join(root, 'whale'),
    timezone: 'Asia/Shanghai',
    botName: 'default-bot',
    secret: () => '',
  } as never) as any;
  await closedWorld.start({
    pushEvent: (ev: { type?: string; text?: string }) => {
      closedEvents.push(ev);
      return { cursor: closedEvents.length, contextDelivery: 'deliver' };
    },
    store: { latestCursor: () => 0, range: () => [] },
    log: { info() {}, warn() {}, error() {} },
  });
  try {
    const closedMd = await closedWorld.webUi().invoke('life', 'life_year_book_export', [{ year, format: 'markdown', includeNeighborhood: true }]);
    assert.doesNotMatch(closedMd.content, /猫猫邻居|跨年暖锅局|朝暮邻里/);
    const closedPreview = await closedWorld.webUi().invoke('life', 'life_year_book_invite_preview', [{
      key: year,
      includeNeighborhoodInInvite: true,
    }]);
    assert.doesNotMatch(closedPreview.text, /猫猫邻居|跨年暖锅局|同期朝暮邻里/);
  } finally {
    await closedWorld.stop();
  }
});

test('R19-5：SSR 验证日历点击多宠回忆原地弹窗阅读手账/食记 + 年鉴真实名与邀请预览组件', async t => {
  const vite = await createServer({
    root: realpathSync.native(fileURLToPath(new URL('..', import.meta.url))),
    configFile: false,
    esbuild: { jsx: 'automatic' },
    optimizeDeps: { noDiscovery: true },
    ssr: { external: ['react', 'react-dom'] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  t.after(() => vite.close());

  const { DayNeighborhoodSection } = await vite.ssrLoadModule('/src/webui/features/calendar/CalendarView.tsx');
  const mockCtx = { signal: new AbortController().signal, invoke: async () => ({}) };
  const now = Date.now();
  const sampleMeal: LocalNeighborhoodMeal = {
    id: 'm1',
    activityId: 'act-meal-9',
    savedAt: now,
    myNote: '今天这锅番茄牛腩超香！',
    starred: true,
    publicResult: {
      activityId: 'act-meal-9',
      hostId: 'p1',
      title: '暖冬番茄锅',
      mode: 'cook',
      dishes: [{ name: '番茄牛腩锅', flavor: '酸甜浓郁' }],
      stage: 'finished',
      revision: 3,
      createdAt: now - 300_000,
      finishedAt: now,
      participants: [
        { peerId: 'p1', displayName: '小鲸鱼', status: 'joined' },
        { peerId: 'p2', displayName: '猫猫', status: 'joined' },
      ],
      actions: [],
    },
  };
  const sampleTrip: LocalNeighborhoodTrip = {
    id: 't1',
    activityId: 'act-trip-9',
    savedAt: now,
    myNote: '旧书巷的夕阳太好看了！',
    starred: false,
    publicResult: {
      activityId: 'act-trip-9',
      leaderId: 'p1',
      title: '旧书巷散步',
      place: { placeId: 'pl1', name: '城南旧书巷', theme: 'street', spots: ['老旧书摊'] },
      stage: 'finished',
      revision: 2,
      createdAt: now - 600_000,
      finishedAt: now,
      participants: [
        { peerId: 'p1', displayName: '小鲸鱼', status: 'joined' },
        { peerId: 'p2', displayName: '猫猫', status: 'joined' },
      ],
      visited: [{ spotName: '老旧书摊', at: now - 100_000, moment: '淘到一本绝版诗集' }],
      keepsakes: [{ name: '银杏书签', spotName: '老旧书摊', emoji: '🍂', story: '夹在旧书里的秋天' }],
      votes: [],
      actions: [],
    },
  };
  const neighborhood = {
    plans: [],
    meals: [{
      activityId: 'act-meal-9',
      title: '暖冬番茄锅',
      mode: 'cook' as const,
      finishedAt: now,
      dishes: ['番茄牛腩锅'],
      participants: [{ peerId: 'p1', displayName: '小鲸鱼' }, { peerId: 'p2', displayName: '猫猫' }],
    }],
    trips: [{
      activityId: 'act-trip-9',
      title: '旧书巷散步',
      placeName: '城南旧书巷',
      finishedAt: now,
      spots: ['老旧书摊'],
      participants: [{ peerId: 'p1', displayName: '小鲸鱼' }, { peerId: 'p2', displayName: '猫猫' }],
    }],
  };

  // 日历页原地弹出多宠食记精装阅读弹窗（感想 + 默认展开对话 + 去朝暮小灶页查看）。
  const mealModalHtml = renderToStaticMarkup(createElement(DayNeighborhoodSection, {
    ctx: mockCtx,
    navigate: () => {},
    petName: '小鲸鱼',
    open: true,
    onToggle: () => {},
    builtins: { dining: true, outing: true, room: true },
    onChanged: () => {},
    neighborhood,
    initialMeals: [sampleMeal],
    initialReading: { kind: 'dining', activityId: 'act-meal-9' },
  }));
  assert.match(mealModalHtml, /今天这锅番茄牛腩超香！/);
  assert.match(mealModalHtml, /<details class="cw-nb-archive" open="">/);
  assert.match(mealModalHtml, /去朝暮小灶页查看/);

  // 日历页原地弹出多宠手账精装阅读弹窗（感想 + 默认展开对话 + 去漫游手账页查看）。
  const tripModalHtml = renderToStaticMarkup(createElement(DayNeighborhoodSection, {
    ctx: mockCtx,
    navigate: () => {},
    petName: '小鲸鱼',
    open: true,
    onToggle: () => {},
    builtins: { dining: true, outing: true, room: true },
    onChanged: () => {},
    neighborhood,
    initialTrips: [sampleTrip],
    initialReading: { kind: 'outing', activityId: 'act-trip-9' },
  }));
  assert.match(tripModalHtml, /旧书巷的夕阳太好看了！/);
  assert.match(tripModalHtml, /银杏书签/);
  assert.match(tripModalHtml, /<details class="cw-nb-archive" open="">/);
  assert.match(tripModalHtml, /去漫游手账页查看/);
});
