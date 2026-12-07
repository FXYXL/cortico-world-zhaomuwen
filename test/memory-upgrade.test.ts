import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { buildContextText } from '../src/context.ts';
import { detectEmotion } from '../src/emotion.ts';
import { defaults } from '../src/index.ts';
import { isMeaningfulTopicQuery } from '../src/memory-aliases.ts';
import { MemoryStore } from '../src/memory-store.ts';
import { deriveUserModel } from '../src/user-model.ts';
import { CompanionWorld } from '../src/world.ts';

test('多字段索引 + 实体别名互通 + 寒暄过滤', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mem-alias-'));
  const store = new MemoryStore(dir);

  store.add({
    kind: 'episode',
    text: '老大为桌宠形象加上了 parts 部位触碰识别，还顺手优化了显存。',
    scope: 'main',
    importance: 0.8,
    tags: ['avatar-pro', 'vram'],
    details: { howIFelt: '尾巴都要翘成螺旋桨咯', intensity: 0.7 },
  });
  store.add({
    kind: 'fact',
    text: '我们一起开发的陪伴插件叫朝暮温-夕拾温。',
    scope: 'main',
    importance: 0.85,
  });

  // 按 howIFelt 命中
  const byFelt = store.search('螺旋桨', { scope: 'main' });
  assert.equal(byFelt.length, 1);
  assert.ok(byFelt[0].text.includes('部位触碰识别'));

  // 按 tags 命中
  const byTag = store.search('avatar-pro', { scope: 'main' });
  assert.equal(byTag.length, 1);

  // 实体别名互通：「摸头」应召回「部位触碰识别」；「朝夕温」应召回「朝暮温」
  const byTouchAlias = store.search('上次摸头那个功能', { scope: 'main' });
  assert.ok(byTouchAlias.some((h) => h.text.includes('部位触碰识别')));

  const byPluginAlias = store.search('朝夕温插件', { scope: 'main' });
  assert.ok(byPluginAlias.some((h) => h.text.includes('朝暮温-夕拾温')));

  // 寒暄过滤
  assert.equal(isMeaningfulTopicQuery('晚安'), false);
  assert.equal(isMeaningfulTopicQuery('嗯嗯好的'), false);
  assert.equal(isMeaningfulTopicQuery('今天继续调试朝暮温记忆系统'), true);
});

test('情感加权遗忘、pinned/milestone 豁免与 self 版本演进', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mem-decay-'));
  const store = new MemoryStore(dir);
  const oldTs = new Date(Date.now() - 120 * 86_400_000).toISOString();

  const trivial = store.add({
    kind: 'episode',
    text: '一百二十天前路过便利店买了一瓶水。',
    ts: oldTs,
    importance: 0.3,
    details: { intensity: 0.2 },
  });
  const pinnedEp = store.add({
    kind: 'episode',
    text: '一百二十天前一起定下朝暮温名字的那个晚上。',
    ts: oldTs,
    importance: 0.3,
    details: { intensity: 0.2, pinned: true },
  });
  const milestoneEp = store.add({
    kind: 'episode',
    text: '一百二十天前专属里程碑纪念卡片。',
    ts: oldTs,
    importance: 0.3,
    tags: ['milestone'],
  });
  const intenseEp = store.add({
    kind: 'episode',
    text: '一百二十天前熬夜通宵做出全骨骼桌宠超级激动。',
    ts: oldTs,
    importance: 0.85,
    details: { intensity: 0.9, howIFelt: '感动到尾巴都在抖' },
  });

  // 高情绪强度半衰期显著高于普通琐事
  assert.ok(store.strengthOf(store.read(intenseEp.id)!) > store.strengthOf(store.read(trivial.id)!) * 3);

  const archived = store.decaySweep();
  assert.equal(archived, 1);
  assert.equal(store.read(trivial.id)?.archived, true);
  assert.equal(store.read(pinnedEp.id)?.archived, false);
  assert.equal(store.read(milestoneEp.id)?.archived, false);
  assert.equal(store.read(intenseEp.id)?.archived, false);

  // self 类型支持同 subjectKey 版本演进
  const s1 = store.add({
    kind: 'self',
    text: '我发现自己很喜欢陪他写代码。',
    subjectKey: 'self-bond',
    importance: 0.75,
  });
  const s2 = store.add({
    kind: 'self',
    text: '我发现自己不只是卖萌桌宠，更是他并肩折腾的小搭档。',
    subjectKey: 'self-bond',
    importance: 0.85,
  });
  assert.equal(s2.updated, true);
  assert.equal(s2.id, s1.id);
  assert.equal(store.read(s1.id)?.version, 2);
  assert.equal(store.read(s1.id)?.versions?.length, 2);
});

test('用户模型容错自然语句 person + 扩展情绪词表', () => {
  const model = deriveUserModel({
    records: [
      {
        id: 'p1',
        kind: 'person',
        text: '老大称呼我为猫猫，喜欢深夜折腾桌宠和本地 AI 画图。',
        scope: 'main',
        ts: '2026-12-03T12:00:00.000Z',
        createdAt: '2026-12-03T12:00:00.000Z',
        confidence: 0.9,
        importance: 0.8,
        source: 'consolidate',
        tags: [],
        trust: 'owner',
        reviewStatus: 'approved',
        useCount: 1,
        archived: false,
      },
    ],
    now: new Date('2026-12-06T12:00:00.000Z'),
  });
  const identity = model.items.find((i) => i.key === 'identity');
  assert.ok(identity);
  assert.ok(identity.text.includes('喜欢深夜折腾桌宠'));
  assert.equal(identity.text.startsWith('他是老大称呼'), false);

  assert.equal(detectEmotion('今天调了一天显卡真的麻了')?.label, '疲惫');
  assert.equal(detectEmotion('好耶！今天终于跑通啦，超欣慰')?.label, '开心');
  assert.equal(detectEmotion('刚才不累也不烦'), null);
});

test('话题感知自动联想、self 常驻上下文、夜间防重/日期归位、模型智能合并与面板 CRUD', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mem-world-'));
  const cfg = {
    ...defaults(),
    enabled: true,
    memoryEnabled: true,
    memoryAutoRecallEnabled: true,
    memorySnippetChars: 200,
    mergeEnabled: true,
    mergeMode: 'model' as const,
  };
  const world = new CompanionWorld({
    dataDir: dir,
    timezone: 'Asia/Shanghai',
    cfg,
    persist: (patch) => Object.assign(cfg, patch),
  } as any);
  const w = world as any;

  // 写入 5 条历史记忆，把「远古比特币与量子密码」挤出最近 3 条
  const oldDay = new Date(Date.now() - 5 * 86_400_000).toISOString();
  w.memoryStore.add({
    kind: 'episode',
    text: '五天前老大发来远古比特币地址被激活和后量子密码学新闻让我考证解读，还夸我懂得多。',
    ts: oldDay,
    scope: 'main',
    importance: 0.8,
  });
  // 写入 3 条 3 天前相似的冰美式日常（满足 minAgeDays=2 且彼此相似度在 0.55~0.75，触发模型合并候选簇）
  const iceCoffeeStories = [
    '下午泡了一杯冰美式，边听轻音乐边整理书桌，心情很放松。',
    '下午泡了一杯冰美式，边听轻音乐边整理书桌，还擦了键盘。',
    '下午泡了一杯冰美式，边听轻音乐边整理书桌，顺手记了笔记。',
  ];
  for (let i = 0; i < iceCoffeeStories.length; i += 1) {
    w.memoryStore.add({
      kind: 'episode',
      text: iceCoffeeStories[i],
      ts: new Date(Date.now() - (3.5 - i * 0.4) * 86_400_000).toISOString(),
      scope: 'main',
      importance: 0.55,
    });
  }
  // 再写入 2 条过去 24 小时内的经历（触发夜间整理防重列表，并把 5 天前的比特币旧事挤出最近 3 条）
  const recentStories = [
    '昨天上午去阳台晒了晒被子，顺便给多肉浇了点水。',
    '今天午饭后沿着河边散步半小时，看到了两只橘猫在打盹。',
  ];
  for (let i = 0; i < recentStories.length; i += 1) {
    w.memoryStore.add({
      kind: 'episode',
      text: recentStories[i],
      ts: new Date(Date.now() - (recentStories.length - i) * 4 * 3_600_000).toISOString(),
      scope: 'main',
      importance: 0.55,
    });
  }
  w.memoryStore.add({
    kind: 'self',
    text: '我发现自己不只是陪玩桌宠，更是他日常折腾时被放在心上的小搭档。',
    ts: oldDay,
    scope: 'main',
    importance: 0.85,
  });

  // 写入一条刚发生的关于「量子密码学与比特币」的人话，触发话题自动联想
  w.memoryStore.appendEvent({
    text: '对了，上次那个后量子密码学和远古比特币的新闻有后续吗？',
    ts: new Date().toISOString(),
    scope: 'main',
    source: 'desktop-pet',
    cursor: 101,
  });

  const digest = w.memoryDigest();
  assert.ok(digest.selfBeliefs?.length === 1);
  assert.ok(digest.recalled?.some((line: string) => line.includes('后量子密码学')));
  const ctxText = buildContextText({
    state: w.state,
    profile: undefined,
    profileKey: 'main',
    journal: [],
    cfg,
    tz: 'Asia/Shanghai',
    now: new Date(),
    memory: digest,
  });
  assert.ok(ctxText.includes('心底默契：'));
  assert.ok(ctxText.includes('相关旧事'));
  assert.ok(ctxText.includes('后量子密码学'));

  // 夜间整理：plan 应包含「过去 24 小时已经记入记忆库的内容」和「相似日常琐事候选簇」
  const planText = w.consolidatePlanText();
  assert.ok(planText.includes('过去 24 小时已经记入记忆库的内容'));
  assert.ok(planText.includes('相似日常琐事候选簇'));

  // 夜间整理 apply：支持 occurredAt 归位历史日期 & 模型智能合并 merges
  const similarEps = w.memoryStore.entries().filter((r: any) => r.text.includes('冰美式'));
  const applyReply = await w.toolConsolidate({
    action: 'apply',
    records: [
      {
        kind: 'episode',
        text: '2026-12-04 下午和老大一起调好了桌宠部位识别。',
        howIFelt: '超有成就感',
        occurredAt: '2026-12-04',
        tags: ['桌宠'],
      },
    ],
    merges: [
      {
        fromIds: similarEps.map((r: any) => r.id),
        summary: '这几天每天都陪老大喝冰美式、慢悠悠收拾书桌，节奏稳稳的很安心。',
        howIFelt: '平凡但踏实',
      },
    ],
  });
  assert.ok(String(applyReply).includes('新增 1 条'));
  assert.ok(String(applyReply).includes('智能合并 1 簇'));
  const aligned = w.memoryStore.entries().find((r: any) => r.text.includes('调好了桌宠部位识别'));
  assert.equal(aligned?.ts.slice(0, 10), '2026-12-04');

  const mergedSummary = w.memoryStore.entries().find((r: any) => r.details?.merged === true);
  assert.ok(mergedSummary);
  assert.ok(mergedSummary.text.includes('冰美式'));
  // 依然支持一键撤销恢复原文
  const restored = w.memoryStore.unmerge(mergedSummary.id);
  assert.equal(restored, similarEps.length);

  // 前端管理 RPC：新建 / 编辑改错字 / 锁定 Pin / 筛选 pinned / 归档 / 删除
  const created = await w.invokeMemoryPanel('memory', 'memory_create', [{
    kind: 'episode',
    date: '2026-12-06',
    text: '今天一起测试朝夕温插件的新功能。',
    howIFelt: '开心',
    tags: '测试, 插件',
    importance: 0.75,
    pinned: false,
  }]);
  assert.ok(created.id);

  await w.invokeMemoryPanel('memory', 'memory_update', [{
    id: created.id,
    text: '今天一起测试朝暮温插件的新功能。',
    pinned: true,
  }]);
  assert.equal(w.memoryStore.read(created.id)?.text, '今天一起测试朝暮温插件的新功能。');
  assert.equal(w.memoryStore.read(created.id)?.details?.pinned, true);

  const pinnedList = await w.invokeMemoryPanel('memory', 'records', [20, 0, 'pinned', false]);
  assert.ok(pinnedList.records.some((r: any) => r.id === created.id));

  await w.invokeMemoryPanel('memory', 'memory_toggle_archive', [created.id, true]);
  assert.equal(w.memoryStore.read(created.id)?.archived, true);

  await w.invokeMemoryPanel('memory', 'memory_delete', [created.id]);
  assert.equal(w.memoryStore.read(created.id), undefined);
});
