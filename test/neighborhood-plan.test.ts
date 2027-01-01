import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { NeighborhoodPlans } from '../src/neighborhood/plans.ts';
import { planEvent, type PlanEvent } from '../src/neighborhood/protocol.ts';
import { Area } from '../src/neighborhood/store.ts';
import type { Transport } from '../src/neighborhood/transport.ts';

const when = { date: '2099-05-01', startHm: '9:00', endHm: '10:00' };
const proposal = { ...when, kind: 'lounge' as const, title: '早茶', clientRequestId: '早茶请求' };

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'nb-plans-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const pets = ['甲', '乙', '丙'].map(displayName => ({ peerId: randomUUID(), channelId: randomUUID(), displayName }));
  return pets.map(identity => {
    const local = new Area(join(root, identity.displayName));
    const peers = pets.filter(p => p !== identity);
    const permissions = new Map(peers.map(p => [String(p.peerId), { lounge: true, visit: true, sharedActivities: true, muted: false }]));
    const sent: Array<{ peer: string; event: PlanEvent }> = [];
    const errors: unknown[] = [];
    const transport = {
      store: { local, identity, assertUnique() {} },
      pairing: { list: () => peers, get: (id: string) => permissions.get(id)!,
        binding: (id: string) => peers.find(p => p.peerId === id)! },
      hooks: { change() {}, error(e: unknown) { errors.push(e); } },
      peerStatus: () => ({}), confirmed: () => false,
      send(peer: string, event: PlanEvent) {
        sent.push({ peer, event: planEvent(event) });
        return { seq: sent.length };
      },
    };
    const restart = () => new NeighborhoodPlans(transport as unknown as Transport, () => false);
    return { id: identity.peerId, local, plans: restart(), restart, transport, sent, errors, perm: transport.pairing.get };
  });
}

test('约定发起、改期、答复、转发与重连均重查权限，退出和取消可清理', t => {
  const [a, b, c] = fixture(t);
  for (const kind of ['lounge', 'visit'] as const) {
    a.perm(b.id)[kind] = false;
    assert.throws(() => a.plans.propose({ ...proposal, kind }), /权限/);
    a.perm(b.id)[kind] = true;
  }
  assert.equal(a.sent.length, 0);
  const plan = a.plans.propose(proposal);
  const { planId } = plan;
  b.plans.receive(a.id, a.sent[0].event);
  c.plans.receive(a.id, a.sent[1].event);
  a.sent.length = 0;
  a.perm(c.id).lounge = false;
  assert.throws(() => a.plans.reschedule({ ...when, planId }), /权限/);
  b.perm(a.id).muted = true;
  assert.throws(() => b.plans.rsvp({ planId, status: 'accepted' }), /权限/);
  b.plans.receive(a.id, { ...when, kind: 'plan', op: 'reschedule', planId, scheduleRevision: 2, updatedAt: plan.updatedAt + 10 });
  assert.equal(b.plans.list()[0].scheduleRevision, 1);
  b.perm(a.id).muted = false;
  b.plans.rsvp({ planId, status: 'accepted' });
  a.perm(b.id).muted = true;
  assert.equal(a.plans.receive(b.id, b.sent[0].event), undefined);
  a.perm(b.id).muted = false;
  assert.equal(a.plans.receive(b.id, b.sent[0].event)?.status, 'confirmed');
  a.plans.onPeerOnline(c.id);
  assert.equal(a.sent.length, 0);
  b.perm(a.id).lounge = false;
  a.perm(b.id).lounge = false;
  b.plans.rsvp({ planId, status: 'declined', note: '不得夹带附言' });
  const exit = b.sent.at(-1)!.event;
  assert.ok(exit.op === 'rsvp' && exit.note === undefined);
  assert.equal(a.plans.receive(b.id, exit)?.status, 'proposed');
  a.plans.cancel(planId);
  assert.deepEqual(a.sent.map(row => row.event.op), ['cancel', 'cancel']);
  assert.equal(b.plans.receive(a.id, a.sent[0].event)?.status, 'cancelled');
});

test('首投失败再取消只补取消，未知提案的终态跨重启拦截滞后提案', t => {
  const [a, b] = fixture(t);
  const fail = t.mock.method(a.transport, 'send', () => { throw new Error('模拟离线'); });
  const plan = a.plans.propose({ ...proposal, peerIds: [b.id] });
  assert.ok(plan.deliveryWarning);
  fail.mock.restore();
  a.plans.cancel(plan.planId);
  a.plans.onPeerOnline(b.id);
  assert.deepEqual(a.sent.map(row => row.event.op), ['cancel', 'cancel']);
  b.plans.receive(a.id, a.sent[0].event);
  assert.ok(b.local.stat('plan-tombstones.json'));
  for (const status of ['completed', 'missed'] as const) {
    const planId = randomUUID();
    b.plans.receive(a.id, { kind: 'plan', op: 'status', planId, status, updatedAt: Date.now() });
    b.restart().receive(a.id, { kind: 'plan', op: 'propose', plan: { ...plan, planId } });
  }
  b.restart().receive(a.id, { kind: 'plan', op: 'propose', plan });
  assert.deepEqual(b.plans.list(), []);
  const now = Date.now();
  t.mock.method(Date, 'now', () => now + 15 * 86400_000);
  assert.equal(b.restart().receive(a.id, { kind: 'plan', op: 'propose', plan })?.planId, plan.planId);
});

test('发约先验身份，意图、计划和投递账本任一步中断均能用原编号恢复', t => {
  const [a] = fixture(t);
  const unique = t.mock.method(a.transport.store, 'assertUnique', () => { throw new Error('身份冲突'); });
  assert.throws(() => a.plans.propose(proposal), /身份冲突/);
  assert.equal(a.local.stat('plan-propose-intents.json'), null);
  unique.mock.restore();
  for (const file of ['plan-propose-intents.json', 'plans.json', 'plan-deliveries.json']) {
    const input = { ...proposal, clientRequestId: file };
    const before = a.plans.list().length;
    const write = a.local.write.bind(a.local);
    const fault = t.mock.method(a.local, 'write', (key: string, value: unknown) => {
      if (file === key) throw new Error('模拟中断');
      write(key, value);
    });
    assert.throws(() => a.plans.propose(input), /模拟中断/);
    fault.mock.restore();
    assert.equal(a.plans.list().length, before + Number(file === 'plan-deliveries.json'));
    const intent = a.local.read<Array<{ planId: string; pending: unknown[] }>>('plan-propose-intents.json', []).at(-1);
    const retry = a.restart().propose({ ...input, startHm: '09:00', title: '  早茶  ' });
    if (file !== 'plan-propose-intents.json') {
      assert.equal(intent?.planId, retry.planId);
      assert.equal(intent.pending.length, 2);
    }
    assert.equal(a.restart().propose(input).planId, retry.planId);
    assert.equal(a.plans.list().length, before + 1);
    assert.equal(a.sent.length, (before + 1) * 2);
  }
});

test('七天内超过两百个键仍不能重复发约或换参，过期键按时间清理', t => {
  const [a] = fixture(t);
  const first = a.plans.propose(proposal);
  const file = 'plan-propose-intents.json';
  const rows = a.local.read<object[]>(file, []);
  const extra = Array.from({ length: 200 }, () => ({ key: randomUUID(), planId: randomUUID(), createdAt: Date.now() }));
  a.local.write(file, [...rows, ...extra, { key: '过期', planId: randomUUID(), createdAt: Date.now() - 8 * 86400_000 }]);
  a.plans.propose({ ...proposal, clientRequestId: '新约' });
  assert.equal(a.local.read<object[]>(file, []).length, 202);
  assert.equal(a.plans.propose(proposal).planId, first.planId);
  assert.throws(() => a.plans.propose({ ...proposal, title: '午茶' }), /冲突/);
  assert.equal(a.plans.list().length, 2);
});
