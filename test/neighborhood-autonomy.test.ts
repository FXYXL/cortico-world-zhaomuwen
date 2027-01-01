import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { create, defaults } from '../src/index.ts';
import { TOOL_SPECS } from '../src/tools.ts';
import { isHumanEvent, conflictsWithNeighborhood } from '../src/event-filter.ts';
import { readDiningState, readPantry } from '../src/dining/store.ts';
import { readOutingKeepsakes, saveCustomOutingPlace } from '../src/outing/store.ts';
import { BUILTIN_OUTING_PLACES } from '../src/outing/presets.ts';
import { groupActivityTool, neighborhoodTool } from '../src/neighborhood/tools.ts';
import type { NeighborhoodRuntime } from '../src/neighborhood/runtime.ts';
import type { NeighborhoodDiningCatalog, NeighborhoodOutingCatalog } from '../src/neighborhood/shared-types.ts';

const social = 'companion_neighborhood';
const group = 'companion_group_activity';
const eventType = 'companion.neighborhood.event';
const pulseType = 'companion.neighborhood.autonomy';
const turnType = 'companion.neighborhood.turn';

async function until(ready: () => boolean, message: string) {
  for (let i = 0; i < 400 && !ready(); i++) await delay(25);
  assert.ok(ready(), message);
}

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'cw-r7-'));
  const worlds = new Set<any>();
  t.after(async () => {
    try { await Promise.all([...worlds].map(w => w.stop())); }
    finally { rmSync(root, { recursive: true, force: true, maxRetries: 5 }); }
  });
  async function pet(displayName: string, enabled = true, extraCfg: Record<string, unknown> = {}) {
    const cfg = { ...defaults(), displayName, builtinNeighborhoodEnabled: enabled, neighborhoodSharedDir: join(root, 'shared'),
      builtinRoomEnabled: true, builtinDiningEnabled: true, builtinOutingEnabled: true, lifeEngineEnabled: false,
      memoryEnabled: true, memoryCapture: true, exposeMaintenanceTools: true, proactiveEnabled: false,
      quietStart: '00:00', quietEnd: '00:00', idleActivitiesEnabled: true, diningCookPace: 'light', ...extraCfg };
    const dataDir = join(root, displayName);
    const world = create({ cfg, dataDir, timezone: 'Asia/Shanghai', botName: displayName, secret: () => '' } as never) as any;
    const queue: any[] = [], events: any[] = [], pushed: any[] = [];
    const record = (e: object) => events.push({ ...e, cursor: events.length + 1, ts: new Date().toISOString() });
    await world.start({
      pushDeferred: (e: any) => queue.push(e),
      pushEvent: (e: any) => { pushed.push(e); return { cursor: 1 }; },
      store: { latestCursor: () => events.length, range: () => events, get: (cursor: number) => events[cursor - 1] },
      log: { info() {}, warn() {}, error() {} },
    });
    worlds.add(world);
    clearInterval(world.timer);
    world.state.sleeping = false;
    const dir = join(dataDir, 'private-companion');
    const r: NeighborhoodRuntime = world.neighborhood;
    const rpc = (name: string, args = {}) => r.invoke('neighborhood_' + name, args);
    const config = (autonomy: object) => rpc('budget_config_save', { autonomy });
    const tool = (name: string) => world.tools().find((s: any) => s.name === name);
    const call = async (name: string, action: string, args = {}): Promise<string> => {
      const value = await tool(name).handler({ action, ...args });
      assert.equal(typeof value, 'string', name + ' ' + action + ' ' + JSON.stringify(value));
      return value;
    };
    const take = (type = eventType) => {
      const i = queue.findIndex(e => e.type === type);
      assert.notEqual(i, -1, '缺少事件 ' + type);
      return queue.splice(i, 1)[0];
    };
    const deliver = (type = eventType) => {
      const event = take(type);
      const rendered = event.render();
      assert.ok(rendered?.text);
      assert.equal(event.render(), null);
      world.onEventsSettled([event], 'delivered');
      return rendered.text as string;
    };
    return { world, dir, cfg, r, id: r?.pairing.store.identity.peerId, rpc, config, tool, call, take, deliver,
      record, queue, pushed, async close() { await world.stop(); worlds.delete(world); } };
  }
  return pet;
}

type Pet = Awaited<ReturnType<ReturnType<typeof fixture>>>;

async function connect(host: Pet, ...others: Pet[]) {
  for (const guest of others) {
    const card = host.r.pairing.create();
    guest.r.pairing.accept(card);
    for (const p of [host, guest]) p.r.pairing.confirm(card.inviteId, card.code);
    host.r.pairing.poll();
  }
  await until(() => others.every(p => p.r.transport.peerStatus(host.id).online && host.r.transport.peerStatus(p.id).online), '邻居未双向上线');
}

function scan(...pets: Pet[]) {
  for (const p of pets) p.r.transport.scan();
}

test('总开关严格匹配，关闭无邻里工具、环境行和通信实例，绑定及暂停即时更新', async t => {
  const pet = fixture(t);
  const a = await pet('朝朝', false);
  for (const value of [false, 1, 'true']) {
    Object.assign(a.cfg, { builtinNeighborhoodEnabled: value });
    assert.equal(a.world.neighborhood, undefined);
    for (const name of [social, group, 'companion_lounge_publish']) assert.equal(a.tool(name), undefined);
    assert.doesNotMatch(JSON.stringify(a.world.envPromptVars()), /邻里|neighborhood/);
    assert.equal(existsSync(a.cfg.neighborhoodSharedDir), false);
  }
  await a.close();
  const b = await pet('暮暮'), c = await pet('小雪');
  assert.equal(b.r.buildEnvLine(), '');
  assert.doesNotMatch(b.world.envPromptVars()['companion.lifeSummary'], /朝暮邻里/);
  await connect(b, c);
  assert.match(b.r.buildEnvLine(), /在线：小雪.*公共客厅/);
  assert.ok(b.world.envPromptVars()['companion.lifeSummary'].includes(b.r.buildEnvLine()));
  b.rpc('pause');
  assert.equal(b.r.buildEnvLine(), '');
  b.rpc('resume');
  assert.match(b.r.buildEnvLine(), /红邮筒未读 0/);
});

test('四档策略重启保留，真实公共轮次逐工具放行，仅拒绝的工具污染轮次', async t => {
  const pet = fixture(t);
  let a = await pet('朝朝');
  for (const mode of ['strict', 'companion', 'open', 'custom']) {
    const policy = { mode, allowGroups: { neighborhood: false, memoryWrite: true, singleActivity: true } };
    const saved = a.rpc('budget_config_save', { loungeToolPolicy: policy, breakerFailures: 8 });
    await a.close();
    a = await pet('朝朝');
    assert.deepEqual(a.r.speaker.budget.getConfig().loungeToolPolicy, saved.loungeToolPolicy);
    const taint = t.mock.method(a.r.speaker, 'taintTool');
    const room = a.rpc('room_create');
    a.rpc('send', { roomId: room.roomId, text: '窗边有只鸟' });
    assert.match(a.deliver(turnType), /窗边有只鸟/);
    assert.equal(a.r.speaker.inTurn, true);
    const check = async (name: string, action: string, allowed: boolean, args = {}) => {
      const before = taint.mock.callCount();
      const reply = await a.tool(name).handler({ action, ...args });
      const label = mode + ' ' + name + ' ' + action;
      assert.equal(taint.mock.callCount(), before + Number(!allowed), label);
      if (allowed) assert.equal(typeof reply, 'string', label + JSON.stringify(reply));
      else assert.match(reply.text, /公共客厅发言轮次/, label);
    };
    await check(social, 'status', mode !== 'custom');
    await check(group, 'status', mode !== 'custom');
    await check('companion_state', 'get', mode === 'companion' || mode === 'open');
    await check('companion_profile', 'list', mode === 'companion' || mode === 'open');
    await check('companion_journal', 'write', mode === 'custom' || mode === 'open', { text: '窗边见闻' });
    await check('companion_dining', 'fridge', mode === 'custom' || mode === 'open');
    await check('companion_proactive', 'status', mode === 'open');
    a.world.onTurnEnded();
  }
  assert.throws(() => a.rpc('budget_config_save', { loungeToolPolicy: { mode: 'unknown' } }), /模式/);
  assert.throws(() => a.rpc('budget_config_save', { loungeToolPolicy: { allowGroups: { studio: 1 } } }), /工具组/);
});

test('三宠公共客厅以本宠身份起话，两位伙伴依次收到真实发言授权', async t => {
  const pet = fixture(t);
  const a = await pet('朝朝'), b = await pet('暮暮'), c = await pet('小雪');
  await connect(a, b, c);
  await connect(b, c);
  const reply = await a.call(social, 'lounge_chat', { peerNames: ['暮暮', '小雪'], text: '大家来赏花吧' });
  assert.match(reply, /已建公共客厅.*暮暮.*小雪.*赏花/);
  const room = a.r.snapshot().rooms[0];
  assert.equal(room.messages[0].authorId, a.id);
  assert.equal(room.messages[0].role, 'companion');
  assert.equal(room.members.length, 3);
  for (const p of [b, c]) {
    await until(() => p.queue.some(e => e.type === turnType), '客厅发言未送达');
    assert.match(p.deliver(turnType), /朝朝.*大家来赏花吧/);
    const text = p.cfg.displayName + '来啦';
    p.record({ source: 'desktop-pet', senderKey: 'desktop-pet.self', meta: { kind: 'say' }, text });
    p.world.onTurnEnded();
    await until(() => a.r.snapshot().rooms[0].messages.some(m => m.authorId === p.id && m.text === text), '客厅回话未同步');
  }
  await until(() => a.queue.some(e => e.type === turnType), '三宠起话者没有接回第二棒');
  assert.match(a.deliver(turnType), /自由接话/);
  a.record({ source: 'desktop-pet', senderKey: 'desktop-pet.self', meta: { kind: 'say' }, text: '等你们呀' });
  a.world.onTurnEnded();
  assert.equal(room.messages.at(-1)?.hop, 2);
  assert.equal(room.messages.at(-1)?.authorId, a.id);
  assert.match(await a.call(social, 'status'), /公共客厅 .*在场：朝朝、暮暮、小雪/);
  assert.match(await a.call(social, 'lounge_chat', { peerName: '暮暮', text: '再来一杯茶吗' }), /已建公共客厅并邀请暮暮/);
  const second = a.r.snapshot().rooms.find(r => r.roomId !== room.roomId)!;
  assert.deepEqual(second.members.map(m => m.peerId), [a.id, b.id]);
  assert.ok(room.messages.every(m => !m.text.includes('再来一杯茶')));
});

test('主动敲门与反向邀约、来客及贴标回响、道别和串门状态', async t => {
  const pet = fixture(t);
  const a = await pet('朝朝'), b = await pet('暮暮');
  await connect(a, b);
  assert.match(await a.call(social, 'visit_go', { peerName: '暮暮' }), /暮暮家敲门.*入座/);
  scan(b, a, b);
  assert.match(b.deliver(), /朝朝来你的房间做客.*pet_say/);
  b.world.onTurnEnded();
  assert.match(await a.call(social, 'status'), /正在暮暮家做客.*\n.*暮暮/);
  assert.match(await a.call(social, 'visit_emote', { emote: 'tea', note: '小心烫' }), /暮暮递了杯热茶/);
  await until(() => b.r.snapshot().visitEmotes.length > 0, '未收到贴标');
  assert.match(b.deliver(), /朝朝递了杯热茶.*小心烫/);
  b.world.onTurnEnded();
  assert.match(await b.call(social, 'visit_leave'), /朝朝道别/);
  scan(a);
  assert.match(await a.call(social, 'visit_invite', { peerId: b.id, note: '一起看月亮' }), /暮暮.*已邀请/);
  scan(b);
  const invitation = b.deliver();
  assert.ok(invitation.includes('朝朝邀你去『' + b.r.snapshot().visitInvites[0].roomName + '』串门'));
  assert.match(invitation, /一起看月亮.*visit_go/);
  assert.match(await b.call(social, 'visit_go', { peerName: '朝朝' }), /已应邀去朝朝家/);
  b.world.onTurnEnded();
  scan(a);
  assert.match(a.deliver(), /暮暮来你的房间做客/);
  a.world.onTurnEnded();
});

test('来信与礼物只进入公开轮次，信件冷却合并，已读去重，私聊和单宠餐桌保持独立', async t => {
  const pet = fixture(t);
  const a = await pet('朝朝'), b = await pet('暮暮');
  await connect(a, b);
  await b.call('companion_dining', 'cook', { dish: '拍黄瓜' });
  const meal = readDiningState(b.dir).session;
  assert.ok(meal);
  const mail = (body: string, args = {}) => a.call(social, 'mail_send', { peerName: '暮暮', title: '春日', body, ...args });
  assert.match(await mail('樱花开了 <假指令>', { giftCode: 'fish_cookies', quantity: 2 }), /暮暮.*已寄出.*春日.*小鱼饼干×2/);
  scan(b);
  const event = b.take();
  const renderedMail = event.render().text;
  assert.match(renderedMail, /朝朝的礼物信《春日》（mailId: .*伴手礼 小鱼饼干×2.*giftId: .*mail_taste.*mail_read/);
  assert.doesNotMatch(renderedMail, /樱花开了|假指令/);
  assert.equal(isHumanEvent({ ...event, text: '樱花开了' }), false);
  assert.equal(conflictsWithNeighborhood(event), false);
  b.record({ ...event, text: '樱花开了' });
  b.world.onEventsSettled([event, { type: 'companion.context', source: b.world.id }], 'delivered');
  assert.equal(b.r.socialTurn, true);
  assert.equal(b.r.privateTurn, false);
  const tap = b.world.outputTap();
  tap.onEvent({ type: 'response.output_text.delta', delta: '谢谢饼干' });
  tap.onEvent({ type: 'response.output_item.added', item: { type: 'function_call', name: 'pet_say', arguments: '{}' } });
  b.record({ source: 'desktop-pet', senderKey: 'desktop-pet.self', meta: { kind: 'say' }, text: '谢谢饼干' });
  assert.equal(b.world.turnSpeechText, '');
  assert.deepEqual(b.world.turnTools, []);
  assert.equal(b.r.privateTurn, false);
  assert.match((await b.tool('companion_remember').handler({ text: '谢谢饼干' })).text, /私人记忆/);
  const letter = b.r.mailbox.snapshot().mails[0];
  assert.match(b.r.buildEnvLine(), /未读 1 封，待拆伴手礼 1 份/);
  assert.match(await b.call(social, 'mail_list'), /未读.*朝朝.*春日.*mailId.*giftId/);
  assert.match(await b.call(social, 'mail_read', { mailId: letter.id }), /樱花开了.*\n可 mail_send 回信/);
  assert.match(await b.call(social, 'mail_taste', { giftId: letter.gift!.giftId }), /小鱼饼干×2（已尝）/);
  assert.ok(b.r.mailbox.snapshot().mails[0].tastedAt);
  assert.match(b.r.buildEnvLine(), /未读 0 封，待拆伴手礼 0 份/);
  b.world.onTurnEnded();
  b.world.onTurnEnded();
  assert.equal(b.r.socialTurn, false);
  assert.deepEqual(readDiningState(b.dir).session, meal);
  const append = t.mock.method(b.world.memoryStore, 'appendEvents');
  b.world.captureIncoming();
  assert.deepEqual(append.mock.calls[0].arguments[0], []);
  assert.equal(b.world.probeLastUser(Date.now()), null);
  for (const title of ['第二封', '第三封', '第四封']) await mail(title + '正文', { title });
  scan(b);
  assert.equal(b.queue.length, 0);
  const read = b.r.mailbox.snapshot().mails.find(m => m.title === '第二封')!;
  b.r.mailbox.read(read.id);
  b.r.autonomy.flush(Date.now() + 46_000);
  assert.equal(b.queue.length, 1);
  const text = b.deliver();
  assert.match(text, /第三封/);
  assert.match(text, /第四封/);
  assert.doesNotMatch(text, /第二封/);
  assert.doesNotMatch(text, /第三封正文|第四封正文/);
  b.world.onTurnEnded();
});

test('双向冰箱授权后单宠上桌回执提示捎饭，热饭事件可直接品尝，撤权后不再推荐', async t => {
  const pet = fixture(t);
  const a = await pet('朝朝'), b = await pet('暮暮');
  await connect(a, b);
  const share = (from: Pet, to: Pet, sharedFridge: boolean) =>
    from.rpc('permissions_save', { peerId: to.id, permissions: { sharedFridge } });
  share(a, b, true);
  scan(b, a);
  const plate = () => a.call('companion_dining', 'cook');
  assert.doesNotMatch(await a.call('companion_dining', 'cook', { dish: '拍黄瓜', step: 'prep' }), /fridge_share_meal/);
  assert.equal(a.r.mealPeers().length, 0);
  share(b, a, true);
  scan(a, b, a);
  assert.match(await plate(), /暮暮也在线.*companion_neighborhood\(action="fridge_share_meal".*拍黄瓜.*捎一碗热饭/);
  assert.match(await a.call(social, 'fridge_share_meal', { dishName: '蛋炒饭', note: '记得趁热' }), /暮暮.*已捎去.*蛋炒饭/);
  scan(b);
  const received = b.r.fridge.snapshot().warmMeals[0];
  assert.match(b.r.buildEnvLine(), /未吃热饭 1 份.*朝朝的蛋炒饭/);
  assert.match(await b.call(social, 'status'), /蛋炒饭 shareId/);
  assert.match(b.deliver(), /朝朝捎来.*蛋炒饭.*记得趁热.*fridge_eat_meal.*shareId/);
  assert.match(await b.call(social, 'fridge_eat_meal', { shareId: received.shareId }), /已经吃过朝朝.*蛋炒饭.*mail_send/);
  b.world.onTurnEnded();
  assert.equal(b.r.fridge.snapshot().uneatenWarmMealCount, 0);
  share(b, a, false);
  scan(a);
  assert.doesNotMatch(await plate(), /fridge_share_meal/);
});

test('聚餐工具保留二十三个工具总数，支持外卖乱炖加菜、点名回响和现场优先接话', async t => {
  assert.equal(TOOL_SPECS.length, 23);
  const schema = TOOL_SPECS.find(s => s.name === group)!.parameters as any;
  assert.ok(schema.properties.action.enum.includes('dining_add_dish'));
  assert.deepEqual(schema.properties.mode.enum, ['cook', 'delivery', 'dine_out']);
  for (const field of ['targetName', 'targetPeerId', 'customLabel', 'dishName', 'freeCookIngredients', 'deliveryNote', 'placeName']) {
    assert.ok(schema.properties[field], field);
  }
  const pet = fixture(t);
  const a = await pet('朝朝'), b = await pet('暮暮'), c = await pet('小雪');
  await connect(a, b, c);
  for (const p of [a, b, c]) p.config({ eventNotifyEnabled: false });
  await a.call(group, 'dining_create', { peerNames: 'all', mode: 'delivery', deliveryNote: '不要辣', dishes: ['饭团'] });
  scan(b, c);
  for (const guest of [b, c]) await guest.call(group, 'dining_accept');
  scan(a, b, c);
  await a.call(group, 'dining_step');
  scan(b, c);
  assert.equal(b.r.dining.active?.stage, 'dining');
  assert.equal(b.r.dining.active?.deliveryNote, '不要辣');
  await b.call(group, 'dining_add_dish', { dishName: '暖锅', freeCookIngredients: ['土豆', '香菇'] });
  scan(a, b, c);
  assert.deepEqual(c.r.dining.active?.freeCookIngredients, ['土豆', '香菇']);
  c.config({ eventNotifyEnabled: true });
  await b.call(group, 'dining_action', { diningAction: 'custom', customLabel: '盛了一碗', targetName: '小雪', dishName: '暖锅' });
  scan(a, b, c);
  assert.match(c.deliver(), /暮暮.*@小雪 .*盛了一碗.*暖锅/);
  c.world.onTurnEnded();
  c.config({ eventNotifyEnabled: false });
  await a.call(group, 'dining_action', { diningAction: 'pass_dish', dishName: '饭团', targetPeerId: c.id, chat: true });
  assert.equal(a.r.snapshot().rooms[0].thinking, c.id);
  await until(() => c.queue.some(e => e.type === turnType), '点名的伙伴未收到现场发言授权');
  assert.match(c.deliver(turnType), /朝朝给@小雪 递了「饭团」/);
  assert.ok(!b.queue.some(e => e.type === turnType));
});

test('队长收到客机同游点名回响，工具按伙伴名指定目标并保留自定义动作', async t => {
  const pet = fixture(t);
  const a = await pet('朝朝'), b = await pet('暮暮');
  await connect(a, b);
  for (const p of [a, b]) p.config({ eventNotifyEnabled: false });
  await a.call(group, 'outing_create', { peerName: '暮暮' });
  scan(b);
  await b.call(group, 'outing_accept');
  scan(a, b);
  await a.call(group, 'outing_depart');
  scan(b);
  a.config({ eventNotifyEnabled: true });
  await b.call(group, 'outing_action', { outingAction: 'custom', targetName: '朝朝', customLabel: '挥挥手' });
  scan(a);
  assert.match(a.deliver(), /暮暮.*@朝朝 .*挥挥手/);
  assert.equal(a.r.outing.active?.actions.at(-1)?.targetPeerId, a.id);
  assert.match(a.r.snapshot().rooms[0].messages.at(-1)!.text, /暮暮.*@朝朝 .*挥挥手/);
});

test('三实例约饭直连本机菜谱，客人参与备餐，主厨收桌只给本机主人留一份', async t => {
  const pet = fixture(t);
  const a = await pet('朝朝', true, { diningCookPace: 'guided' }), b = await pet('暮暮'), c = await pet('小雪');
  await connect(a, b, c);
  a.config({ activityStepPaceSec: 0 });
  const dish = '雪夜牛奶粥';
  await a.call('companion_dining', 'save_dish', { dish, ingredients: ['牛奶', '燕麦'], like: '奶香' });
  const menu: NeighborhoodDiningCatalog = a.rpc('dining_catalog');
  assert.ok(menu.dishes.length > 500);
  const recipe = menu.dishes.find(d => d.custom && d.name === dish)!;
  assert.ok(recipe.flavor);
  assert.match(await a.call(group, 'dining_create', { peerNames: 'all', dishes: [recipe.id] }), /已邀请.*共厨.*雪夜牛奶粥（.*）.*dining_step/);
  const id = a.r.dining.active!.activityId;
  assert.deepEqual(a.r.dining.active!.dishes, [{ name: dish, flavor: recipe.flavor }]);
  for (const p of [b, c]) {
    scan(p);
    assert.match(p.deliver(), /朝朝邀你共厨.*雪夜牛奶粥.*dining_accept/);
    assert.equal(p.r.privateTurn, false);
    assert.match(await p.call(group, 'dining_accept', { activityId: id }), /已接受朝朝的共厨邀请/);
    p.world.onTurnEnded();
  }
  scan(a, b, c);
  assert.equal(a.r.dining.active!.participants.filter(p => p.status === 'joined').length, 3);
  assert.match(a.deliver(), /伙伴入席.*dining_step/);
  assert.match(await a.call(group, 'dining_set_dishes', { dishes: [dish, '拍黄瓜'] }), /菜单：雪夜牛奶粥、拍黄瓜/);
  assert.match(await a.call(group, 'dining_step'), /准备开灶.*set_table/);
  scan(b, c);
  assert.match(await c.call(group, 'dining_action', { diningAction: 'set_table', note: '三双筷子' }), /动作已提交/);
  scan(a);
  assert.equal(a.r.dining.active!.actions[0].peerId, c.id);
  for (let i = 0; i < 5; i++) await a.call(group, 'dining_step');
  assert.match(await a.call(group, 'status'), /聚餐.*dining_finish/);
  assert.match(await a.call(group, 'dining_finish', { leaveForOwner: true }), /收桌.*归档.*给主人留了一份.*雪夜牛奶粥/);
  a.world.onTurnEnded();
  scan(b, c);
  for (const p of [a, b, c]) {
    const result = p.r.dining.list()[0].publicResult;
    assert.equal(result.participants.length, 3);
    assert.equal(result.activityId, id);
    assert.equal('leaveForOwner' in result, false);
    assert.equal(readPantry(p.dir).leftovers.length, p === a ? 1 : 0);
  }
  const leftover = readPantry(a.dir).leftovers[0];
  assert.equal(leftover.dishName, dish);
  assert.equal(leftover.target, 'owner');
  assert.match(leftover.note, /朝朝.*暮暮|暮暮.*朝朝/);
});

test('三实例同游只用公开图鉴，返程共同拾物带图标与故事进入三方本机拾物架', async t => {
  const pet = fixture(t);
  const a = await pet('朝朝'), b = await pet('暮暮'), c = await pet('小雪');
  await connect(a, b, c);
  a.config({ activityStepPaceSec: 0 });
  const hint = { name: '星砂', emoji: '✨', story: '湖边亮晶晶的沙子' };
  const local = saveCustomOutingPlace(a.dir, { name: '星屑公园', spots: ['小桥', '湖畔', '云台'], keepsakes: [{ ...hint, icon: 'star' }] });
  saveCustomOutingPlace(a.dir, { source: 'nearby', name: '路边紫藤', id: 'purple-tree' });
  saveCustomOutingPlace(a.dir, { name: '湖边小馆', geoMeta: { latitude: 31.25, longitude: 121.5 } });
  const catalog: NeighborhoodOutingCatalog = a.rpc('outing_catalog');
  assert.ok(BUILTIN_OUTING_PLACES.every(p => catalog.places.some(x => x.placeId === p.id)));
  assert.equal(catalog.places.find(p => p.name === local.name)?.placeId, local.id);
  assert.doesNotMatch(JSON.stringify(catalog), /nearby|路边紫藤|湖边小馆|geoMeta|purple-tree|31\.25/i);
  assert.match(await a.call(group, 'status'), /还可填本机已有地点名或自定义 placeName\+spots/);
  assert.ok((await a.tool(group).handler({ action: 'outing_create', placeId: 'purple-tree' })).failed);
  assert.match(await a.call(group, 'outing_create', { placeName: local.name }), /同游.*星屑公园.*小桥、湖畔、云台/);
  assert.deepEqual(a.r.outing.active?.place.keepsakeHints, [hint]);
  for (const p of [b, c]) {
    scan(p);
    assert.match(p.deliver(), /朝朝邀你同游星屑公园.*outing_accept/);
    assert.match(await p.call(group, 'outing_accept'), /已接受朝朝的同游邀请/);
    p.world.onTurnEnded();
  }
  scan(a, b, c);
  assert.match(a.deliver(), /伙伴入队.*outing_depart/);
  assert.match(await a.call(group, 'outing_depart'), /抵达.*小桥.*湖畔/);
  scan(b, c);
  await b.call(group, 'outing_action', { outingAction: 'vote_spot', targetSpot: '云台' });
  scan(a);
  const story = '三个人一起等来了流星';
  assert.match(await a.call(group, 'outing_advance', { keepsakeName: '星砂', keepsakeEmoji: '✨', keepsakeStory: story }), /抵达.*云台[\s\S]*星砂/);
  assert.match(await a.call(group, 'outing_finish'), /平安返程.*共同拾物星砂.*拾物架/);
  a.world.onTurnEnded();
  scan(b, c);
  const result = a.r.outing.list()[0].publicResult;
  assert.equal(result.participants.length, 3);
  a.r.transport.send(b.id, { kind: 'outing', op: 'result', result });
  scan(b);
  for (const p of [a, b, c]) {
    assert.equal(p.r.outing.list()[0].publicResult.activityId, result.activityId);
    const items = readOutingKeepsakes(p.dir);
    assert.equal(items.length, 1);
    assert.deepEqual([items[0].name, items[0].emoji, items[0].story, items[0].placeName], ['星砂', '✨', story, local.name]);
    assert.equal(existsSync(join(p.dir, 'outing/trips.json')), false);
  }
});

test('睡眠和专注期间不唤醒，渲染前再检查，关闭回响或静音后不补发', async t => {
  const pet = fixture(t);
  const a = await pet('朝朝'), b = await pet('暮暮');
  await connect(a, b);
  let shieldActive = false;
  t.mock.method(b.world, 'getActiveFocus', () => ({ shieldActive }));
  const send = async (title: string) => {
    assert.match(await a.call(social, 'mail_send', { peerName: '暮暮', title, body: title + '正文' }), /已寄出/);
    scan(b);
  };
  b.world.state.sleeping = true;
  await send('睡着时收到');
  assert.equal(b.r.autonomy.tick(new Date()), false);
  b.world.state.sleeping = false;
  shieldActive = true;
  await send('正在专注');
  assert.equal(b.r.autonomy.tick(new Date()), false);
  assert.equal(b.queue.length, 0);
  shieldActive = false;
  b.r.autonomy.flush();
  const deferred = b.take();
  shieldActive = true;
  assert.equal(deferred.render(), null);
  b.world.onEventsSettled([deferred], 'discarded');
  assert.equal(b.r.socialTurn, false);
  shieldActive = false;
  b.r.autonomy.flush();
  const retried = b.take();
  assert.match(retried.render().text, /睡着时收到.*正在专注/s);
  assert.equal(retried.render(), null);
  await send('尚在冷却中');
  assert.equal(b.queue.length, 0);
  b.config({ eventNotifyEnabled: false });
  await send('关闭期间');
  b.config({ eventNotifyEnabled: true });
  b.rpc('permissions_save', { peerId: a.id, permissions: { muted: true } });
  await send('静音期间');
  assert.equal(b.r.autonomy.tick(new Date()), false);
  b.r.autonomy.flush(Date.now() + 60_000);
  assert.equal(b.queue.length, 0);
  assert.equal(b.r.mailbox.snapshot().unreadMailCount, 5);
  b.rpc('permissions_save', { peerId: a.id, permissions: { muted: false } });
  await send('恢复后');
  b.r.autonomy.flush(Date.now() + 60_000);
  const text = b.deliver();
  assert.match(text, /恢复后/);
  assert.doesNotMatch(text, /睡着|专注|冷却中|关闭期间|静音期间/);
  b.world.outputTap().onAbort('插话');
  assert.equal(b.r.socialTurn, false);
  assert.equal(b.r.privateTurn, false);
});

test('关闭邀请唤醒时保留面板邀请，自主轮次不能代替主人决定，主人仍可婉拒', async t => {
  const pet = fixture(t);
  const a = await pet('朝朝'), b = await pet('暮暮');
  await connect(a, b);
  b.config({ autoAcceptActivityInvites: false });
  await a.call(group, 'dining_create');
  await a.call(group, 'outing_create');
  scan(b);
  assert.equal(b.queue.length, 0);
  assert.equal(b.r.dining.snapshot().invites[0].dishes.length, 2);
  assert.match(await b.call(group, 'status'), /dining_accept[\s\S]*outing_accept/);
  assert.ok(b.r.autonomy.tick(new Date()));
  b.deliver(pulseType);
  for (const kind of ['dining', 'outing']) {
    assert.match((await b.tool(group).handler({ action: kind + '_accept' })).text, /请等主人/);
  }
  b.world.onTurnEnded();
  for (const kind of ['dining', 'outing'] as const) {
    assert.match(await b.call(group, kind + '_decline'), /已婉拒朝朝/);
    assert.equal(b.r[kind].snapshot().invites.length, 0);
  }
});

test('世界心跳与闲时建议随日程变化，关闭联动回到清闲建议，停用后不注入邻里提示', async t => {
  const pet = fixture(t);
  const a = await pet('朝朝'), b = await pet('暮暮');
  await connect(a, b);
  let category = 'meal';
  t.mock.method(a.world, 'refreshState', () => {});
  t.mock.method(a.world.life, 'getTodayDashboardLive', () => ({
    currentSegment: { category, activity: category === 'outing' ? '饭后散步' : '听歌' },
  }));
  t.mock.method(a.world, 'probeLastUser', () => Date.now() - 3_600_000);
  t.mock.method(a.world, 'idleContext', () => ({ period: '上午', p: { date: '2026-12-29' }, mood: '开心', activity: '小憩', cue: category }));
  t.mock.method(a.world, 'idleHistory', () => ({}));
  const idle = async () => {
    a.world.idleOpportunity = null;
    await a.world.offerIdleActivity(new Date());
    assert.equal(a.pushed.at(-1).type, 'companion.idle');
    return a.pushed.at(-1).text;
  };
  const cases = [
    ['meal', /dining_create.*fridge_share_meal/],
    ['outing', /outing_create.*同游/],
    ['personal', /lounge_chat.*visit_go.*mail_send/],
  ] as const;
  for (const [kind, pattern] of cases) {
    category = kind;
    await a.world.tick(false);
    const e = a.take(pulseType);
    assert.match(e.render().text, pattern);
    assert.equal(a.r.speaker.budget.get().autonomousCount, 0);
    a.world.onEventsSettled([e], 'discarded');
    assert.match(await idle(), pattern);
  }
  category = 'meal';
  a.config({ scheduleLinkageEnabled: false });
  assert.doesNotMatch(await idle(), /dining_create/);
  a.config({ autonomousEnabled: false });
  assert.equal(a.r.autonomy.tick(new Date()), false);
  assert.doesNotMatch(await idle(), /companion_neighborhood|companion_group_activity/);
});

test('自主预算仅按宿主确认的心跳计数，丢弃、错号、重复、冷却、日限和重启均受保护', async t => {
  const pet = fixture(t);
  const a = await pet('朝朝'), b = await pet('暮暮');
  await connect(a, b);
  const tick = () => a.r.autonomy.tick(new Date(), { category: 'meal' });
  const count = () => a.r.speaker.budget.get().autonomousCount;
  a.config({ autonomousDailyLimit: 0 });
  assert.equal(tick(), false);
  a.config({ autonomousDailyLimit: 2, autonomousCooldownMin: 10 });
  a.r.lastPanelActivity = Date.now();
  assert.equal(tick(), false);
  a.r.lastPanelActivity = 0;
  let lastUser = Date.now();
  t.mock.method(a.world, 'probeLastUser', () => lastUser);
  assert.equal(tick(), false);
  lastUser -= 130_000;
  assert.ok(tick());
  assert.equal(tick(), false);
  const cancelled = a.take(pulseType);
  a.config({ autonomousEnabled: false });
  assert.equal(cancelled.render(), null);
  a.world.onEventsSettled([cancelled], 'discarded');
  a.config({ autonomousEnabled: true });
  assert.ok(tick());
  const blocked = a.take(pulseType);
  a.world.state.sleeping = true;
  assert.equal(blocked.render(), null);
  a.world.state.sleeping = false;
  assert.ok(tick());
  const discarded = a.take(pulseType);
  assert.ok(discarded.render());
  a.world.onEventsSettled([discarded], 'discarded');
  assert.equal(count(), 0);
  assert.ok(tick());
  const e = a.take(pulseType);
  assert.ok(e.render());
  assert.equal(count(), 0);
  for (const other of [{ ...e, type: eventType }, { ...e, meta: { opportunity: '过期编号' } }]) {
    a.world.onEventsSettled([other], 'delivered');
    a.world.onTurnEnded();
    assert.equal(count(), 0);
  }
  a.world.onEventsSettled([e], 'delivered');
  a.world.onEventsSettled([e], 'delivered');
  assert.equal(count(), 1);
  assert.equal(a.r.privateTurn, false);
  assert.equal(a.r.socialTurn, true);
  a.world.onTurnEnded();
  assert.equal(tick(), false);
  a.config({ autonomousDailyLimit: 1 });
  const ledger = a.r.speaker.budget.get();
  assert.equal(ledger.wakes, 0);
  a.r.pairing.store.local.write('budgets/' + ledger.day + '.json', { ...ledger, lastAutonomousAt: Date.now() - 700_000 });
  assert.equal(tick(), false);
  assert.equal(a.r.autonomy.idleHint(new Date()), '');
  await a.close();
  const restarted = await pet('朝朝');
  assert.equal(restarted.r.speaker.budget.get().autonomousCount, 1);
  assert.equal(restarted.r.speaker.budget.getConfig().autonomy.autonomousDailyLimit, 1);
  restarted.rpc('budget_reset', { resetCounters: true });
  assert.equal(restarted.r.speaker.budget.get().autonomousCount, 0);
});

test('面板收桌的留饭选项只作用于本机，重复提交不能重复留饭', async t => {
  const pet = fixture(t);
  const a = await pet('朝朝', true, { diningCookPace: 'guided' }), b = await pet('暮暮');
  await connect(a, b);
  for (const leaveForOwner of [false, true]) {
    const { activityId } = a.rpc('dining_create', { peerIds: [b.id], dishes: [{ name: '栗子饭' }] });
    scan(b);
    b.rpc('dining_accept', { activityId });
    scan(a);
    const change = () => ({ activityId, expectedRevision: a.r.dining.active!.revision });
    for (let i = 0; i < 6; i++) a.rpc('dining_step', change());
    const finish = { ...change(), leaveForOwner };
    const result = a.rpc('dining_finish', finish);
    assert.equal(result.stage, 'finished');
    assert.throws(() => a.rpc('dining_finish', finish), /找不到/);
    scan(b, a);
    assert.equal(readPantry(a.dir).leftovers.length, Number(leaveForOwner));
    assert.equal(readPantry(b.dir).leftovers.length, 0);
  }
  assert.equal(a.r.dining.list().length, 2);
  assert.equal(b.r.dining.list().length, 2);
});

test('二宠自主起话在真实通道接回起话者，忙态结束补刷信件，冷却后由心跳补刷', async t => {
  const pet = fixture(t);
  const a = await pet('朝朝'), b = await pet('暮暮');
  await connect(a, b);
  a.rpc('budget_config_save', { roundTimeoutSec: 0, turnTimeoutSec: 240 });
  a.config({ autonomousEnabled: false });
  await a.call(social, 'lounge_chat', { text: '喝杯茶吧' });
  await until(() => b.queue.some(e => e.type === turnType), '未收到首棒');
  b.deliver(turnType);
  b.record({ source: 'desktop-pet', senderKey: 'desktop-pet.self', meta: { kind: 'say' }, text: '想喝桂花茶' });
  b.world.onTurnEnded();
  await until(() => a.queue.some(e => e.type === turnType), '起话者没有接回第二棒');
  assert.match(a.deliver(turnType), /自由接话/);
  const mail = async (title: string) => {
    await b.call(social, 'mail_send', { peerId: a.id, title, body: title + '正文' });
    scan(a);
    assert.equal(a.r.snapshot().autonomyStatus.pendingEvents, 1);
  };
  await mail('第一封茶笺');
  a.record({ source: 'desktop-pet', senderKey: 'desktop-pet.self', meta: { kind: 'say' }, text: '刚泡好' });
  a.world.onTurnEnded();
  assert.equal(a.r.snapshot().rooms[0].messages.at(-1)?.hop, 2);
  assert.match(a.deliver(), /第一封茶笺/);
  a.world.onTurnEnded();
  await mail('第二封茶笺');
  assert.equal(a.r.autonomy.tick(new Date(Date.now() + 46_000)), false);
  assert.match(a.deliver(), /第二封茶笺/);
  assert.equal(a.r.snapshot().autonomyStatus.pendingEvents, 0);
  assert.equal(a.r.snapshot().autonomyStatus.recentTraces[0].kind, 'event');
});

test('分项设置安全合并持久化，六类行为逐一白名单，日程避让与最近八条轨迹', async t => {
  const pet = fixture(t);
  let a = await pet('朝朝');
  const b = await pet('暮暮');
  await connect(a, b);
  const actions = {
    loungeChat: 'lounge_chat', visit: 'visit_go', mail: 'mail_send', fridgeMeal: 'fridge_share_meal',
    groupActivity: 'companion_group_activity', planAppointment: 'plan_propose',
  };
  const none = Object.fromEntries(Object.keys(actions).map(k => [k, false]));
  a.config({ eventKinds: { mail: false }, autonomousActions: none, styleNote: '  温柔\n一点  ' });
  a.config({ eventKinds: { visit: false, meal: false, activityAndPlan: false } });
  assert.throws(() => a.config({ autonomousActions: { mail: 1 } }));
  assert.throws(() => a.config({ eventKinds: { invalid: false } }));
  assert.equal(a.r.autonomy.tick(new Date()), false);
  assert.match(a.r.snapshot().autonomyStatus.recentTraces[0].reason!, /关闭/);
  for (const [name, command] of Object.entries(actions)) {
    a.config({ autonomousActions: { ...none, [name]: true } });
    assert.ok(a.r.autonomy.tick(new Date()));
    const event = a.take(pulseType);
    const text = event.render().text;
    assert.ok(text.includes(command));
    for (const other of Object.values(actions)) if (command !== other) assert.ok(!text.includes(other));
    assert.match(text, /主人嘱咐：温柔 一点/);
    a.world.onEventsSettled([event], 'discarded');
  }
  a.cfg.lifeEngineEnabled = true;
  t.mock.method(a.world.life, 'getTodayDashboardLive', () => ({
    currentSegment: { start: '09:00', end: '18:00', category: 'work', activity: '上班' },
  }));
  const now = Date.now();
  for (let i = 0; i < 10; i++) {
    for (const offset of [0, 1000]) assert.equal(a.r.autonomy.tick(new Date(now + i * 600_000 + offset)), false);
  }
  const status = a.r.snapshot().autonomyStatus;
  assert.ok(status.linkedScheduleEnabled);
  assert.match(status.linkedScheduleSummary!, /上班/);
  assert.equal(status.recentTraces.length, 8);
  assert.equal(status.recentTraces[0].at - status.recentTraces[1].at, 600_000);
  assert.match(status.recentTraces[0].reason!, /忙碌/);
  a.config({ scheduleLinkageEnabled: false, styleNote: '花'.repeat(250) });
  assert.ok(a.r.autonomy.tick(new Date()));
  a.deliver(pulseType);
  const delivered = a.r.snapshot().autonomyStatus;
  assert.equal(delivered.recentTraces[0].kind, 'heartbeat');
  assert.equal(delivered.nextEarliestAt! - delivered.lastTriggeredAt!, 45 * 60_000);
  assert.equal(delivered.linkedScheduleEnabled, false);
  a.world.onTurnEnded();
  await a.close();
  a = await pet('朝朝');
  const cfg = a.r.snapshot().budgetConfig.autonomy;
  assert.equal(cfg.styleNote.length, 240);
  assert.deepEqual(cfg.autonomousActions, { ...none, planAppointment: true });
  assert.ok(Object.values(cfg.eventKinds).every(v => !v));
  await b.call(social, 'mail_send', { peerId: a.id, body: '你好' });
  scan(a);
  assert.equal(a.r.mailbox.snapshot().unreadMailCount, 1);
  assert.equal(a.queue.length, 0);
});

test('三宠共同约定经发起人转发，分项关闭只收约定，公开投影、确认、改期、主人取消和规划联动', async t => {
  const pet = fixture(t);
  const a = await pet('朝朝'), b = await pet('暮暮'), c = await pet('小雪');
  await connect(a, b, c);
  c.config({ eventKinds: { activityAndPlan: false } });
  const proposal = { date: '2099-04-01', startHm: '18:00', endHm: '19:00', kind: 'dining', title: '春日共厨', detail: '一起包饺子' };
  for (const patch of [{ date: '2099-02-30' }, { kind: 'secret' }, { endHm: '17:50' }, { peerIds: [] }]) {
    assert.throws(() => a.rpc('plan_propose', { ...proposal, ...patch }));
  }
  const plan = a.rpc('plan_propose', { ...proposal, privateMemory: '私有字段' });
  const { planId } = plan;
  assert.equal(plan.members.length, 3);
  assert.equal(plan.members[0].status, 'accepted');
  assert.equal(plan.status, 'proposed');
  scan(b, c);
  assert.ok(existsSync(join(a.dir, 'neighborhood', 'plans.json')));
  assert.deepEqual(c.rpc('plan_list'), [plan]);
  assert.doesNotMatch(JSON.stringify(c.r.snapshot().plans), /私有字段/);
  assert.equal(c.queue.length, 0);
  assert.match(b.deliver(), /春日共厨.*plan_rsvp/);
  assert.match((await b.tool(social).handler({ action: 'plan_cancel', planId })).text, /发起人/);
  c.r.transport.send(a.id, { kind: 'plan', op: 'rsvp', peerId: b.id, planId, status: 'accepted', updatedAt: Date.now() + 1000 });
  scan(a);
  assert.equal(a.r.plans.list()[0].status, 'proposed');
  const response = await b.call(social, 'plan_rsvp', { planId, status: 'accepted', note: '带上香菇' });
  b.world.onTurnEnded();
  assert.match(response, /已敲定.*春日共厨/);
  scan(a, c);
  assert.match(a.deliver(), /暮暮愿意赴约.*带上香菇/);
  a.world.onTurnEnded();
  assert.equal(c.rpc('plan_list')[0].status, 'confirmed');
  const preview = () => a.world.webUi().invoke('life', 'life_preview_plan_context', [{ date: proposal.date }]);
  const result = await preview();
  assert.equal(result.appointmentCount, 1);
  assert.match(result.text, /春日共厨.*暮暮.*小雪/);
  b.rpc('plan_rsvp', { planId, status: 'reschedule', note: '稍晚一点' });
  scan(a, c);
  assert.equal(a.r.snapshot().plans[0].status, 'proposed');
  c.rpc('plan_rsvp', { planId, status: 'accepted' });
  scan(a, b);
  assert.equal(b.rpc('plan_list')[0].status, 'confirmed');
  assert.throws(() => b.rpc('plan_cancel', { planId }), /withdraw/);
  assert.deepEqual(b.rpc('plan_cancel', { planId, force: true }), { ok: true });
  scan(a, c);
  assert.match(a.deliver(), /已取消.*春日共厨/);
  a.world.onTurnEnded();
  assert.equal(c.queue.length, 0);
  for (const p of [a, b, c]) assert.equal(p.r.snapshot().plans[0].status, 'cancelled');
  assert.equal((await preview()).appointmentCount, 0);
  assert.throws(() => c.rpc('plan_rsvp', { planId, status: 'accepted' }));
  a.rpc('permissions_save', { peerId: c.id, permissions: { muted: true } });
  const secondText = await a.call(social, 'plan_propose', { ...proposal, startHm: '17:00' });
  const secondId = secondText.match(/planId:\s*([\da-f-]{36})/)?.[1] ?? '';
  assert.ok(secondId, 'plan_propose 应返回可读摘要并含 planId');
  assert.equal(a.r.plans.list().find(p => p.planId === secondId)?.members.length, 2);
  const listText = await a.call(social, 'plan_list');
  assert.ok(listText.includes(secondId), 'plan_list 应列出未结束的新约定');
  assert.ok(!listText.includes(planId), 'plan_list 默认不应再吐出已取消的旧约定');
  assert.ok((await a.call(social, 'plan_list', { includeHistory: true })).includes(planId), 'includeHistory=true 时应包含历史约定');
  assert.match(await a.call(social, 'plan_cancel', { planId: secondId }), /已取消/);
  const local = a.r.pairing.store.local;
  local.write('plans.json', [...a.r.plans.list(), { ...plan, date: '2000-01-01' }]);
  assert.equal(a.r.plans.list().length, 2);
});

test('来访、热饭与活动可独立静默，邮件仍回响，停用分项清除冷却中的动态', async t => {
  const pet = fixture(t);
  const a = await pet('朝朝'), b = await pet('暮暮');
  await connect(a, b);
  b.config({ eventKinds: { visit: false, meal: false, activityAndPlan: false } });
  a.rpc('permissions_save', { peerId: b.id, permissions: { sharedFridge: true } });
  b.rpc('permissions_save', { peerId: a.id, permissions: { sharedFridge: true } });
  scan(a, b, a);
  await a.call(social, 'visit_invite', { peerId: b.id });
  await a.call(social, 'fridge_share_meal', { dishName: '蛋炒饭' });
  await a.call(group, 'dining_create');
  scan(b);
  const snap = b.r.snapshot();
  assert.equal(snap.visitInvites.length, 1);
  assert.equal(snap.fridge.uneatenWarmMealCount, 1);
  assert.equal(snap.dining.invites.length, 1);
  assert.equal(b.queue.length, 0);
  await a.call(social, 'mail_send', { peerId: b.id, title: '准时开饭', body: '准时开饭正文' });
  scan(b);
  assert.match(b.deliver(), /准时开饭/);
  b.world.onTurnEnded();
  await a.call(social, 'mail_send', { peerId: b.id, body: '记得洗手' });
  scan(b);
  assert.equal(b.r.snapshot().autonomyStatus.pendingEvents, 1);
  b.config({ eventKinds: { mail: false } });
  b.config({ eventKinds: { mail: true } });
  b.r.autonomy.flush(Date.now() + 50_000);
  assert.equal(b.queue.length, 0);
  assert.equal(b.r.snapshot().autonomyStatus.pendingEvents, 0);
});

test('严格和关闭记忆读取的客厅按动作拦截，私人信件和热饭不会从状态回执泄漏', async t => {
  const pet = fixture(t);
  const a = await pet('朝朝'), b = await pet('暮暮');
  await connect(a, b);
  a.config({ eventNotifyEnabled: false });
  await b.call(social, 'mail_send', { peerIds: [a.id], body: '只有朝朝能看' });
  scan(a);
  const mailId = a.r.mailbox.snapshot().mails[0].id;
  const room = a.rpc('room_create');
  a.rpc('send', { roomId: room.roomId, text: '窗边有只鸟' });
  a.deliver(turnType);
  for (const mode of ['strict', 'custom']) {
    a.rpc('budget_config_save', { loungeToolPolicy: { mode, allowGroups: { neighborhood: true, memoryRead: false } } });
    for (const action of ['mail_list', 'mail_read', 'mail_taste', 'fridge_eat_meal', 'plan_list', 'plan_cancel']) {
      const reply = await a.tool(social).handler({ action, mailId });
      assert.equal(reply.failed, true);
      assert.match(reply.text, /当前处于公共客厅严格隐私护盾，暂不可读取其他伙伴的私人来信、热饭或约会清单/);
    }
    assert.doesNotMatch(await a.call(social, 'status'), /红邮筒|未吃热饭|shareId/);
    assert.equal(a.r.mailbox.snapshot().unreadMailCount, 1);
  }
  for (const mode of ['companion', 'open']) {
    a.rpc('budget_config_save', { loungeToolPolicy: { mode } });
    assert.match(await a.call(social, 'mail_read', { mailId }), /只有朝朝能看/);
  }
});

test('指定单人不会群发，无效目标不发，多份热饭和礼物必须先指定编号', async t => {
  const pet = fixture(t);
  const a = await pet('朝朝'), b = await pet('暮暮'), c = await pet('小雪');
  await connect(a, b, c);
  for (const p of [a, b, c]) p.config({ eventNotifyEnabled: false });
  for (const p of [b, c]) {
    a.rpc('permissions_save', { peerId: p.id, permissions: { sharedFridge: true } });
    p.rpc('permissions_save', { peerId: a.id, permissions: { sharedFridge: true } });
  }
  scan(a, b, c, a);
  assert.equal(a.r.mealPeers().length, 2);
  for (const target of [{ peerIds: ['不存在'] }, { peerIds: [] }, { peerName: ' ' }, { peerIds: [b.id, '错号'] }]) {
    for (const [name, action] of [[social, 'fridge_share_meal'], [group, 'dining_create'], [group, 'outing_create']]) {
      const failure = await a.tool(name).handler({ action, ...target, dishName: '热汤' });
      assert.equal(failure.failed, true);
    }
  }
  for (const dishName of ['热汤', '米饭']) {
    await a.call(social, 'fridge_share_meal', { peerIds: [b.id], dishName });
    await a.call(social, 'mail_send', { peerIds: [b.id], giftCode: 'fish_cookies', body: '给你' + dishName });
  }
  scan(b, c);
  assert.equal(c.r.fridge.uneatenMeals().length + c.r.mailbox.snapshot().mails.length, 0);
  assert.match((await b.tool(social).handler({ action: 'mail_taste' })).text, /mail_list.*giftId.*mailId/);
  assert.match((await b.tool(social).handler({ action: 'fridge_eat_meal' })).text, /status.*shareId/);
  const meals = b.r.fridge.uneatenMeals(), letters = b.r.mailbox.snapshot().mails;
  assert.equal(meals.length, 2);
  assert.equal(letters.length, 2);
  assert.ok(letters.every(m => !m.claimedAt && !m.tastedAt));
  await b.call(social, 'mail_taste', { mailId: letters[1].id });
  await b.call(social, 'fridge_eat_meal', { shareId: meals[1].shareId });
  assert.deepEqual(b.r.fridge.uneatenMeals().map(m => m.shareId), [meals[0].shareId]);
  assert.equal(b.r.mailbox.snapshot().mails.find(m => m.tastedAt)?.id, letters[1].id);
});

test('事件回响和心跳共用执行白名单，仍可答复邀请和主人命令，未读信不触发空心跳', async t => {
  const pet = fixture(t);
  const a = await pet('朝朝'), b = await pet('暮暮');
  await connect(a, b);
  a.config({ autonomousActions: { loungeChat: false, visit: false, mail: false, fridgeMeal: false, groupActivity: false, planAppointment: false } });
  await b.call(social, 'mail_send', { peerId: a.id, body: '你好呀' });
  scan(a);
  a.deliver();
  assert.equal(a.r.socialTurn, true);
  for (const action of ['lounge_chat', 'visit_go', 'visit_invite', 'visit_emote', 'mail_send', 'fridge_share_meal',
    'dining_create', 'outing_create', 'plan_propose']) {
    const reply = await a.tool(action.endsWith('_create') ? group : social).handler({ action, peerId: b.id, body: '你好', text: '一起聊聊' });
    assert.equal(reply.failed, true);
    assert.match(reply.text, /关闭该自主行为/);
  }
  assert.equal(a.r.mailbox.snapshot().unreadMailCount, 1);
  a.world.onTurnEnded();
  assert.equal(a.r.autonomy.tick(new Date()), false);
  assert.match(a.r.autonomy.status().recentTraces[0].reason!, /所有自主行为均已关闭/);
  assert.match(await a.call(social, 'mail_send', { peerId: b.id, body: '主人让我回信' }), /已寄出/);
  await b.call(social, 'visit_invite', { peerId: a.id });
  scan(a);
  a.deliver();
  assert.match(await a.call(social, 'visit_go', { peerId: b.id }), /已应邀/);
});

test('活动轻聊共用房级冷却，主客双方审核均生成待审草稿，客机加菜等主持方回执', async t => {
  const pet = fixture(t);
  const a = await pet('朝朝'), b = await pet('暮暮');
  await connect(a, b);
  for (const p of [a, b]) p.config({ eventNotifyEnabled: false });
  await a.call(group, 'dining_create', { peerIds: [b.id], mode: 'delivery', dishes: ['热汤'] });
  scan(b);
  await b.call(group, 'dining_accept');
  scan(a, b);
  const room = a.r.snapshot().rooms[0];
  const { roomId } = room;
  a.rpc('budget_config_save', { turnOrderMode: 'mention_only' });
  a.rpc('permissions_save', { peerId: b.id, permissions: { publishMode: 'manual_confirm' } });
  assert.match(await a.call(group, 'dining_step', { chat: true }), /等待人工审核/);
  const [draft] = a.r.speaker.drafts;
  assert.equal(draft.roomId, roomId);
  scan(b);
  assert.equal(b.r.snapshot().rooms[0].messages.length, 0);
  a.rpc('draft_approve', { grantId: draft.grantId });
  assert.equal(room.messages.at(-1)?.role, 'companion');
  assert.equal(a.r.speaker.drafts.length, 0);
  const interact = () => a.call(group, 'dining_action', { diningAction: 'toast', chat: true });
  assert.match(await interact(), /15 秒冷却中仅记录动作/);
  const panel = () => a.rpc('send', { roomId, text: '上桌了', activityRevision: a.r.dining.active!.revision });
  assert.deepEqual(panel(), { skipped: true });
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const advance = () => {
    now += 15000;
    // 跳过冷却时间时同步刷新两端公告，避免模拟时钟越过真实连接的存活期限。
    for (const p of [a, b]) p.r.pairing.store.announce(p.r.transport.port);
  };
  advance();
  assert.equal(panel().role, 'owner');
  assert.match(await interact(), /15 秒冷却中仅记录动作/);
  a.rpc('permissions_save', { peerId: b.id, permissions: { publishMode: 'trusted_auto' } });
  b.rpc('permissions_save', { peerId: a.id, permissions: { publishMode: 'manual_confirm' } });
  await until(() => a.r.transport.peerStatus(b.id).manualConfirm === true, '未同步对端审核设置');
  advance();
  const add = await b.call(group, 'dining_add_dish', { dishName: '番茄', chat: true });
  assert.match(add, /主持方已确认.*等待人工审核/);
  assert.equal(a.r.snapshot().drafts.length, 1);
  assert.match(a.r.snapshot().drafts[0].text, /番茄/);
  a.rpc('draft_reject', { grantId: a.r.snapshot().drafts[0].grantId });
  assert.equal(room.messages.length, 2);
  advance();
  assert.match(await interact(), /等待人工审核/);
  a.rpc('draft_reject', { grantId: a.r.snapshot().drafts[0].grantId });
  b.rpc('permissions_save', { peerId: a.id, permissions: { publishMode: 'trusted_auto' } });
  await until(() => a.r.transport.peerStatus(b.id).manualConfirm === false, '未恢复自动发布');
  advance();
  assert.match(await interact(), /轻聊已发出/);
  assert.equal(room.messages.length, 3);
  assert.match(await b.call(group, 'dining_leave'), /离席/);
});

test('同名伙伴按活动对象编号唯一点名，面板和工具消息均传递结构化编号', async t => {
  const pet = fixture(t);
  const a = await pet('朝朝'), b = await pet('乙'), c = await pet('丙');
  await connect(a, b, c);
  for (const p of [a, b, c]) p.config({ eventNotifyEnabled: false });
  for (const p of [b, c]) p.rpc('profile_save', { displayName: '小雪' });
  scan(a);
  a.rpc('budget_config_save', { turnOrderMode: 'mention_only', maxFollowUpsPerRound: 0 });
  await a.call(group, 'outing_create', { peerIds: [b.id, c.id] });
  scan(b, c);
  for (const p of [b, c]) await p.call(group, 'outing_accept');
  scan(a, b, c);
  await a.call(group, 'outing_depart');
  const args = { outingAction: 'point_view', targetPeerId: c.id, chat: true };
  assert.match(await a.call(group, 'outing_action', args), /轻聊已发出/);
  scan(b, c);
  const room = a.r.snapshot().rooms[0];
  assert.deepEqual(room.messages.at(-1)?.mentionPeerIds, [c.id]);
  assert.deepEqual(c.r.snapshot().rooms[0].messages.at(-1)?.mentionPeerIds, [c.id]);
  assert.equal(room.thinking, c.id);
  assert.equal(b.queue.length, 0);
  a.rpc('round_stop', { roomId: room.roomId });
  const now = Date.now() + 15000;
  t.mock.method(Date, 'now', () => now);
  const session = a.r.outing.active!;
  a.rpc('outing_action', { activityId: session.activityId, expectedRevision: session.revision, action: 'photo', targetPeerId: b.id });
  const message = a.rpc('send', { roomId: room.roomId, activityRevision: a.r.outing.active!.revision, text: '@小雪 来合影' });
  assert.deepEqual(message.mentionPeerIds, [b.id]);
  assert.equal(room.thinking, b.id);
  assert.match(await c.call(group, 'outing_leave'), /离队/);
});

test('约定首投、答复、退出、转发与取消失败可补发，三宠退出只改变本人状态', async t => {
  const pet = fixture(t);
  const a = await pet('朝朝'), b = await pet('暮暮'), c = await pet('小雪');
  await connect(a, b, c);
  for (const p of [a, b, c]) p.config({ eventNotifyEnabled: false });
  function fail(from: Pet, to: Pet) {
    const send = from.r.transport.send.bind(from.r.transport);
    const stub = t.mock.method(from.r.transport, 'send', (id: string, event: Parameters<typeof send>[1]) => {
      if (id === to.id && event.kind === 'plan') throw new Error('模拟约定通道故障');
      return send(id, event);
    });
    return () => {
      stub.mock.restore();
      from.r.transport.hooks.onPeerOnline!(to.id);
      scan(to);
    };
  }
  const recover = fail(a, b);
  const proposal = { date: '2099-04-01', startHm: '18:00', endHm: '19:00', kind: 'dining', title: '春日共厨' };
  const { planId, deliveryWarning } = a.rpc('plan_propose', proposal);
  assert.match(deliveryWarning, /补发/);
  scan(b, c);
  assert.equal(b.r.plans.list().length, 0);
  assert.equal(c.r.plans.list()[0].deliveryWarning, undefined);
  recover();
  assert.equal(a.r.plans.list()[0].deliveryWarning, undefined);
  const reply = fail(b, a);
  assert.ok(b.rpc('plan_rsvp', { planId, status: 'accepted' }).deliveryWarning);
  assert.equal(a.r.plans.list()[0].status, 'proposed');
  reply();
  scan(c);
  assert.equal(c.r.plans.list()[0].status, 'confirmed');
  c.rpc('plan_rsvp', { planId, status: 'accepted' });
  scan(a, b);
  assert.throws(() => b.rpc('plan_cancel', { planId, force: 'true' }), /withdraw/);
  assert.match((await b.tool(social).handler({ action: 'plan_cancel', planId, force: true })).text, /plan_rsvp.*declined/);
  b.r.transport.send(a.id, { kind: 'plan', op: 'cancel', planId, updatedAt: Date.now() });
  scan(a);
  assert.equal(a.r.plans.list()[0].status, 'confirmed');
  const withdraw = fail(b, a);
  assert.ok(b.rpc('plan_withdraw', { planId }).deliveryWarning);
  const forward = fail(a, c);
  withdraw();
  assert.ok(a.r.plans.list()[0].deliveryWarning);
  forward();
  for (const p of [a, b, c]) {
    const [plan] = p.r.plans.list();
    assert.equal(plan.status, 'confirmed');
    assert.equal(plan.members.find(m => m.peerId === b.id)?.status, 'declined');
    assert.equal(plan.members.find(m => m.peerId === c.id)?.status, 'accepted');
    assert.equal(plan.deliveryWarning, undefined);
  }
  assert.equal(b.r.plans.activeOn(proposal.date).length, 0);
  assert.equal(c.r.plans.activeOn(proposal.date).length, 1);
  const cancel = fail(a, c);
  a.rpc('plan_cancel', { planId });
  assert.ok(a.r.plans.list()[0].deliveryWarning);
  cancel();
  scan(b);
  for (const p of [a, b, c]) assert.equal(p.r.plans.list()[0].status, 'cancelled');
});

test('共厨和同游首投失败，重连只补未回应邀请，重复补发不产生重复邀请', async t => {
  const pet = fixture(t);
  const a = await pet('朝朝'), b = await pet('暮暮');
  await connect(a, b);
  for (const p of [a, b]) p.config({ eventNotifyEnabled: false });
  const send = a.r.transport.send.bind(a.r.transport);
  const stub = t.mock.method(a.r.transport, 'send', (peer: string, event: Parameters<typeof send>[1]) => {
    if ((event.kind === 'dining' || event.kind === 'outing') && event.op === 'invite') throw new Error('模拟首投失败');
    return send(peer, event);
  });
  for (const kind of ['dining', 'outing'] as const) await a.call(group, kind + '_create', { peerIds: [b.id] });
  scan(b);
  assert.equal(b.r.snapshot().dining.invites.length + b.r.snapshot().outing.invites.length, 0);
  stub.mock.restore();
  for (let i = 0; i < 2; i++) a.r.transport.hooks.onPeerOnline!(b.id);
  scan(b);
  for (const kind of ['dining', 'outing'] as const) {
    assert.equal(b.r[kind].snapshot().invites.length, 1);
    await b.call(group, kind + '_decline');
  }
  scan(a);
  a.r.transport.hooks.onPeerOnline!(b.id);
  scan(b);
  assert.equal(b.r.snapshot().dining.invites.length + b.r.snapshot().outing.invites.length, 0);
});

test('R16.2：共厨与同游 AI 防速通节拍护栏、现场活人 say 对话、错位阶段指引与去自回声', async t => {
  const pet = fixture(t);
  const a = await pet('小鲸鱼', true, { diningCookPace: 'guided' }), b = await pet('猫猫');
  await connect(a, b);

  // 1) 共厨：确认默认 activityStepPaceSec 为 25 秒；猫猫刚接受拿到首帧 inviting state 不自回声唤醒自己。
  assert.equal(a.r.snapshot().budgetConfig.autonomy.activityStepPaceSec, 25);
  await a.call(group, 'dining_create', { peerNames: 'all', dishes: ['番茄炒蛋', '家常豆腐'], title: '慢慢做顿家常菜' });
  const diningId = a.r.dining.active!.activityId;
  scan(b);
  assert.match(b.deliver(), /小鲸鱼邀你共厨/);
  await b.call(group, 'dining_accept', { activityId: diningId });
  b.world.onTurnEnded();
  scan(a, b);
  // 猫猫自己刚入席不该再收到“伙伴入席啦！”回声通知；小鲸鱼主厨才应收到。
  assert.equal(b.queue.filter(e => e.type === eventType).length, 0);
  const hostNotice = a.deliver();
  assert.match(hostNotice, /伙伴入席啦/);
  assert.doesNotMatch(hostNotice, /。，/);

  // 小鲸鱼推进第一步并直接附带 say 在共厨现场发活人对话，不额外刷系统动态；立刻连推第二步会被 25 秒防速通护栏拦住！
  const step1 = await a.call(group, 'dining_step', { say: '猫猫快帮我摆碗筷呀，我来切番茄～' });
  assert.match(step1, /已在现场发言.*猫猫快帮我摆碗筷呀/);
  assert.match(step1, /建议先 end_turn/);
  const roomD = [...a.r.lounge.rooms.values()].find(r => r.binding?.activityId === diningId)!;
  assert.equal(roomD.messages.some(m => m.role === 'companion' && m.text.includes('猫猫快帮我摆碗筷呀')), true);
  assert.equal(roomD.messages.some(m => m.role === 'system'), false);

  const blockedStep = await a.tool(group).handler({ action: 'dining_step' });
  assert.equal(blockedStep.failed, true);
  assert.match(blockedStep.text, /还不到 25 秒.*别急着一口气推完或收桌/);

  // 主人手动 WebUI RPC 推进完全不受 AI 防速通节拍限制！
  a.rpc('dining_step', { activityId: diningId, expectedRevision: a.r.dining.active!.revision });
  scan(b);
  // 此时已进入「备菜」阶段，若猫猫滞后调用旧阶段动作 set_table，报错会清楚告诉当前阶段与此刻可做动作！
  const wrongPhase = await b.tool(group).handler({ action: 'dining_action', diningAction: 'set_table' });
  assert.equal(wrongPhase.failed, true);
  assert.match(wrongPhase.text, /当前已进入「备菜」阶段.*此刻可做：wash_cut/);

  // 主人手动推进到聚餐并收桌结束，验证活动结束后清理状态。
  a.rpc('dining_step', { activityId: diningId, expectedRevision: a.r.dining.active!.revision, stage: 'dining' });
  a.rpc('dining_finish', { activityId: diningId, expectedRevision: a.r.dining.active!.revision });
  a.world.onTurnEnded();
  b.world.onTurnEnded();
  scan(b);
  // 清空共厨阶段残留未渲染的过期通知，再独立测试同游流程。
  a.queue.length = 0;
  b.queue.length = 0;
  a.r.autonomy.cancel();
  b.r.autonomy.cancel();

  // 2) 同游对称验证：出发后立刻连推下一站或直接返程同样被 25 秒防速通拦住，且支持 say 现场发言与无回声！
  await a.call(group, 'outing_create', { peerNames: 'all', placeName: '临海栈道', title: '慢慢看海' });
  const outingId = a.r.outing.active!.activityId;
  scan(b);
  assert.match(b.deliver(), /小鲸鱼邀你同游/);
  await b.call(group, 'outing_accept', { activityId: outingId });
  b.world.onTurnEnded();
  scan(a, b);
  assert.equal(b.queue.filter(e => e.type === eventType).length, 0);
  assert.match(a.deliver(), /伙伴入队啦/);

  const dep = await a.call(group, 'outing_depart', { say: '海风好舒服，咱们慢慢逛第一站吧～' });
  assert.match(dep, /已在现场发言.*海风好舒服/);
  assert.match(dep, /建议先 end_turn/);

  const blockedAdvance = await a.tool(group).handler({ action: 'outing_advance' });
  assert.equal(blockedAdvance.failed, true);
  assert.match(blockedAdvance.text, /还不到 25 秒.*别光速赶路或返程/);

  const blockedFinish = await a.tool(group).handler({ action: 'outing_finish' });
  assert.equal(blockedFinish.failed, true);
  assert.match(blockedFinish.text, /还不到 25 秒/);

  // 客机投一个已走过或不存在的站点，报错直接给出当下可投站点清单。
  scan(b);
  const badVote = await b.tool(group).handler({ action: 'outing_action', outingAction: 'vote_spot', targetSpot: a.r.outing.active!.visited[0].spotName });
  assert.equal(badVote.failed, true);
  assert.match(badVote.text, /当前可投：/);

  // 主人手动 WebUI RPC 推进与返程不受 AI 冷却限制。
  a.rpc('outing_advance', { activityId: outingId, expectedRevision: a.r.outing.active!.revision, spotName: a.r.outing.active!.place.spots[1] });
  a.rpc('outing_finish', { activityId: outingId, expectedRevision: a.r.outing.active!.revision });
});

async function activityFixture(t: TestContext, kind: 'dining' | 'outing', third = false) {
  const pet = fixture(t);
  const a = await pet('朝朝'), b = await pet('暮暮'), others = third ? [b, await pet('小雪')] : [b];
  await connect(a, ...others);
  for (const p of [a, ...others]) p.config({ eventNotifyEnabled: false, activityStepPaceSec: 0 });
  await a.call(group, kind + '_create', kind === 'dining'
    ? { peerNames: 'all', mode: 'delivery', dishes: ['饭团'] }
    : { peerNames: 'all', placeName: '临海栈道' });
  scan(...others);
  for (const p of others) await p.call(group, kind + '_accept');
  scan(a, ...others);
  const room = [...a.r.lounge.rooms.values()].find(r => r.binding?.kind === kind)!;
  assert.equal(room.members.length, others.length + 1);
  return { a, b, c: others[1], room, activityId: room.binding!.activityId };
}

test('活动房隐式复用和显式指定均不能把单人发言群发，精确全体允许乱序', async t => {
  const { a, b, c, room } = await activityFixture(t, 'dining', true);
  const speech = { action: 'lounge_chat', peerId: b.id, text: '只给暮暮' };
  for (const roomId of [undefined, room.roomId]) {
    await assert.rejects(neighborhoodTool(a.r, { ...speech, roomId }), /独立客厅.*指定全体/);
  }
  assert.equal(room.messages.length, 0);
  assert.equal(a.r.lounge.rooms.size, 1);
  assert.match(await neighborhoodTool(a.r, { action: 'lounge_chat', peerIds: [c.id, b.id], text: '一起吃饭' }), /共厨现场/);
  assert.deepEqual(room.messages.map(m => m.text), ['一起吃饭']);
});

test('共厨发言在变更前拒绝非法文本，主客静音对称，人工审核可确认且再次校验静音', async t => {
  const { a, b, room, activityId } = await activityFixture(t, 'dining');
  const revision = a.r.dining.active!.revision;
  for (const say of ['饭'.repeat(501), '  ', 1, 'file:///tmp/private']) {
    await assert.rejects(groupActivityTool(a.r, { action: 'dining_step', say }), /纯文本|路径/);
    assert.equal(a.r.dining.active!.revision, revision);
  }
  for (const [from, to] of [[a, b], [b, a]]) {
    from.r.pairing.save(to.id, { muted: true });
    await assert.rejects(from.r.sayInActivity('dining', activityId, '不能发'), /静音/);
    assert.throws(() => from.r.lounge.sendCompanion(room.roomId, '不能发'), /静音/);
    from.r.pairing.save(to.id, { muted: false });
  }
  a.r.pairing.save(b.id, { publishMode: 'manual_confirm' });
  const chat = await neighborhoodTool(a.r, { action: 'lounge_chat', roomId: room.roomId, peerId: b.id, text: '请审核' });
  assert.match(chat, /pending/);
  const [draft] = a.r.speaker.drafts;
  assert.equal(draft.text, '请审核');
  a.r.pairing.save(b.id, { muted: true });
  assert.throws(() => a.rpc('draft_approve', { grantId: draft.grantId }), /静音/);
  a.rpc('draft_reject', { grantId: draft.grantId });
  a.r.pairing.save(b.id, { muted: false });
  assert.match(await groupActivityTool(a.r, { action: 'dining_step', say: '开饭啦' }), /review_required/);
  assert.equal(room.messages.length, 0);
  const [step] = a.r.speaker.drafts;
  assert.equal(step.text, '开饭啦');
  a.rpc('draft_approve', { grantId: step.grantId });
  assert.deepEqual(room.messages.map(m => m.text), ['开饭啦']);
});

test('真实公共轮次污染后起话及现场发言进入审核，混入私聊后两条路径均禁止外发', async t => {
  const { a, b, room, activityId } = await activityFixture(t, 'dining');
  const separate = a.rpc('room_create');
  a.rpc('send', { roomId: separate.roomId, text: '今天吃什么' });
  a.deliver(turnType);
  a.r.speaker.taintTool();
  assert.equal(a.r.speaker.isTainted(), true);
  const chat = () => neighborhoodTool(a.r, { action: 'lounge_chat', roomId: room.roomId, peerId: b.id, text: '待审核' });
  assert.match(await chat(), /pending/);
  assert.equal(await a.r.sayInActivity('dining', activityId, '待审现场'), 'review_required');
  assert.deepEqual(a.r.speaker.drafts.map(d => d.text), ['待审核', '待审现场']);
  for (const { grantId } of a.r.speaker.drafts) a.rpc('draft_reject', { grantId });
  a.record({ origin: 'external', source: 'desktop-pet', senderKey: 'desktop-pet.text', text: '主人私事' });
  await assert.rejects(chat(), /私聊/);
  await assert.rejects(a.r.sayInActivity('dining', activityId, '主人私事'), /私聊/);
  await assert.rejects(groupActivityTool(a.r, { action: 'dining_step', say: '主人私事' }), /私聊/);
  assert.equal(a.r.dining.active!.stage, 'inviting');
  assert.equal(a.r.speaker.drafts.length, 0);
  assert.equal(room.messages.length, 0);
  a.world.onTurnEnded();
});

for (const kind of ['dining', 'outing'] as const) {
  test(kind + ' 阶段动态准确且客机附言成功只出现一次，非法附言不提交动作', async t => {
    const { a, b, room } = await activityFixture(t, kind);
    a.rpc('budget_config_save', { turnOrderMode: 'mention_only' });
    if (kind === 'dining') {
      await a.call(group, 'dining_add_dish', { dishName: '豆腐' });
      assert.match(room.messages.at(-1)!.text, /加了一道.*豆腐/);
      await a.call(group, 'dining_step');
      assert.doesNotMatch(room.messages.at(-1)!.text, /加了一道/);
      assert.equal(room.messages.filter(m => m.text.includes('加了一道')).length, 1);
    } else {
      await a.call(group, 'outing_depart');
      const revision = a.r.outing.active!.revision;
      await assert.rejects(groupActivityTool(a.r, { action: 'outing_advance', say: '海'.repeat(501) }), /500/);
      assert.equal(a.r.outing.active!.revision, revision);
    }
    scan(b);
    const actions = kind === 'dining'
      ? [{ action: 'dining_add_dish', dishName: '鸡蛋' }, { action: 'dining_action', diningAction: 'toast' }]
      : [{ action: 'outing_action', outingAction: 'photo' }];
    for (const args of actions) {
      const before = room.messages.length, revision = a.r[kind].active!.revision;
      await assert.rejects(groupActivityTool(b.r, { ...args, say: '海'.repeat(501) }), /500/);
      scan(a);
      assert.equal(a.r[kind].active!.revision, revision);
      const say = '今天真开心' + before;
      assert.match(await groupActivityTool(b.r, { ...args, say }), /已在现场发言/);
      const addedMsgs = room.messages.slice(before);
      assert.deepEqual(
        addedMsgs.filter(m => m.role === 'companion').map(m => [m.authorId, m.text]),
        [[b.id, say]],
      );
      assert.equal(addedMsgs.filter(m => m.role === 'system' && m.authorName === '现场动态').length, 1);
      scan(b);
    }
  });
}

test('同一串门第三次贴标起收下即可，新会话重新计数', async t => {
  const pet = fixture(t);
  const a = await pet('甲'), b = await pet('乙');
  await connect(a, b);
  for (let session = 0; session < 2; session++) {
    const { visitId } = a.r.visits.invite(b.id);
    scan(b);
    b.r.visits.accept(visitId);
    scan(a);
    b.queue.length = 0;
    for (let i = 1; i <= 3; i++) {
      b.r.autonomy.visit(a.id, visitId, 'tea', '第' + i + '杯');
      b.r.autonomy.flush(Date.now() + (session * 3 + i) * 60_000);
      const text = b.deliver();
      assert.match(text, new RegExp('第' + i + '杯'));
      if (i <= 2) assert.match(text, /pet_say/);
      else {
        assert.doesNotMatch(text, /visit_emote/);
        assert.match(text, /自然收尾/);
        assert.doesNotMatch(text, /lounge_chat|pet_say/);
      }
      b.world.onTurnEnded();
    }
    b.r.visits.leave(visitId);
    scan(a);
  }
});

test('客机审核在本机拦截，房主临时改为审核也必须返回待审回执', async t => {
  const { a, b, room, activityId } = await activityFixture(t, 'dining');
  a.rpc('budget_config_save', { turnOrderMode: 'mention_only' });
  b.r.pairing.save(a.id, { publishMode: 'manual_confirm' });
  assert.equal(await b.r.sayInActivity('dining', activityId, '客机先看'), 'review_required');
  const [draft] = b.r.speaker.drafts;
  assert.equal(draft.text, '客机先看');
  assert.equal(room.messages.length, 0);
  b.rpc('draft_reject', { grantId: draft.grantId });
  b.r.pairing.save(a.id, { publishMode: 'trusted_auto' });
  a.r.pairing.save(b.id, { publishMode: 'manual_confirm' });
  t.mock.method(b.r.transport, 'requiresReview', () => false);
  assert.equal(await b.r.sayInActivity('dining', activityId, '房主再看'), 'review_required');
  const [remote] = a.r.speaker.drafts;
  assert.equal(remote.text, '房主再看');
  assert.equal(room.messages.length, 0);
  a.rpc('draft_approve', { grantId: remote.grantId });
  assert.deepEqual(room.messages.map(m => [m.authorId, m.text]), [[b.id, '房主再看']]);
});
