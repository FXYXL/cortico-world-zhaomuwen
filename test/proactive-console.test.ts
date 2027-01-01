import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createSnapshotBackup, restoreSnapshotBackup } from '../src/backup.ts';
import { companionDefaults } from '../src/config.ts';
import {
  applyTriggerBias,
  buildProactiveExtras,
  defaultProactiveConfig,
  evaluateCustomProactiveRules,
  readProactiveConfig,
  resolveTriggerGroup,
  sanitizeProactiveConfig,
  writeProactiveConfig,
} from '../src/proactive-config.ts';
import { CompanionWorld } from '../src/world.ts';

function tempDir(t: test.TestContext): string {
  const dir = mkdtempSync(join(tmpdir(), 'cw-proactive-console-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('主动开口配置归一化、持久化读写与触发分类映射', (t) => {
  const dir = tempDir(t);
  const def = defaultProactiveConfig();
  assert.equal(def.silenceHours, 6);
  assert.equal(def.triggers.routine.enabled, true);
  assert.ok(def.capabilities.length >= 3);

  const cleaned = sanitizeProactiveConfig({
    silenceHours: 99,
    triggers: {
      routine: { enabled: false, bias: 'low' },
      promises: { enabled: true, bias: 'high' },
      weather: { enabled: 'bad', bias: 'unknown' },
    },
    capabilities: [
      {
        id: 'cap-qq',
        name: '顺手发一条 QQ',
        description: '外发测试',
        enabled: true,
        triggerGroups: ['silence', 'invalid_group'],
        timeWindows: ['afternoon', 'bad_win'],
        priority: 'prefer',
        tools: [{ toolName: 'qq_send_private', purpose: '发私聊提醒', argsHint: 'text="..."' }, { toolName: '' }],
        promptNote: '仅在长时间未聊时使用',
      },
    ],
    customRules: [
      {
        id: 'tea',
        name: '下午茶',
        enabled: true,
        reason: '四点啦记得喝水',
        days: [1, 3, 5, 9, -1],
        start: '15:30',
        end: '16:30',
        minIdleMinutes: 30,
        cooldownHours: 12,
        salience: 0.92,
        bypassRecentChat: true,
        tools: [{ toolName: 'companion_draw', purpose: '顺手拍张下午茶照' }],
        promptNote: '语气轻松点',
      },
      { id: 'broken', name: '', reason: '' },
    ],
  });

  assert.equal(cleaned.silenceHours, 48);
  assert.deepEqual(cleaned.triggers.routine, { enabled: false, bias: 'low' });
  assert.deepEqual(cleaned.triggers.promises, { enabled: true, bias: 'high' });
  assert.deepEqual(cleaned.triggers.weather, { enabled: true, bias: 'normal' });
  assert.equal(cleaned.capabilities.length, 1);
  assert.deepEqual(cleaned.capabilities[0].triggerGroups, ['silence']);
  assert.deepEqual(cleaned.capabilities[0].timeWindows, ['afternoon']);
  assert.equal(cleaned.capabilities[0].tools.length, 1);
  assert.equal(cleaned.customRules.length, 1);
  assert.deepEqual(cleaned.customRules[0].days, [1, 3, 5]);
  assert.equal(cleaned.customRules[0].bypassRecentChat, true);

  writeProactiveConfig(dir, cleaned);
  assert.deepEqual(readProactiveConfig(dir), cleaned);
  assert.equal(resolveTriggerGroup('meal:lunch:2026-12-27', 'body'), 'routine');
  assert.equal(resolveTriggerGroup('social:long-silence', 'social'), 'silence');
  assert.equal(resolveTriggerGroup('thread-due:1', 'memory'), 'promises');
  assert.equal(resolveTriggerGroup('custom:tea', 'social'), 'custom');
  assert.ok(applyTriggerBias(0.6, 'high') > 0.7);
  assert.ok(applyTriggerBias(0.6, 'low') < 0.5);
});

test('自定义主动规则按星期、时段、沉默与冷却精准筛选，并拼装能力口子与工具步骤', () => {
  // 2026-12-28 为周一，北京时间 16:00
  const now = new Date('2026-12-28T08:00:00.000Z');
  const cfg = sanitizeProactiveConfig({
    capabilities: [
      {
        id: 'cap-room',
        name: '小房间留纸条',
        enabled: true,
        triggerGroups: [],
        timeWindows: ['afternoon'],
        priority: 'optional',
        tools: [{ toolName: 'companion_room', purpose: '留纸条', argsHint: 'action="note"' }],
        promptNote: '顺手留一句',
      },
      {
        id: 'cap-night-only',
        name: '仅夜间生效',
        enabled: true,
        triggerGroups: [],
        timeWindows: ['night'],
        priority: 'prefer',
        tools: [{ toolName: 'night_tool', purpose: '夜间工具' }],
        promptNote: '夜间使用',
      },
    ],
    customRules: [
      {
        id: 'mon-tea',
        name: '周一下午茶',
        enabled: true,
        reason: '周一工作辛苦了，喝口温水歇会儿吧',
        days: [1],
        start: '15:30',
        end: '16:30',
        minIdleMinutes: 30,
        cooldownHours: 24,
        salience: 0.85,
        tools: [{ toolName: 'companion_dining', purpose: '问问要不要来杯热饮', argsHint: 'action="menu"' }],
        promptNote: '别说教',
      },
      {
        id: 'sun-only',
        name: '周日专属',
        enabled: true,
        reason: '周日一起玩',
        days: [0],
        start: '15:00',
        end: '17:00',
        minIdleMinutes: 0,
        cooldownHours: 24,
        salience: 0.9,
        tools: [],
      },
    ],
  });

  const lastUser45MinAgo = now.getTime() - 45 * 60_000;
  const hit = evaluateCustomProactiveRules(cfg.customRules, {
    now,
    tz: 'Asia/Shanghai',
    lastUserAt: lastUser45MinAgo,
    triggerSeen: {},
  });
  assert.equal(hit.length, 1);
  assert.equal(hit[0].rule.id, 'mon-tea');

  // 未达到沉默分钟时不命中
  const blockedIdle = evaluateCustomProactiveRules(cfg.customRules, {
    now,
    tz: 'Asia/Shanghai',
    lastUserAt: now.getTime() - 10 * 60_000,
    triggerSeen: {},
  });
  assert.equal(blockedIdle.length, 0);

  // 冷却期内不重复命中
  const blockedCooldown = evaluateCustomProactiveRules(cfg.customRules, {
    now,
    tz: 'Asia/Shanghai',
    lastUserAt: lastUser45MinAgo,
    triggerSeen: { 'custom:mon-tea': new Date(now.getTime() - 2 * 3_600_000).toISOString() },
  });
  assert.equal(blockedCooldown.length, 0);

  const extra = buildProactiveExtras(cfg, {
    group: 'custom',
    now,
    tz: 'Asia/Shanghai',
    customRuleId: 'mon-tea',
  });
  assert.match(extra, /companion_dining/);
  assert.match(extra, /别说教/);
  assert.match(extra, /小房间留纸条/);
  assert.match(extra, /companion_room/);
  assert.doesNotMatch(extra, /night_tool/);
});

test('心理轨迹主动开口控制台 RPC：读取雷达、热保存设置与自定义规则、演练预览、真实试推及快照还原', async (t) => {
  const dir = tempDir(t);
  const cfg = { ...companionDefaults(), proactiveEnabled: true, proactiveDailyCap: 5 };
  const noop = () => {};
  const world = new CompanionWorld({
    dataDir: dir,
    cfg,
    timezone: 'Asia/Shanghai',
    log: { info: noop, warn: noop, error: noop, debug: noop },
    persist: (patch: Partial<typeof cfg>) => Object.assign(cfg, patch),
  } as never);
  t.after(() => world.stop());

  const pushedEvents: Array<{ type: string; text: string }> = [];
  await world.start({
    log: { info: noop, warn: noop, error: noop, debug: noop },
    store: { latestCursor: () => 0, tail: () => [], read: () => [] },
    pushEvent: async (event: { type: string; text?: string }) => {
      pushedEvents.push({ type: event.type, text: String(event.text ?? '') });
      return { cursor: pushedEvents.length, contextDelivery: 'deliver' };
    },
    readLog: () => [],
    logTail: () => [],
    subscribe: () => () => {},
    modelFacts: { accepts: () => false },
  } as never);

  const invoke = world.webUi().invoke!;
  const initial = await invoke('life', 'proactive_overview', []) as {
    status: { countToday: number; dailyCap: number };
    settings: { proactiveDailyCap: number; proactiveClinginess: number };
    config: ReturnType<typeof defaultProactiveConfig>;
  };
  assert.equal(initial.status.dailyCap, 5);
  assert.equal(initial.config.silenceHours, 6);

  // 保存基础参数 + 细分开关 + 能力口子 + 自定义规则
  const nextConfig = {
    ...initial.config,
    silenceHours: 4,
    triggers: {
      ...initial.config.triggers,
      routine: { enabled: false, bias: 'low' as const },
    },
    capabilities: [
      ...initial.config.capabilities.map((c) => (c.id === 'proactive_room_note' ? { ...c, enabled: true, triggerGroups: [] } : c)),
    ],
    customRules: [
      {
        id: 'drink-water',
        name: '提醒喝水',
        enabled: true,
        reason: '忙了一下午，快起来喝口温水吧',
        days: [],
        start: '00:00',
        end: '23:59',
        minIdleMinutes: 0,
        cooldownHours: 12,
        salience: 0.9,
        bypassRecentChat: true,
        tools: [{ toolName: 'bili_recommend', purpose: '顺手推个解压小视频', argsHint: 'mood="relax"' }],
        promptNote: '语气自然温柔',
      },
    ],
  };

  const saved = await invoke('life', 'proactive_save_settings', [
    {
      settings: { proactiveDailyCap: 7, proactiveClinginess: 1.6, idleGateMin: 10 },
      config: nextConfig,
    },
  ]) as { ok: boolean; overview: typeof initial };
  assert.equal(saved.ok, true);
  assert.equal(cfg.proactiveDailyCap, 7);
  assert.equal(cfg.proactiveClinginess, 1.6);
  assert.equal(saved.overview.config.silenceHours, 4);
  assert.equal(saved.overview.config.triggers.routine.enabled, false);

  // 演练预览不真发事件、不涨计数
  const beforeCount = pushedEvents.filter((e) => e.type === 'companion.proactive').length;
  const preview = await invoke('life', 'proactive_preview', [{ customRuleId: 'drink-water' }]) as {
    promptText: string;
    hasExtras: boolean;
    decision: { score: number };
  };
  assert.equal(preview.hasExtras, true);
  assert.match(preview.promptText, /忙了一下午，快起来喝口温水吧/);
  assert.match(preview.promptText, /bili_recommend/);
  assert.match(preview.promptText, /companion_room/);
  assert.equal(pushedEvents.filter((e) => e.type === 'companion.proactive').length, beforeCount);

  // 真实试推：投递 companion.proactive 且包含绑定工具说明
  const sent = await invoke('life', 'proactive_test_send', [{ customRuleId: 'drink-water' }]) as {
    ok: boolean;
    delivered: boolean;
    overview: { status: { countToday: number } };
  };
  assert.equal(sent.ok, true);
  assert.equal(sent.delivered, true);
  // 启动时可能已触发主动开口，试推只应增加一次，演练不占用次数。
  assert.equal(sent.overview.status.countToday, initial.status.countToday + 1);
  const proactiveMsgs = pushedEvents.filter((e) => e.type === 'companion.proactive');
  assert.equal(proactiveMsgs.length, beforeCount + 1);
  assert.match(proactiveMsgs.at(-1)!.text, /bili_recommend/);

  // 整库快照备份与还原能够完整保留 proactive-config.json
  const snap = createSnapshotBackup(join(dir, 'private-companion'), 'proactive-test');
  await invoke('life', 'proactive_save_settings', [{ config: defaultProactiveConfig() }]);
  assert.equal((await invoke('life', 'proactive_overview', []) as typeof initial).config.customRules.length, 0);
  restoreSnapshotBackup(join(dir, 'private-companion'), snap.id);
  await invoke('life', 'backup_restore', [{ id: snap.id }]);
  const restored = await invoke('life', 'proactive_overview', []) as typeof initial;
  assert.equal(restored.config.customRules.length, 1);
  assert.equal(restored.config.customRules[0].id, 'drink-water');
});
