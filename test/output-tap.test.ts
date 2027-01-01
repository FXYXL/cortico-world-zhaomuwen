import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { create, defaults } from '../src/index.ts';
import { handleCompanionDiningTool } from '../src/dining/service.ts';
import { readDiningState } from '../src/dining/store.ts';
import { handleCompanionOutingTool } from '../src/outing/service.ts';
import { readOutingState } from '../src/outing/store.ts';

test('桌面插话立即同步小灶和漫游，补读漏掉的气泡且隔离邻里、中断重试和关机游标', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'companion-tap-activities-'));
  const dir = join(dataDir, 'private-companion');
  const cfg = { ...defaults(), proactiveEnabled: false, memoryCapture: false, builtinDiningEnabled: true,
    builtinOutingEnabled: true, builtinNeighborhoodEnabled: true, neighborhoodSharedDir: join(dataDir, 'shared') };
  const world = create({ dataDir, cfg, timezone: 'Asia/Shanghai', botName: '小满', secret: () => '' } as never) as any;
  const events: any[] = [], queue: any[] = [];
  const push = (event: object) => events.push({ cursor: events.length + 1, ts: new Date().toISOString(), ...event });
  const say = (text: string, extra = {}) => push({ source: 'desktop-pet', senderKey: 'desktop-pet.self',
    meta: { kind: 'say' }, text, ...extra });
  const chat = () => push({ type: 'desktop-pet.message', origin: 'external', source: 'desktop-pet',
    senderKey: 'desktop-pet.text', text: '再说说？' });
  say('启动前的旧消息');
  await world.start({
    pushDeferred: (event: unknown) => queue.push(event),
    pushEvent: () => ({ cursor: events.length }),
    store: { latestCursor: () => events.length, range: () => events },
    log: { info() {}, warn() {}, error() {} },
  });
  t.after(async () => {
    await world.stop();
    rmSync(dataDir, { recursive: true, force: true, maxRetries: 5 });
  });
  world.state.sleeping = false;
  const ctx = { dataDir: dir, now: new Date(Date.now() - 20 * 60_000), tz: 'Asia/Shanghai' };
  await handleCompanionDiningTool(ctx, { action: 'eat', mode: 'delivery', dish: '糖拌西红柿' });
  await handleCompanionOutingTool(ctx, { action: 'go', place: '猫咖', companion: '阿温' });
  const check = (...expected: string[]) => {
    const meals = readDiningState(dir).session!.interactions;
    const trips = readOutingState(dir).session!.interactions ?? [];
    for (const rows of [meals, trips]) {
      assert.deepEqual(rows.filter(i => i.kind === 'say' && i.by === 'companion').map(i => i.text), expected);
    }
  };
  const tap = world.outputTap();
  const interrupt = () => tap.onAbort('model round interrupted by a new event');
  const tool = (script: string) => tap.onEvent({ type: 'response.output_item.added',
    item: { type: 'function_call', name: 'pet_say', arguments: JSON.stringify({ script }) } });
  say('窗口外');
  world.onTurnEnded();
  chat();
  say('其他来源', { source: 'qq' });
  say('其他发件人', { senderKey: 'desktop-pet.chat' });
  say('其他动作', { meta: { kind: 'touch' } });
  say('已弹出');
  chat();
  interrupt();
  check('已弹出');
  tool('【微笑】已弹出');
  tool('流式气泡');
  tap.onEvent({ type: 'response.output_text.delta', delta: '已说的正文' });
  interrupt();
  check('已弹出', '流式气泡', '已说的正文');
  say('流式气泡');
  say('转写', { meta: { kind: 'say', beats: [{ mood: '笑' }, { text: '接着' }, { text: '说' }] } });
  world.onTurnEnded();
  world.onTurnEnded();
  const expected = ['已弹出', '流式气泡', '已说的正文', '接着 说'];
  check(...expected);
  const room = world.neighborhood.lounge.create();
  const begin = () => {
    world.neighborhood.lounge.owner(room.roomId, '向大家问好');
    const event = queue.shift();
    assert.ok(event.render());
    world.onEventsSettled([event], 'delivered');
  };
  begin();
  say('客厅正常回话');
  world.onTurnEnded();
  begin();
  say('客厅刚说完');
  chat();
  say('私聊内容');
  interrupt();
  say('邻里中止后的同批重试');
  world.onTurnEnded();
  assert.deepEqual(room.messages.filter((m: any) => m.role === 'companion').map((m: any) => m.text),
    ['客厅正常回话', '客厅刚说完']);
  say('关机前');
  tool('关机前');
  tap.onAbort('core is shutting down');
  world.onTurnEnded();
  say('回到单宠');
  world.onTurnEnded();
  check(...expected, '回到单宠');
});

test('proactive 回执：有可见正文才算 spoken', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'companion-tap-'));
  const w = create({
    id: 'chaomuwen-xishuwen',
    cfg: { ...defaults(), enabled: true, proactiveEnabled: false, memoryCapture: false, exposeMaintenanceTools: true },
    timezone: 'Asia/Shanghai',
    botName: 'coo',
    botDir: dataDir,
    packageDir: dataDir,
    dataDir,
    repoRoot: dataDir,
    secret: () => '',
    storeSecret: () => {},
    persist: () => {},
    restart: async () => {},
  } as never) as never as {
    start(host: unknown): Promise<void>;
    stop(): Promise<void>;
    tools(): Array<{ name: string; handler: (a: Record<string, unknown>, c: unknown) => Promise<unknown> }>;
    outputTap(): { onEvent(e: unknown): void };
    onTurnEnded(): void;
    onEventsSettled(e: Array<{type:string;source:string;meta?:Record<string,unknown>}>, o: 'delivered'|'discarded'): void;
    state: { sentTexts: Array<{ text: string }> };
  };
  const host = {
    pushEvent: async () => ({ cursor: 1, contextDelivery: 'deliver' }),
    pushDeferred: () => {},
    store: {
      range: () => [], latestCursor: () => 0, get: () => undefined,
      around: () => [], grep: () => [],
    },
    withdrawPending: async () => true,
    modelFacts: {},
    blob: () => null,
    reportUsage: () => {},
    log: { info: () => {}, warn: () => {}, error: () => {} },
  };
  await w.start(host);
  const tool = w.tools().find((item) => item.name === 'companion_proactive');
  assert.ok(tool);
  const out = await tool.handler({ action: 'trigger' }, {});
  assert.match(String(out), /唤醒/);
  w.onEventsSettled([{ type: 'companion.proactive', source: 'chaomuwen-xishuwen', meta: { companionWake: '测试' } }], 'delivered');
  w.outputTap().onEvent({ type: 'response.output_text.delta', delta: '我在。' });
  w.onTurnEnded();
  assert.equal(w.state.sentTexts.at(-1)?.text, '我在。');
  const mind = readFileSync(join(dataDir, 'private-companion', 'mind.jsonl'), 'utf8');
  assert.match(mind, /spoken/);
  await w.stop();
});


test('proactive 回执：没有可见正文只记 silent，不写 sentTexts', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'companion-tap-silent-'));
  const w = create({
    id: 'chaomuwen-xishuwen',
    cfg: { ...defaults(), enabled: true, proactiveEnabled: false, memoryCapture: false, exposeMaintenanceTools: true },
    timezone: 'Asia/Shanghai',
    botName: 'coo',
    botDir: dataDir,
    packageDir: dataDir,
    dataDir,
    repoRoot: dataDir,
    secret: () => '',
    storeSecret: () => {},
    persist: () => {},
    restart: async () => {},
  } as never) as never as {
    start(host: unknown): Promise<void>;
    stop(): Promise<void>;
    tools(): Array<{ name: string; handler: (a: Record<string, unknown>, c: unknown) => Promise<unknown> }>;
    outputTap(): { onEvent(e: unknown): void };
    onTurnEnded(): void;
    onEventsSettled(e: Array<{type:string;source:string;meta?:Record<string,unknown>}>, o: 'delivered'|'discarded'): void;
    state: { sentTexts: Array<{ text: string }> };
  };
  const host = {
    pushEvent: async () => ({ cursor: 1, contextDelivery: 'deliver' }),
    pushDeferred: () => {},
    store: {
      range: () => [], latestCursor: () => 0, get: () => undefined,
      around: () => [], grep: () => [],
    },
    withdrawPending: async () => true,
    modelFacts: {},
    blob: () => null,
    reportUsage: () => {},
    log: { info: () => {}, warn: () => {}, error: () => {} },
  };
  await w.start(host);
  const tool = w.tools().find((item) => item.name === 'companion_proactive');
  assert.ok(tool);
  await tool.handler({ action: 'trigger' }, {});
  w.onEventsSettled([{ type: 'companion.proactive', source: 'chaomuwen-xishuwen', meta: { companionWake: '测试' } }], 'delivered');
  w.outputTap().onEvent({ type: 'response.output_item.added', item: { type: 'function_call' } });
  w.onTurnEnded();
  assert.equal(w.state.sentTexts.length, 0);
  const mind = readFileSync(join(dataDir, 'private-companion', 'mind.jsonl'), 'utf8');
  assert.match(mind, /silent/);
  await w.stop();
});


test('pet_say 工具调用也算 spoken', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'companion-tap-say-'));
  const w = create({
    id: 'chaomuwen-xishuwen',
    cfg: { ...defaults(), enabled: true, proactiveEnabled: false, memoryCapture: false, exposeMaintenanceTools: true },
    timezone: 'Asia/Shanghai',
    botName: 'coo',
    botDir: dataDir,
    packageDir: dataDir,
    dataDir,
    repoRoot: dataDir,
    secret: () => '',
    storeSecret: () => {},
    persist: () => {},
    restart: async () => {},
  } as never) as never as {
    start(host: unknown): Promise<void>;
    stop(): Promise<void>;
    tools(): Array<{ name: string; handler: (a: Record<string, unknown>, c: unknown) => Promise<unknown> }>;
    outputTap(): { onEvent(e: unknown): void };
    onTurnEnded(): void;
    onEventsSettled(e: Array<{type:string;source:string;meta?:Record<string,unknown>}>, o: 'delivered'|'discarded'): void;
    state: { sentTexts: Array<{ text: string }> };
  };
  const host = {
    pushEvent: async () => ({ cursor: 1, contextDelivery: 'deliver' }),
    pushDeferred: () => {},
    store: {
      range: () => [], latestCursor: () => 0, get: () => undefined,
      around: () => [], grep: () => [],
    },
    withdrawPending: async () => true,
    modelFacts: {},
    blob: () => null,
    reportUsage: () => {},
    log: { info: () => {}, warn: () => {}, error: () => {} },
  };
  await w.start(host);
  const tool = w.tools().find((item) => item.name === 'companion_proactive');
  assert.ok(tool);
  await tool.handler({ action: 'trigger' }, {});
  w.onEventsSettled([{ type: 'companion.proactive', source: 'chaomuwen-xishuwen', meta: { companionWake: '测试' } }], 'delivered');
  w.outputTap().onEvent({ type: 'response.output_item.added', item: { id: 'c1', type: 'function_call', name: 'pet_say' } });
  w.outputTap().onEvent({ type: 'response.function_call_arguments.delta', item_id: 'c1', delta: '{"script":"我在。"}' });
  w.onTurnEnded();
  assert.equal(w.state.sentTexts.at(-1)?.text, '我在。');
  const mind = readFileSync(join(dataDir, 'private-companion', 'mind.jsonl'), 'utf8');
  assert.match(mind, /spoken/);
  await w.stop();
});
