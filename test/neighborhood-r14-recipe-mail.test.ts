import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { NeighborhoodRuntime } from '../src/neighborhood/runtime.ts';
import { mailContent, publicRecipeCard } from '../src/neighborhood/protocol.ts';
import { enrichDish } from '../src/dining/enrichment.ts';
import { BUILTIN_DISHES } from '../src/dining/dishes.ts';
import { SECRET_DISHES } from '../src/dining/secrets.ts';
import {
  ingredientIndex, readCustomDishes, readDiningProfile, readDiningState, writeCustomDishes, writeCustomIngredients,
  writeDiningState,
} from '../src/dining/store.ts';
import { catalog, lookup } from '../src/dining/catalog.ts';
import type {
  NeighborhoodRecipeApplyResult, NeighborhoodRecipePreview, NeighborhoodSnapshot, NeighborMail,
} from '../src/neighborhood/shared-types.ts';

async function waitFor(fn: () => boolean, label: string, timeoutMs = 4000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fn()) return;
    await delay(20);
  }
  assert.fail('等待超时：' + label);
}

async function setupPair(t: TestContext, opts: { live?: boolean; diningEnabledA?: boolean; diningEnabledB?: boolean } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'zhaomu-r14-'));
  const errors: unknown[] = [];
  const notices: unknown[] = [];
  const make = (name: string, diningOn: boolean) => {
    const privateDir = join(root, name);
    mkdirSync(privateDir, { recursive: true });
    const rt = new NeighborhoodRuntime({
      privateDir,
      sharedDir: join(root, 'shared'),
      displayName: name,
      diningEnabled: () => diningOn,
      busy: () => false,
      error: err => errors.push(err),
      host: { store: { latestCursor: () => 0, range: () => [] }, pushDeferred: ev => notices.push(ev) },
    });
    rt.invoke('neighborhood_budget_config_save', { autonomy: { eventNotifyEnabled: false, autonomousEnabled: false } });
    return rt;
  };
  const a = make('甲', opts.diningEnabledA ?? true);
  const b = make('乙', opts.diningEnabledB ?? true);
  t.after(async () => {
    try {
      await Promise.all([a.stop().catch(() => {}), b.stop().catch(() => {})]);
    } finally {
      rmSync(root, { recursive: true, force: true, maxRetries: 5 });
    }
  });
  if (opts.live) {
    await Promise.all([a.start(), b.start()]);
  } else {
    a.pairing.store.announce(12001);
    b.pairing.store.announce(12002);
  }
  const card = a.pairing.create();
  b.pairing.accept(card);
  a.pairing.confirm(card.inviteId, card.code);
  b.pairing.confirm(card.inviteId, card.code);
  a.pairing.poll();
  if (opts.live) {
    const aid = a.snapshot().identity.peerId;
    const bid = b.snapshot().identity.peerId;
    await waitFor(() => a.transport.peerStatus(bid).online && b.transport.peerStatus(aid).online, '双端建立连接');
  }
  return { root, a, b, aid: a.snapshot().identity.peerId, bid: b.snapshot().identity.peerId, errors, notices };
}

test('R14-1：手抄菜谱预览过滤隐藏彩蛋与自定义食材，脱敏截断且不泄露本机字段', async t => {
  const { a } = await setupPair(t);
  const dirA = a.dataDir;

  // 1. 解锁一道隐藏彩蛋菜谱，确认即使已解锁也禁止直接手抄导出。
  const secret = SECRET_DISHES[0];
  const state = readDiningState(dirA);
  state.unlockedSecrets[secret.id] = {
    dishId: secret.id, dishName: secret.name, unlockedAt: Date.now(), triggerReason: '秘密测试',
  };
  writeDiningState(dirA, state);
  assert.throws(() => a.invoke('neighborhood_recipe_preview', { dishId: secret.id }), /隐藏彩蛋/);

  // 2. 构造一道混合内置食材与自定义食材、带超长步骤的私房菜，验证精确过滤和警告提示。
  writeCustomIngredients(dirA, [{
    id: 'ingredient-secret-herb', name: '自家阳台薄荷叶', group: 'veg', aliases: [], seasons: ['all'], defaultZone: 'fridge',
  }]);
  const index = ingredientIndex(dirA);
  const custom = readCustomDishes(dirA, index, state.unlockedSecrets);
  custom.custom.push(enrichDish({
    id: 'custom-night-soup',
    name: '猫猫深夜暖胃蛋花番茄汤超长名字测试需要被安全截断一下',
    aliases: [],
    category: 'home',
    cuisine: '私房菜',
    mealSlots: ['dinner'],
    weather: ['mild'],
    ingredients: ['tomato', 'egg', 'ingredient-secret-herb'],
    flavors: ['酸甜', '鲜香', '暖胃', '清淡', '多余第五味'],
    temp: '热',
    aroma: '私人备注不能外发',
    texture: '柔滑',
    bite: '一口暖心',
    steps: [
      '番茄去皮切块煸出红汁',
      '加入自家阳台薄荷叶和开水煮沸后沿锅边淋入蛋液并撒葱花，这一步带自定义食材名应自动替换为仅用内置食材的简明步骤',
    ],
    tags: [],
  }, index));
  // 纯自定义食材菜谱（无任何内置食材）应直接拒绝导出。
  custom.custom.push(enrichDish({
    id: 'custom-only-private',
    name: '纯私有秘制茶',
    aliases: [],
    category: 'drink',
    cuisine: '私房菜',
    mealSlots: ['tea'],
    weather: ['mild'],
    ingredients: ['ingredient-secret-herb'],
    flavors: ['清香'],
    temp: '热',
    aroma: '清香',
    texture: '清透',
    bite: '回甘',
    steps: ['泡水喝'],
    tags: [],
  }, index));
  writeCustomDishes(dirA, custom);

  assert.throws(() => a.invoke('neighborhood_recipe_preview', { dishId: 'custom-only-private' }), /没有可共享的内置食材/);

  const preview = a.invoke('neighborhood_recipe_preview', { dishId: 'custom-night-soup' }) as NeighborhoodRecipePreview;
  assert.equal(preview.card.version, 1);
  assert.ok(preview.previewHash.length >= 16);
  assert.ok(Array.from(preview.card.name).length <= 24);
  assert.deepEqual(preview.card.ingredientIds, ['tomato', 'egg']);
  assert.equal(preview.card.flavors.length, 4);
  assert.ok(preview.card.steps.every(s => Array.from(s).length <= 80));
  // P1-3：步骤中残留的自定义食材名称必须被清洗，绝不随卡寄出！
  assert.equal(preview.card.steps.join('').includes('自家阳台薄荷叶'), false);
  assert.deepEqual(Object.keys(preview.card).sort(), ['flavors', 'ingredientIds', 'name', 'steps', 'version']);
  assert.ok(preview.warnings.some(w => w.includes('自家阳台薄荷叶')));
  assert.ok(preview.warnings.some(w => w.includes('截断')));
});

test('R14-2：红邮筒互赠手抄菜谱卡、同名冲突改名另存、幂等防重（含保存后再改名与 clientRequestId 发信幂等）、加入馋虫心愿且不回传学习状态', async t => {
  const { a, b, bid } = await setupPair(t);
  const builtinDish = BUILTIN_DISHES[0];
  const preview = a.invoke('neighborhood_recipe_preview', { dishId: builtinDish.id }) as NeighborhoodRecipePreview;

  // P1-3：直接提交裸 recipe 对象必须被拒绝。
  assert.throws(() => a.invoke('neighborhood_mail_send', {
    peerId: bid, kind: 'postcard', title: '绕过', body: '非法直传', recipe: preview.card,
  }), /recipeDishId/);

  // 通过服务端 recipeDishId + previewHash + clientRequestId 寄出。
  const sent = a.invoke('neighborhood_mail_send', {
    peerId: bid,
    kind: 'postcard',
    title: '手抄菜谱 · ' + preview.card.name,
    body: '这道菜超好吃，抄给你学做！',
    paper: 'cream',
    seal: 'cat',
    recipeDishId: builtinDish.id,
    recipePreviewHash: preview.previewHash,
    clientRequestId: 'op-recipe-1',
  }) as NeighborMail;
  assert.deepEqual(sent.recipe, preview.card);

  // P2-7：同一 clientRequestId 重试复用同一 mailId，绝不发第二封。
  const sentRetry = a.invoke('neighborhood_mail_send', {
    peerId: bid,
    kind: 'postcard',
    title: '手抄菜谱 · ' + preview.card.name,
    body: '这道菜超好吃，抄给你学做！',
    paper: 'cream',
    seal: 'cat',
    recipeDishId: builtinDish.id,
    recipePreviewHash: preview.previewHash,
    clientRequestId: 'op-recipe-1',
  }) as NeighborMail;
  assert.equal(sentRetry.id, sent.id);

  b.transport.scan();
  const inboxB = b.snapshot().mails.filter(m => m.direction === 'in');
  assert.equal(inboxB.length, 1);
  const received = inboxB[0];
  assert.deepEqual(received.recipe, preview.card);

  // 1. 乙先尝试直接保存，因内置菜谱库已存在同名菜，必须返回 conflict 且不覆盖既有菜谱！
  const conflictRes = b.invoke('neighborhood_mail_recipe_apply', {
    mailId: received.id,
    action: 'save',
  }) as NeighborhoodRecipeApplyResult;
  assert.equal(conflictRes.state, 'conflict');
  assert.equal(b.snapshot().mails[0].recipeApplied, undefined);

  // 2. 乙先把菜加入馋虫心愿。
  const wishRes = b.invoke('neighborhood_mail_recipe_apply', {
    mailId: received.id,
    action: 'wish',
  }) as NeighborhoodRecipeApplyResult;
  assert.equal(wishRes.state, 'wished');
  const profileB = readDiningProfile(b.dataDir);
  assert.ok(profileB.wishes.some(w => !w.done && w.dishName === preview.card.name));

  // 重复加入心愿幂等返回 already_applied。
  const wishAgain = b.invoke('neighborhood_mail_recipe_apply', {
    mailId: received.id,
    action: 'wish',
  }) as NeighborhoodRecipeApplyResult;
  assert.equal(wishAgain.state, 'already_applied');

  // 3. 乙改名另存为本机私房菜（从 wish 升级为 saved），成功写入 custom-dishes 且保留内置食材与做法步骤。
  const renamed = preview.card.name.slice(0, 18) + '·甲家版';
  const saveRes = b.invoke('neighborhood_mail_recipe_apply', {
    mailId: received.id,
    action: 'save',
    newName: renamed,
  }) as NeighborhoodRecipeApplyResult;
  assert.equal(saveRes.state, 'saved');
  assert.ok(saveRes.dishId?.startsWith('custom-'));

  const allB = catalog(b.dataDir, readDiningState(b.dataDir));
  const savedDish = lookup(allB, renamed);
  assert.ok(savedDish);
  assert.deepEqual(savedDish.ingredients, preview.card.ingredientIds);
  assert.deepEqual(savedDish.steps, preview.card.steps);

  // P2-6：保存成功后，无论无改名还是显式传入新名字再次调用 save，都必须幂等返回 already_applied 且不建第二份菜谱！
  const saveAgain = b.invoke('neighborhood_mail_recipe_apply', {
    mailId: received.id,
    action: 'save',
  }) as NeighborhoodRecipeApplyResult;
  assert.equal(saveAgain.state, 'already_applied');
  const saveRenameAgain = b.invoke('neighborhood_mail_recipe_apply', {
    mailId: received.id,
    action: 'save',
    newName: '绝不该再建第二份',
  }) as NeighborhoodRecipeApplyResult;
  assert.equal(saveRenameAgain.state, 'already_applied');
  assert.equal(lookup(catalog(b.dataDir, readDiningState(b.dataDir)), '绝不该再建第二份'), undefined);

  // 4. 校验回执记录 recipeDeliveredAt 且本机学习状态绝不回传寄件人甲。
  a.transport.scan();
  const outMailA = a.snapshot().mails.find(m => m.id === sent.id)!;
  assert.equal(outMailA.recipeApplied, undefined);
  assert.ok((outMailA.recipeDeliveredAt ?? 0) > 0);
});

test('R14-3：小灶关闭态拒发拒收、协议白名单防伪造、以及旧版对端能力降级拦截', async t => {
  const { a, b, bid } = await setupPair(t, { live: true, diningEnabledA: true, diningEnabledB: false });
  const preview = a.invoke('neighborhood_recipe_preview', { dishId: BUILTIN_DISHES[0].id }) as NeighborhoodRecipePreview;

  // 协议白名单拒绝非法食材、空步骤和超限版本。
  assert.throws(() => publicRecipeCard({ ...preview.card, ingredientIds: ['ingredient-custom-fake'] }));
  assert.throws(() => publicRecipeCard({ ...preview.card, steps: [] }));
  assert.throws(() => publicRecipeCard({ ...preview.card, version: 2 }));
  const cleaned = mailContent({
    id: randomUUID(), kind: 'postcard', title: '测试', body: '正文', paper: 'cream', seal: 'star',
    createdAt: Date.now(),
    recipe: { ...preview.card, dishId: 'leak', privateNote: 'secret' } as unknown as typeof preview.card,
  });
  assert.deepEqual(Object.keys(cleaned.recipe!).sort(), ['flavors', 'ingredientIds', 'name', 'steps', 'version']);

  const recipeInput = { peerId: bid, kind: 'postcard', title: '菜谱', body: '先预览',
    recipeDishId: BUILTIN_DISHES[0].id, recipePreviewHash: preview.previewHash, clientRequestId: 'preview-required' };
  for (const patch of [{ recipePreviewHash: undefined }, { recipePreviewHash: ' ' }, { clientRequestId: undefined },
    { clientRequestId: ' ' }, { recipePreviewHash: '不匹配' }]) {
    assert.throws(() => a.invoke('neighborhood_mail_send', { ...recipeInput, ...patch }), /预览|请求编号/);
  }
  assert.equal(a.mailbox.snapshot().mails.length, 0);

  // P1-3：小灶关闭态的乙尝试寄出菜谱必须被服务端拦截。
  assert.throws(() => b.invoke('neighborhood_mail_send', {
    peerId: a.snapshot().identity.peerId, kind: 'postcard', title: '菜谱', body: '关小灶寄出应被拦',
    recipeDishId: BUILTIN_DISHES[0].id, recipePreviewHash: preview.previewHash, clientRequestId: 'disabled',
  }), /先开启本机朝暮小灶/);

  // 正常寄送给小灶已关闭的乙：收件成功，但乙尝试应用菜谱时必须被小灶开关拦截且不创建小灶文件。
  a.invoke('neighborhood_mail_send', {
    peerId: bid, kind: 'postcard', title: '菜谱', body: '请收下',
    recipeDishId: BUILTIN_DISHES[0].id, recipePreviewHash: preview.previewHash, clientRequestId: 'receive-disabled',
  });
  await waitFor(() => b.snapshot().mails.some(m => m.direction === 'in' && Boolean(m.recipe)), '乙收到菜谱信');
  const mailB = b.snapshot().mails.find(m => m.direction === 'in')!;
  assert.throws(() => b.invoke('neighborhood_mail_recipe_apply', { mailId: mailB.id, action: 'save' }), /先开启本机朝暮小灶/);
  assert.equal(existsSync(join(b.dataDir, 'dining', 'custom-dishes.json')), false);

  // 模拟乙为不支持 recipeMail 能力的旧版客户端：寄带菜谱卡的信被明确拦截，但普通明信片仍可正常寄送。
  const origSeal = b.pairing.seal.bind(b.pairing);
  t.mock.method(b.pairing, 'seal', (peer: string, seq: number, value: unknown) => {
    if (seq === 0 && value && typeof value === 'object') {
      const stripped = { ...(value as Record<string, unknown>) };
      delete stripped.caps;
      return origSeal(peer, seq, stripped);
    }
    return origSeal(peer, seq, value);
  });
  b.transport.refreshPresence();
  await waitFor(() => a.transport.peerStatus(bid).recipeMailCap === false, '甲识别乙为旧版不支持菜谱卡');
  assert.throws(() => a.invoke('neighborhood_mail_send', {
    peerId: bid, kind: 'postcard', title: '再寄菜谱', body: '会被拦截',
    recipeDishId: BUILTIN_DISHES[0].id, recipePreviewHash: preview.previewHash, clientRequestId: 'unsupported',
  }), /暂不支持手抄菜谱卡片/);
  const plainMail = a.invoke('neighborhood_mail_send', {
    peerId: bid, kind: 'postcard', title: '普通问候', body: '普通信件照常送达',
  }) as NeighborMail;
  assert.equal(plainMail.title, '普通问候');

  // R16.1 回归：带 clientRequestId 发信若中转盘抛错，发件箱不留幽灵“已寄出”信件。
  const beforeOut = a.mailbox.snapshot().mails.length;
  t.mock.method(a.transport, 'send', () => { throw new Error('模拟写盘失败'); });
  assert.throws(() => a.invoke('neighborhood_mail_send', {
    peerId: bid, kind: 'postcard', title: '失败不落幽灵', body: '测试中转失败', clientRequestId: 'ghost-mail-op-1',
  }), /模拟写盘失败/);
  assert.equal(a.mailbox.snapshot().mails.length, beforeOut);
});

test('R14-4：红邮筒前端 SSR 正常渲染含手抄菜谱筛选、菜谱卡预览与学习/心愿操作', async t => {
  const vite = await createServer({
    root: realpathSync.native(fileURLToPath(new URL('..', import.meta.url))),
    configFile: false, esbuild: { jsx: 'automatic' }, optimizeDeps: { noDiscovery: true },
    ssr: { external: ['react', 'react-dom'] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  t.after(() => vite.close());
  const { MailboxView, MailRecipeCard } = await vite.ssrLoadModule('/src/webui/features/neighborhood/MailboxView.tsx');
  const mail: NeighborMail = {
    id: 'm1', fromPeerId: 'p1', fromName: '猫猫', toPeerId: 'me', toName: '小鲸鱼',
    direction: 'in', kind: 'postcard', title: '手抄菜谱 · 番茄炒蛋', body: '超下饭！',
    paper: 'cream', seal: 'cat', createdAt: Date.now(),
    recipe: { version: 1, name: '番茄炒蛋', flavors: ['酸甜'], ingredientIds: ['tomato', 'egg'], steps: ['炒蛋盛出再合炒'] },
  };
  const snapshot: Partial<NeighborhoodSnapshot> = {
    identity: { version: 1, peerId: 'me', bootId: 'b1', displayName: '小鲸鱼' },
    ownerName: '主人',
    paused: false,
    conflict: false,
    pausedPeers: [],
    bindings: [{ peerId: 'p1', displayName: '猫猫', channelId: 'c1', pairedAt: 1 }],
    online: ['p1'],
    pending: [],
    unreadMailCount: 1,
    unclaimedGiftCount: 0,
    mails: [mail],
  };
  const ctx = { invoke: async () => ({}) };
  const html = renderToStaticMarkup(createElement(MailboxView, {
    ctx, data: snapshot as NeighborhoodSnapshot, refresh: async () => {},
  }));
  assert.match(html, /含手抄菜谱/);
  assert.match(html, /📖 菜谱/);
  assert.match(html, /番茄炒蛋/);

  const cardHtml = renderToStaticMarkup(createElement(MailRecipeCard, {
    ctx, mail, refresh: async () => {},
  }));
  assert.match(cardHtml, /手抄私房菜谱 · 番茄炒蛋/);
  assert.match(cardHtml, /番茄/);
  assert.match(cardHtml, /鸡蛋/);
  assert.match(cardHtml, /学做收进私房菜/);
  assert.match(cardHtml, /加入馋虫心愿/);
});
