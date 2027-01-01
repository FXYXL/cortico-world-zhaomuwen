import assert from 'node:assert/strict';
import { test } from 'node:test';
import { companionDefaults } from '../src/config.ts';
import { buildContextText, contextSignature, contextTransientKey, type ContextInput } from '../src/context.ts';
import { detectEmotion } from '../src/emotion.ts';
import type { MemoryRecord } from '../src/memory-store.ts';
import { SnapshotPusher } from '../src/snapshot.ts';
import { createInitialState } from '../src/state.ts';
import { deriveUserModel } from '../src/user-model.ts';
import { selectSelfBeliefs } from '../src/world.ts';

function sampleInput(): ContextInput {
  const now = new Date('2026-12-19T13:03:00+08:00');
  const tz = 'Asia/Shanghai';
  const cfg = { ...companionDefaults(), agendaEnabled: false };
  const state = createInitialState(now, tz, cfg);
  state.energy = 87;
  state.mood = 65;
  return {
    state,
    cfg,
    tz,
    now,
    profile: undefined,
    profileKey: 'main',
    journal: [],
    memory: { rules: [], recent: [] },
  };
}

function makeRec(patch: Partial<MemoryRecord> & { kind: MemoryRecord['kind']; text: string; ts: string }): MemoryRecord {
  return {
    id: patch.id ?? `${patch.kind}-${Math.random().toString(36).slice(2, 8)}`,
    scope: 'main',
    createdAt: patch.ts,
    confidence: 0.8,
    importance: 0.7,
    source: 'test',
    tags: [],
    trust: 'owner',
    reviewStatus: 'approved',
    useCount: 0,
    archived: false,
    ...patch,
  } as MemoryRecord;
}

test('上下文首行使用新标语【朝暮温 · 夕拾此刻】', () => {
  const text = buildContextText(sampleInput());
  assert.ok(text.startsWith('【朝暮温 · 夕拾此刻】\n'), `实际首行：${text.split('\n')[0]}`);
});

test('待复核话头常驻时，情绪回声自然退场变空绝不再触发白推', async () => {
  const input = sampleInput();
  input.memory!.followup = '他许我随意支配他一天';
  const messages: string[] = [];
  const pusher = new SnapshotPusher({
    push: async (text) => messages.push(text),
    withdraw: async () => false,
  });
  let lastSig = '';
  const push = async () => {
    const sig = contextSignature(input, lastSig);
    const pushed = await pusher.maybePush(sig, buildContextText(input), false, contextTransientKey(input));
    if (pushed) lastSig = sig;
    return pushed;
  };

  assert.equal(await push(), true);
  assert.equal(messages.length, 1);

  // 负向情绪回声出现，触发一次推送。
  input.memory!.echo = '他这次说「累」；上次是因为加班';
  input.memory!.echoUrgent = true;
  assert.equal(await push(), true);
  assert.equal(messages.length, 2);

  // 30 分钟后情绪回声退场变空，但待复核话头仍在：绝不应再次推送！
  input.memory!.echo = undefined;
  input.memory!.echoUrgent = undefined;
  assert.equal(await push(), false);
  assert.equal(messages.length, 2);

  // 后续若再出现新的有效负向情绪回声，仍可正常触发。
  input.memory!.echo = '他这次说「头大」；上次是因为报错';
  input.memory!.echoUrgent = true;
  assert.equal(await push(), true);
  assert.equal(messages.length, 3);

  // 正向轻情绪（echoUrgent=false）仅搭车，不单独触发重推。
  input.memory!.echo = '他这次说「好耶」；上次是因为成功';
  input.memory!.echoUrgent = false;
  assert.equal(await push(), false);
  assert.equal(messages.length, 3);
});

test('心情与精力分档套用 ±3 迟滞带，避免临界值上下横跳重推', () => {
  const input = sampleInput();
  input.state.mood = 62.2;
  input.state.energy = 80.1;
  const sig1 = contextSignature(input);
  assert.equal(JSON.parse(sig1)[1], 'high');
  assert.equal(JSON.parse(sig1)[2], '不错');

  // 小幅回落到 60.5 / 78，处于 ±3 缓冲带内，指纹应保持稳定。
  input.state.mood = 60.5;
  input.state.energy = 78;
  const sig2 = contextSignature(input, sig1);
  assert.equal(sig2, sig1);

  // 真正跌破 59 / 77 才切档触发新指纹。
  input.state.mood = 58.5;
  input.state.energy = 76;
  const sig3 = contextSignature(input, sig2);
  assert.notEqual(sig3, sig2);
  assert.equal(JSON.parse(sig3)[1], 'normal');
  assert.equal(JSON.parse(sig3)[2], '平静');
});

test('情绪识别过滤日常口癖，保留真实情绪表达', () => {
  assert.equal(detectEmotion('哈哈哈，也是啦，宝宝很会吃'), null);
  assert.equal(detectEmotion('今天躺着挺舒服的'), null);
  assert.equal(detectEmotion('好期待明天的更新'), null);
  assert.equal(detectEmotion('好耶！终于搞定了')?.label, '开心');
  assert.equal(detectEmotion('今天加班真的累死了')?.label, '疲惫');
});

test('用户模型不再把日期叙事截成「他是2026-12-08 晚」，且不被凌晨夜间整理污染作息', () => {
  const personRec = makeRec({
    kind: 'person',
    ts: '2026-12-08T14:00:00.000Z',
    importance: 0.8,
    text: '2026-12-08 晚他看完一起拍的雪景纪念照说：「下个冬天还要一起来看雪」。我点头答应了。',
  });
  // 模拟 15 条凌晨 03:30 夜间整理写入的 episode（source=consolidate）
  const nightConsolidate = Array.from({ length: 15 }, (_, i) => makeRec({
    kind: 'episode',
    source: 'consolidate',
    ts: new Date(Date.parse('2026-12-18T19:30:00.000Z') - i * 86_400_000).toISOString(), // +8 = 03:30
    text: `第 ${i + 1} 天回顾。`,
  }));
  // 真实人话集中在晚上 20:30（每天发 3 句，共 8 天）
  const realEvents = Array.from({ length: 8 }, (_, day) => {
    const base = Date.parse('2026-12-18T12:30:00.000Z') - day * 86_400_000; // +8 = 20:30
    return [
      { ts: new Date(base).toISOString(), scope: 'main' },
      { ts: new Date(base + 60_000).toISOString(), scope: 'main' },
      { ts: new Date(base + 120_000).toISOString(), scope: 'main' },
    ];
  }).flat();

  const model = deriveUserModel({
    records: [personRec, ...nightConsolidate],
    events: realEvents,
    now: new Date('2026-12-19T06:00:00.000Z'),
    tz: 'Asia/Shanghai',
    maxItems: 8,
  });

  const identity = model.items.find((i) => i.key === 'identity');
  assert.ok(identity);
  assert.doesNotMatch(identity.text, /^他是2026-12-08/);
  assert.match(identity.text, /雪景纪念照/);

  const routine = model.items.find((i) => i.key === 'routine');
  assert.ok(routine);
  assert.doesNotMatch(routine.text, /凌晨/);
  assert.match(routine.text, /晚上|傍晚/);
  assert.match(routine.text, /8 次/);
});

test('心底默契排序：已锁定始终最优先，并支持 balanced / importance / recent 三种模式', () => {
  const records: MemoryRecord[] = [
    makeRec({ id: 'old-high', kind: 'self', ts: '2026-11-05T10:00:00.000Z', importance: 0.85, text: '老经典高分' }),
    makeRec({ id: 'old-mid', kind: 'self', ts: '2026-11-14T10:00:00.000Z', importance: 0.85, text: '老次新高分' }),
    makeRec({ id: 'new-1', kind: 'self', ts: '2026-12-12T20:00:00.000Z', importance: 0.8, text: '最新感悟一' }),
    makeRec({ id: 'new-2', kind: 'self', ts: '2026-12-18T20:00:00.000Z', importance: 0.75, text: '最新感悟二' }),
    makeRec({ id: 'pin-low', kind: 'self', ts: '2026-11-01T10:00:00.000Z', importance: 0.5, details: { pinned: true }, text: '已锁定核心' }),
  ];

  // 有锁定项（limit=2）：锁定排第一，balanced 剩余 1 槽给最新感悟。
  assert.deepEqual(
    selectSelfBeliefs(records, 'main', 2, 'balanced').map((r) => r.id),
    ['pin-low', 'new-2'],
  );

  // 无锁定项（limit=2）：balanced 给 1 条经典高分 + 1 条最新感悟。
  const noPin = records.filter((r) => r.id !== 'pin-low');
  assert.deepEqual(
    selectSelfBeliefs(noPin, 'main', 2, 'balanced').map((r) => r.id),
    ['old-mid', 'new-2'],
  );

  // importance 模式：已锁定优先，其次重要度高到低。
  assert.deepEqual(
    selectSelfBeliefs(records, 'main', 3, 'importance').map((r) => r.id),
    ['pin-low', 'old-mid', 'old-high'],
  );

  // recent 模式：已锁定优先，其次时间新到旧。
  assert.deepEqual(
    selectSelfBeliefs(records, 'main', 3, 'recent').map((r) => r.id),
    ['pin-low', 'new-2', 'new-1'],
  );
});
