import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { create, defaults } from '../src/index.ts';

test('闲时邀请可以写入生活手记，决定后不会重复执行', async (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), 'companion-idle-'));
  const cfg = { ...defaults(), enabled: true, idleActivitiesEnabled: true };
  const world = create({
    id: 'chaomuwen-xishuwen', cfg, timezone: 'Asia/Shanghai', botName: 'coo', botDir: dataDir,
    packageDir: dataDir, dataDir, repoRoot: dataDir, secret: () => '', storeSecret: () => {},
    persist: () => {}, restart: async () => {},
  } as never) as any;
  const events: Array<Record<string, any>> = [];
  world.host = {
    pushEvent: async (event: Record<string, any>) => {
      events.push(event);
      return { cursor: events.length, contextDelivery: 'deliver' };
    },
    store: { latestCursor: () => 0, range: () => [] },
    log: { info: () => {}, warn: () => {}, error: () => {} },
  };
  world.lastUserCursor = 0;
  world.lastUserAt = Date.now() - 60 * 60_000;
  world.state.sleeping = false;
  world.state.energy = 80;
  world.state.agenda = [];
  world.state.activity = '散步';
  world.state.restUntil = '';
  t.after(() => {
    world.memoryStore.close();
    rmSync(dataDir, { recursive: true, force: true });
  });

  await world.offerIdleActivity(new Date());
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'companion.idle');
  const opportunity = String(events[0].meta.opportunity);
  const tool = world.tools().find((item: any) => item.name === 'companion_idle_decide');
  assert.ok(tool);
  const result = await tool.handler({ opportunity, action: 'journal', text: '散步回来，心里安静了一些。' });
  assert.match(String(result), /记下了/);
  assert.match(readFileSync(join(dataDir, 'private-companion', 'journal.jsonl'), 'utf8'), /散步回来，心里安静了一些/);
  assert.equal(await world.decideIdleActivity({ opportunity, action: 'journal', text: '不要重复写' }), '这次空闲已结束。');
});
