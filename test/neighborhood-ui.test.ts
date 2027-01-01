import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { outingCatalog } from '../src/neighborhood/assets.ts';
import { saveCustomOutingPlace } from '../src/outing/store.ts';
import { DEFAULT_LOUNGE_CONFIG, NEIGHBORHOOD_BUDGET_RANGES, type NeighborhoodSnapshot } from '../src/neighborhood/shared-types.ts';
import type { WebUiPanelContext } from '../src/webui/api/types.ts';
import { COMPANION_CONFIG_GROUPS } from '../src/config.ts';

const server = await createServer({
  root: realpathSync.native(fileURLToPath(new URL('..', import.meta.url))),
  configFile: false, esbuild: { jsx: 'automatic' }, optimizeDeps: { noDiscovery: true },
  ssr: { external: ['react', 'react-dom'] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => server.close());
const load = (path: string) => server.ssrLoadModule('/src/webui/' + path);
const { WORKSPACE_MODULES } = await load('shell/registry.ts');
const { NeighborhoodView } = await load('features/neighborhood/NeighborhoodView.tsx');
const { PermissionFields, parseInvitation } = await load('features/neighborhood/Pairing.tsx');
const { subscribeNeighborhood } = await load('features/neighborhood/useNeighborhoodStream.ts');
const { SettingsView } = await load('features/settings/SettingsView.tsx');
const { PlanContextPanel } = await load('features/schedule/PlanContextPanel.tsx');
const render = (Component: ComponentType, props: object, skin = 'cream') => renderToStaticMarkup(
  createElement('div', { className: 'cw-root', 'data-skin': skin, 'data-theme': skin === 'starlight' ? 'dark' : 'light' },
    createElement(Component, props)),
);

const now = Date.now();
const ctx = { panelId: 'life', signal: new AbortController().signal };
const identity = { version: 1 as const, peerId: 'host', bootId: 'boot', displayName: '栗子' };
const peer = { peerId: 'peer', displayName: '小雪', channelId: 'channel', pairedAt: now };
const empty: NeighborhoodSnapshot = {
  ownerName: '阿暖', pausedPeers: [], budgetConfig: DEFAULT_LOUNGE_CONFIG,
  outing: { active: null, invites: [], recentTrips: [] },
  dining: { active: null, invites: [], sharedPeers: [], recentMeals: [] },
  fridge: { enabled: false, pantryItems: [], sharedPeers: [], myOffers: [], peerOffers: [], transfers: [], warmMeals: [], uneatenWarmMealCount: 0 },
  plans: [],
  autonomyStatus: {
    pendingEvents: 0,
    linkedScheduleEnabled: true,
    linkedScheduleSummary: '已接入日程能力口子（朝暮邻里）· 生效阶段：规划前/切段/自由',
    recentTraces: [{ at: now, kind: 'heartbeat', summary: '已向客厅发出一句闲聊' }],
  },
  mails: [], unreadMailCount: 0, unclaimedGiftCount: 0,
  guests: [], visiting: null, visitInvites: [], visitEmotes: [],
  identity, conflict: false, paused: false, online: [], pending: [], bindings: [], rooms: [], drafts: [],
  noticeStatus: { pending: false, cooldownRemainingMs: 0 },
  budget: { day: '2026-12-27', wakes: 18, autoReplies: 4, failures: 2, blockedUntil: now + 900_000, lastAutoAt: 0 },
};
const base = { rootId: 'root', authorId: peer.peerId, sentAt: now, hop: 1 as const };
const full: NeighborhoodSnapshot = {
  ...empty, bindings: [peer], online: [peer.peerId],
  pending: [{ inviteId: 'invite', peer: { peerId: 'another', displayName: '麦麦' }, confirmed: false }],
  rooms: [{
    roomId: 'room', hostId: identity.peerId, members: [identity, peer], roomSeq: 6, thinking: peer.peerId,
    lastSkips: [{ peerId: peer.peerId, displayName: '小雪', reason: '正在睡觉', at: now }],
    messages: [
      { ...base, id: 'a', roomSeq: 3, role: 'system', text: '欢迎入座' },
      { ...base, id: 'b', roomSeq: 4, role: 'owner', text: '今天吃什么？', authorName: '阿暖', authorId: identity.peerId, hop: 0 },
      { ...base, id: 'c', roomSeq: 5, role: 'companion', text: '栗子蛋糕', status: 'verified_bubble' },
      { ...base, id: 'd', roomSeq: 6, role: 'companion', text: '还有热茶', status: 'lounge_only' },
    ],
  }],
  drafts: [{ roomId: 'room', grantId: 'draft', status: 'pending_confirm', text: '留一块给你', expiresAt: now + 24_000 }],
  plans: [{
    planId: 'plan-1', date: '2026-12-30', startHm: '18:30', endHm: '20:00', kind: 'dining',
    title: '一起煮番茄肥牛锅', detail: '多放金针菇', proposerId: peer.peerId, proposerName: peer.displayName,
    members: [
      { peerId: peer.peerId, displayName: peer.displayName, status: 'accepted', updatedAt: now },
      { peerId: identity.peerId, displayName: identity.displayName, status: 'invited', updatedAt: now },
    ],
    status: 'proposed', revision: 1, createdAt: now, updatedAt: now,
  }],
};

test('邻里只在看板明确启用时显示', () => {
  const mod = WORKSPACE_MODULES.find((m: { id: string }) => m.id === 'neighborhood');
  assert.equal(mod.Component, NeighborhoodView);
  for (const d of [null, {}, { builtins: {} }, { builtins: { neighborhood: false } }]) assert.equal(mod.enabled(d), false);
  assert.equal(mod.enabled({ builtins: { neighborhood: true } }), true);
});

test('客厅与串门气泡分别展示原装中文名、自定义标签和旧节点配色', async () => {
  const { Message } = await load('features/neighborhood/Chat.tsx');
  const { GuestBubble } = await load('features/room/GuestBubble.tsx');
  const anchors = [{ x: 50, y: 50, peerId: peer.peerId }];
  const bubble = (mood?: string, moodLabel?: string) => {
    const text = '早呀';
    const message = { ...base, sentAt: Date.now(), id: 'msg', roomSeq: 1, role: 'companion', text,
      segments: [{ text, mood, moodLabel }] };
    return {
      chat: render(Message, { ctx, members: [peer], message }),
      guest: render(GuestBubble, { anchors, messages: [message] }),
    };
  };
  const pout = bubble('sad', '嘟嘴');
  assert.match(pout.chat, /data-mood="sad">💧 嘟嘴<\/span>/);
  assert.match(pout.guest, /data-mood="sad".*title="嘟嘴">💧<\/span>/);
  const custom = bubble(undefined, '兔牙');
  for (const html of [custom.chat, custom.guest]) assert.match(html, /data-mood="custom".*>✦ 兔牙<\/span>/);
  assert.match(bubble('shy').chat, /data-mood="shy">🌸 害羞<\/span>/);
  for (const html of Object.values(bubble())) assert.doesNotMatch(html, /data-mood|cw-guest-mood|cw-nb-mood/);

  // 单宠小灶与城中漫游气泡独立渲染原装表情徽章（不依赖朝暮邻里开启）
  const { ConversationLine } = await load('features/dining/Shared.tsx');
  const { InteractionBubble } = await load('features/outing/Shared.tsx');
  const segs = [
    { text: '热腾腾的先尝一口', mood: 'happy', moodLabel: '得意·猫猫拳' },
    { text: '眼睛弯成月牙', moodLabel: '笑眼' },
  ];
  const diningHtml = render(ConversationLine, {
    petName: '小鲸鱼',
    entry: { at: now, by: 'companion', kind: 'chat', text: '热腾腾的先尝一口 眼睛弯成月牙', segments: segs },
  });
  const outingHtml = render(InteractionBubble, {
    ctx,
    owner: '阿暖',
    petName: '栗子',
    entry: { id: 'i1', at: now, by: 'companion', kind: 'say', text: '热腾腾的先尝一口 眼睛弯成月牙', segments: segs },
  });
  for (const html of [diningHtml, outingHtml]) {
    assert.match(html, /data-mood="happy">☀ 得意·猫猫拳<\/span>/);
    assert.match(html, /data-mood="custom">✦ 笑眼<\/span>/);
  }
});

for (const skin of ['cream', 'starlight', 'sea', 'sakura']) {
  test(skin + ' · 客厅空态、实时消息、草稿、配对、权限和预算可渲染', () => {
    const view = (initialSnapshot: NeighborhoodSnapshot, initialSubTab = 'lounge') =>
      render(NeighborhoodView, { ctx, initialSnapshot, initialSubTab }, skin);
    const lounge = view(full);
    assert.match(view(empty), /第一位邻居/);
    for (const label of ['增量同步', '暂停邻里', '欢迎入座', '今天吃什么？', '栗子蛋糕', 'aria-label="已同步桌面气泡"', '仅客厅',
      '收起客厅列表', '点名成员', '发送图片', '加载更早记录', '小雪正在思考组织回复', '留一块给你', '批准公开发布', '丢弃']) {
      assert.ok(lounge.includes(label), label);
    }
    assert.match(view({ ...full, paused: true }), /恢复邻里/);
    assert.match(view({ ...full, conflict: true }), /身份冲突，邻里通信已停止/);
    assert.match(lounge, /<strong>阿暖<\/strong>/);
    assert.match(lounge, /本轮跳过：小雪（正在睡觉）/);
    const guest = { ...full, identity: { ...identity, peerId: 'peer' }, online: [identity.peerId] };
    assert.match(view(guest), /<textarea[^>]*公共消息内容(?![^>]*disabled)[^>]*>/);
    assert.match(view({ ...guest, online: [] }), /房主暂时离线，恢复连接后可继续发言[\s\S]*公共消息内容[^>]*disabled/);
    assert.match(view({ ...guest, pausedPeers: [identity.peerId] }), /房主已暂停邻里/);
    const pairing = view(full, 'pairing');
    for (const label of ['本机名片', '对外昵称', '主人称呼', '保存名片', '留空恢复角色默认名', '发起邀请', '接受邀请', '待确认配对', '麦麦', '确认绑定', '邀进客厅', '展开权限设置', '解除绑定']) {
      assert.ok(pairing.includes(label), label);
    }
    const permissions = render(PermissionFields, {
      value: { sharedActivities: true, sharedFridge: false, mail: true, gift: true, visit: true, groupPhoto: true, shareSprite: false, lounge: true, wake: true, autoReply: false, muted: true, publishMode: 'manual_confirm' }, peerId: 'peer',
    }, skin);
    assert.equal(permissions.match(/role="switch"/g)?.length, 12);
    assert.match(permissions, /允许同屋互见与客客轻互动/);
    assert.match(permissions, /允许同框拍立得合影/);
    assert.match(permissions, /允许共同聚餐与漫游/);
    assert.match(permissions, /开放共享冰箱与暖心捎饭.*默认关闭/);
    assert.match(permissions, /允许收发信件/);
    assert.match(permissions, /允许互赠伴手礼/);
    assert.match(permissions, /允许串门做客/);
    assert.match(permissions, /允许分享自定义贴纸/);
    assert.match(permissions, /受信邻里自动发布/);
    assert.match(permissions, /人工确认后发布/);
    const budget = view(full, 'budget');
    for (const label of ['全部展开', '多宠真实回响与自主互动', '保存自主互动设置',
      '串门与拍立得贴标', '红邮筒来信与伴手礼', '共享冰箱捎饭留饭', '共厨同游与共同日程约会',
      '公共客厅自主起话', '主动商量明日共同日程', '自定义自主互动风格备注', '自主互动实时观测',
      '联动朝暮温日程能力口子', '自定义接话节奏', '客厅工具权限', '严格隐私护盾', '自家亲宠宽松', '全部工具放行', '保存工具权限',
      '图片收发与压缩', '保存图片设置', '允许本机 AI 看图', '客厅聊天方式', '保存聊天方式', '恢复默认方式',
      '安静陪伴', '自然轻聊', '热闹聊天', '自由畅聊', '先手顺位策略', '消息接收与推送模式', '推送时附带对方气泡表情',
      '仅会话首轮附带客厅规则说明', '唤醒与发言预算设置', '保存预算设置']) {
      assert.ok(budget.includes(label), label);
    }
    assert.ok(budget.indexOf('唤醒与发言预算设置') < budget.indexOf('客厅聊天方式'), '预算设置应排在最上方');
    assert.doesNotMatch(budget, /aria-expanded="true"/, '预算与守护折叠区块默认应全部收起');
    for (const max of [40, 8, 3]) assert.ok(budget.includes('aria-valuemax="' + max + '"'));
    assert.match(budget, /熔断冷静期/);
    assert.match(budget, /隐私隔离承诺/);
    assert.match(budget, /防烧 Token 规则/);
    assert.match(budget, /一键解除熔断.*重置今日计数.*恢复默认值/);
    assert.equal(budget.match(/type="number"/g)?.length, 12);
    for (const [key, [min, max]] of Object.entries(NEIGHBORHOOD_BUDGET_RANGES)) {
      assert.ok(budget.includes('name="' + key + '"'));
      const input = budget.match(new RegExp('<input[^>]*name="' + key + '"[^>]*>'))![0];
      assert.ok(input.includes('min="' + min + '"') && input.includes('max="' + max + '"'));
    }
    const custom = view({ ...full, budgetConfig: { ...full.budgetConfig, dailyWakeLimit: 0, dailyAutoReplyLimit: 0,
      turnTimeoutSec: 96, roundTimeoutSec: 411, contextWindowMessages: 2 } }, 'budget');
    assert.match(custom, /不限次数/);
    assert.match(custom, /自动搭话已禁用/);
    assert.match(custom, /整轮最长 411 秒，每次发言限时 96 秒/);
    assert.match(custom, /首次最多 2 条/);
    assert.doesNotMatch(custom, /NaN|Infinity|aria-valuemax="0"/);
    const unlimitedRound = view({ ...full, budgetConfig: { ...full.budgetConfig, roundTimeoutSec: 0 } }, 'budget');
    assert.match(unlimitedRound, /整轮不限总时长/);
    const living = view(full, 'living');
    for (const label of ['邻里共同日程约定', '一起煮番茄肥牛锅', '答应赴约', '想改时间', '婉拒', '约个共同日程']) {
      assert.ok(living.includes(label), label);
    }
  });
}

test('日程规划上下文子面板渲染裁剪开关、常驻习惯与完整预览区，且单宠模式不暴露邻里开关', () => {
  const withNb = render(PlanContextPanel, {
    ctx, petName: '小鲸鱼', today: '2026-12-29', tomorrow: '2026-12-30',
    neighborhoodEnabled: true, saving: false, onSave: async () => {},
  });
  for (const label of ['规划日程上下文裁剪', '条数上限与常驻规划习惯', '当前完整的拼接规划上下文', '朝暮邻里动态与共同日程约定', '精简省 Token']) {
    assert.ok(withNb.includes(label), label);
  }
  const single = render(PlanContextPanel, {
    ctx, petName: '小鲸鱼', today: '2026-12-29', tomorrow: '2026-12-30',
    neighborhoodEnabled: false, saving: false, onSave: async () => {},
  });
  assert.ok(single.includes('当前完整的拼接规划上下文'));
  assert.ok(!single.includes('朝暮邻里动态与共同日程约定'));
});

test('配置中心将真实字段归入内置空间，四个关键词均命中两个字段', () => {
  const fields = COMPANION_CONFIG_GROUPS.flatMap(group => Object.entries(group.schema.properties).map(([path, schema]) => ({
    path, key: path.split('.').at(-1), group: group.id, schema, value: false,
  }))).filter(f => ['builtinNeighborhoodEnabled', 'neighborhoodSharedDir'].includes(f.key!));
  assert.equal(fields.length, 2);
  const settings = (initialQuery: string, initialSection = 'builtins', enabled = false) => render(SettingsView, {
    ctx, initialFields: fields.map(f => ({ ...f, value: f.key === 'builtinNeighborhoodEnabled' ? enabled : '' })),
    initialQuery, initialSection,
  });
  for (const q of ['', '邻里', '多宠', '客厅', '双宠']) {
    const html = settings(q);
    assert.match(html, /朝暮邻里（本机多宠）/);
    assert.match(html, /cw-set-builtinNeighborhoodEnabled/);
    assert.match(html, /cw-set-neighborhoodSharedDir/);
    assert.match(html, /默认关闭零开销/);
  }
  assert.doesNotMatch(settings('', 'memory'), /cw-set-neighborhoodSharedDir/);
  assert.match(settings('多宠', 'quick', true), /打开朝暮邻里工作台/);
});

test('邀请保留前导零，拒绝错误格式、缺失字段和过期卡片', () => {
  const card = { inviteId: 'card', inviter: identity, code: '001234', token: 'a'.repeat(43), expiresAt: now + 120_000 };
  assert.deepEqual(parseInvitation('  ' + JSON.stringify(card) + '\n'), card);
  for (const input of ['{', 'null', '{}', JSON.stringify({ ...card, code: '123' }), JSON.stringify({ ...card, expiresAt: 1 })]) {
    assert.throws(() => parseInvitation(input));
  }
});

test('推送优先于旧快照，忽略无关帧，重连补拉且中止只清理一次', async () => {
  const controller = new AbortController();
  let handlers: Parameters<NonNullable<WebUiPanelContext['stream']>>[0];
  let disposed = 0;
  const pulls: Array<(value: NeighborhoodSnapshot) => void> = [];
  const states: string[] = [];
  const results: NeighborhoodSnapshot[] = [];
  const sub = subscribeNeighborhood({
    signal: controller.signal,
    invoke: (method: string) => {
      assert.equal(method, 'neighborhood_snapshot');
      return new Promise(resolve => pulls.push(resolve));
    },
    stream(callbacks: typeof handlers) { handlers = callbacks; return { dispose() { disposed++; } }; },
  }, { connection: (state: string) => states.push(state), snapshot: (s: NeighborhoodSnapshot) => results.push(s), error() {} });
  handlers!.open!();
  handlers!.message('bad');
  handlers!.message(JSON.stringify({ type: 'other', snapshot: empty }));
  handlers!.message(JSON.stringify({ type: 'neighborhood.snapshot', snapshot: full }));
  pulls[0](empty);
  await Promise.resolve();
  assert.deepEqual(results, [full]);
  handlers!.close!(true);
  handlers!.open!();
  assert.equal(pulls.length, 2);
  pulls[1](empty);
  await Promise.resolve();
  assert.deepEqual(results, [full, empty]);
  assert.deepEqual(states.slice(-3), ['实时连接', '连接重连中', '实时连接']);
  controller.abort();
  sub.dispose();
  assert.equal(disposed, 1);
});

test('开发预览与独立配置面板每 1800 毫秒同步一次，离开后停止', async t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  for (const panel of [ctx, { ...ctx, panelId: 'settings', stream: () => assert.fail('配置面板不支持推送') }]) {
    let count = 0;
    const sub = subscribeNeighborhood({ ...panel, invoke: async () => { count++; return empty; } }, {
      snapshot() {}, connection(state: string) { assert.equal(state, '增量同步'); }, error() {},
    });
    await Promise.resolve();
    t.mock.timers.tick(1799);
    assert.equal(count, 1);
    t.mock.timers.tick(1);
    await Promise.resolve();
    assert.equal(count, 2);
    sub.dispose();
    t.mock.timers.tick(3600);
    assert.equal(count, 2);
  }
});

test('活动房不进普通客厅，同行时双方现场可输入、审核和查看思考与跳过，同步开关默认开启，未同行时收起输入框', () => {
  const binding = { kind: 'dining' as const, activityId: 'table' };
  const room = { ...full.rooms[0], binding };
  const active = { activityId: 'table', revision: 2, hostId: 'host', hostName: '栗子', title: '晚餐',
    createdAt: now, dishes: [], actions: [], stage: 'inviting' as const, ownerJoined: true,
    participants: room.members.map(p => ({ ...p, status: 'joined' as const })) };
  const data = { ...full, rooms: [room], dining: { ...full.dining, active } };
  const view = (initialSnapshot: NeighborhoodSnapshot, initialSubTab = 'living') =>
    render(NeighborhoodView, { ctx, initialSnapshot, initialSubTab });
  assert.doesNotMatch(view(data, 'lounge'), /栗子蛋糕|复制客厅邀请|公共消息内容|留一块给你/);
  assert.match(view({ ...data, rooms: [] }), /允许加入客厅/);
  for (const snapshot of [data, { ...data, identity: { ...identity, peerId: 'peer' }, online: ['host'] }]) {
    const html = view(snapshot);
    assert.match(html, /type="checkbox"[^>]*checked=""[^>]*\/>切阶段 \/ 做动作时顺带同步到现场对话并喊伙伴回应/);
    assert.match(html, /现场对话.*栗子蛋糕.*正在思考组织回复.*本轮跳过.*留一块给你.*批准公开发布/s);
    assert.match(html, /<textarea[^>]*现场消息内容(?![^>]*disabled)[^>]*>/);
    assert.doesNotMatch(html, /选择公共客厅|复制客厅邀请|仅客厅/);
  }
  const watchingData = { ...data, dining: { ...data.dining, active: { ...active, ownerJoined: false } } };
  const watchingHtml = view(watchingData);
  assert.match(watchingHtml, /她们的现场实况/);
  assert.doesNotMatch(watchingHtml, /<textarea[^>]*现场消息内容/);
});

test('发话未确认时逐字保留草稿，确认后才清空。快照过期思考隐藏，显示缺口和解绑风险', async () => {
  const { sendDraft } = await load('features/neighborhood/Chat.tsx');
  const { removalWarning } = await load('features/neighborhood/Pairing.tsx');
  const text = '  原文 👋\n换行  ';
  let draft = text;
  const images = [{ kind: 'gallery', galleryId: '本机草稿' }];
  let photos = images;
  const props = { images, setImages: (v: typeof photos) => { photos = v; }, text, room: full.rooms[0], setText: (v: string) => { draft = v; } };
  let confirm!: () => void;
  const ack = new Promise(resolve => { confirm = () => resolve({ forwarded: true }); });
  for (const error of ['房主已静音', '等待房主确认超时', '房主暂时离线']) {
    await assert.rejects(sendDraft({ ...props, ctx: { invoke: async () => { throw new Error(error); } } }), /草稿已保留，可重试/);
    assert.equal(draft, text);
    assert.deepEqual(photos, images);
  }
  const sending = sendDraft({ ...props, ctx: { invoke: () => ack } });
  assert.equal(draft, text);
  confirm();
  await sending;
  assert.equal(draft, '');
  assert.deepEqual(photos, []);
  const snapshot = { ...full, rooms: [{ ...full.rooms[0], thinkingExpiresAt: now - 1 }],
    channelWarnings: { peer: '第 2 号事件缺失，等待补发' } };
  const view = render(NeighborhoodView, { ctx, initialSnapshot: snapshot });
  assert.doesNotMatch(view, /正在思考组织回复|正在回应…/);
  assert.match(view, /第 2 号事件缺失/);
  const tx = { ownerPeerId: 'peer', quantity: 2, ingredientName: '鸡蛋', status: 'committed' };
  const warning = removalWarning('peer', [tx, { ...tx, status: 'reserved', ingredientName: '牛奶' },
    { ...tx, status: 'received' }, { ...tx, review: {} }, { ...tx, ownerPeerId: 'other' }]);
  assert.match(warning, /2 笔未结清交易.*鸡蛋.*牛奶.*双方在线.*不会自动返还/);
});

test('QQ 式 @ 点名识别精准区分开头、空格、标点与邮箱，且小灶/漫游多宠入口按需渲染', async () => {
  const { findMentionQuery } = await load('features/neighborhood/Chat.tsx');
  const { ActivityDock } = await load('features/neighborhood/ActivityDock.tsx');
  assert.deepEqual(findMentionQuery('@', 1), { start: 0, end: 1, query: '' });
  assert.deepEqual(findMentionQuery('哈喽 @小鲸', 6), { start: 3, end: 6, query: '小鲸' });
  assert.deepEqual(findMentionQuery('快看，@猫', 5), { start: 3, end: 5, query: '猫' });
  assert.equal(findMentionQuery('test@example.com', 10), null);
  assert.equal(findMentionQuery('@小鲸鱼 吃饭啦', 8), null);
  const diningDock = render(ActivityDock, { kind: 'dining', ctx });
  const outingDock = render(ActivityDock, { kind: 'outing', ctx });
  assert.doesNotMatch(diningDock, /cw-nb-dock|多宠共厨/);
  assert.doesNotMatch(outingDock, /cw-nb-dock|多宠同游/);
  const liveOutingSnapshot: NeighborhoodSnapshot = {
    ...full,
    outing: {
      ...full.outing,
      active: {
        activityId: 'outing-live', leaderId: identity.peerId, leaderName: identity.displayName,
        title: '湖畔散步', stage: 'exploring', revision: 2, createdAt: now, updatedAt: now, ownerJoined: true,
        place: { placeId: 'lake', name: '映月湖', theme: 'nature', spots: ['栈道', '凉亭'] },
        participants: [
          { peerId: identity.peerId, displayName: identity.displayName, status: 'joined' },
          { peerId: peer.peerId, displayName: peer.displayName, status: 'joined' },
        ],
        visited: [{ spotName: '栈道', moment: '微风拂面', revision: 2, at: now }],
        votes: [], actions: [], keepsakes: [],
      },
    },
  };
  const liveOutingDock = render(ActivityDock, { kind: 'outing', ctx, initialSnapshot: liveOutingSnapshot });
  assert.match(liveOutingDock, /进行中的多宠同游/);
  assert.match(liveOutingDock, /湖畔散步/);
  assert.match(liveOutingDock, /互动对象.*小雪.*动作篮/s);
  assert.doesNotMatch(liveOutingDock, /cw-nb-dock-head|多宠同游 · 邀邻居一起漫游/);
  const watchingOutingDock = render(ActivityDock, {
    kind: 'outing', ctx, initialSnapshot: {
      ...liveOutingSnapshot,
      outing: { ...liveOutingSnapshot.outing, active: { ...liveOutingSnapshot.outing.active!, ownerJoined: false } },
    },
  });
  assert.match(watchingOutingDock, /轻轻唤她们继续逛.*中途加入同行.*通知她们返程收尾/s);
  assert.doesNotMatch(watchingOutingDock, /动作篮/);
});

test('城中图鉴实景地点同游开关默认拦截高德附近地点，开启后脱敏放行且绝不透传坐标或 nearby 前缀', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cw-nb-nearby-'));
  try {
    saveCustomOutingPlace(dir, {
      id: 'nearby_amap_12345',
      name: '星光咖啡馆（中山路88号店）',
      theme: 'cozy',
      source: 'nearby',
      spots: ['靠窗吧台', '露台座位'],
      geoMeta: { lat: 31.23, lng: 121.47, address: '上海市中山路88号' },
    });
    const closed = outingCatalog(dir, false);
    assert.ok(!closed.places.some(p => p.name.includes('星光咖啡馆')));
    const opened = outingCatalog(dir, true);
    const hit = opened.places.find(p => p.name === '星光咖啡馆');
    assert.ok(hit, '开启开关后应收录脱敏后的实景收藏地点');
    assert.equal(hit.nearby, true);
    assert.match(hit.placeId, /^local_n_[a-f0-9]{10}$/);
    assert.ok(!JSON.stringify(hit).includes('nearby_amap_12345'));
    assert.ok(!JSON.stringify(hit).includes('31.23'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
