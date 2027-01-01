import {
  closeSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync,
  unlinkSync, writeFileSync, fstatSync, readSync, constants,
} from 'node:fs';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { dirname, join, parse, resolve, sep } from 'node:path';
import type { NeighborhoodProfile, PeerIdentity, NeighborhoodAutonomyConfig } from './shared-types.ts';
import { publicName } from './public-text.ts';

export function mergeAutonomySetting(config: NeighborhoodAutonomyConfig, key: 'eventKinds' | 'autonomousActions' | 'styleNote', value: unknown) {
  if (key === 'styleNote') {
    if (typeof value !== 'string') throw new Error('主人嘱咐须为文本');
    config.styleNote = Array.from(value.replace(/[\s\u0000-\u001f\u007f]+/g, ' ').trim()).slice(0, 240).join('');
    return;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('自主分项须为对象');
  const flags: Record<string, boolean> = config[key];
  for (const [name, enabled] of Object.entries(value)) {
    if (!Object.hasOwn(flags, name) || typeof enabled !== 'boolean') throw new Error('自主分项须为已知布尔开关');
    flags[name] = enabled;
  }
}

export function normalizeRoundTimeout(seconds: number) {
  return seconds === 0 ? 0 : Math.min(1800, Math.max(30, Math.round(seconds)));
}

export function sharedDirectory(configured = '') {
  if (configured.trim()) return resolve(configured.trim());
  return process.platform === 'win32'
    ? join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'Zhaomuwen', 'Neighborhood', 'v1')
    : join(homedir(), '.local', 'share', 'zhaomuwen', 'neighborhood', 'v1');
}

export function uuid(value: unknown): string {
  if (typeof value !== 'string' || !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(value)) {
    throw new Error('无效的邻里标识');
  }
  return value;
}

export function dayOf(time: number) {
  const date = new Date(time);
  return new Date(time - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

function inspect(path: string) {
  const info = lstatSync(path, { throwIfNoEntry: false });
  if (info && (info.isSymbolicLink() || (!info.isDirectory() && (!info.isFile() || info.nlink !== 1)))) {
    throw new Error('拒绝邻里目录中的链接或特殊文件');
  }
  return info;
}

function checkedPath(root: string, key: string) {
  const parts = key.split('/');
  if (!parts.every(part => /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(part) && !part.endsWith('.')
    && !/^(con|aux|prn|nul|com\d|lpt\d)(\.|$)/i.test(part))) throw new Error('非法邻里路径');
  let path = parse(root).root;
  for (const part of [...root.slice(path.length).split(sep).filter(Boolean), ...parts]) {
    path = join(path, part);
    inspect(path);
  }
  return path;
}

const delay = new Int32Array(new SharedArrayBuffer(4));

function atomic(path: string, data: string | Buffer, unique: boolean) {
  const temp = path + '.tmp-' + randomUUID();
  const lock = path + '.lock';
  let handle: number | undefined;
  try {
    // 方向通道只有一个写者，额外互斥相同目标的发布，绝不删除或替换已发布的事件。
    if (unique) {
      if (inspect(path)) throw new Error('邻里事件已存在');
      handle = openSync(lock, 'wx', 0o600);
    }
    writeFileSync(temp, data, { flag: 'wx', mode: 0o600, flush: true });
    for (let n = 0; ; n++) {
      if (unique && inspect(path)) throw new Error('邻里事件已存在');
      try {
        renameSync(temp, path);
        break;
      } catch (error) {
        if (n >= 4 || !['EPERM', 'EBUSY', 'EACCES'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
        Atomics.wait(delay, 0, 0, 5 << n);
      }
    }
  } finally {
    if (handle !== undefined) {
      closeSync(handle);
      unlinkSync(lock);
    }
    if (inspect(temp)) unlinkSync(temp);
  }
}

export class Area {
  readonly root: string;

  constructor(root: string) {
    this.root = resolve(root);
    if (this.root.startsWith('\\\\')) throw new Error('邻里目录必须在本机');
  }

  path(key: string) {
    return checkedPath(this.root, key);
  }

  directory(key: string) {
    const path = this.path(key);
    mkdirSync(path, { recursive: true, mode: 0o700 });
    return path;
  }

  list(key: string) {
    const path = this.path(key);
    return inspect(path)?.isDirectory() ? readdirSync(path) : [];
  }

  stat(key: string) {
    const info = inspect(this.path(key));
    return info?.isFile() ? { size: info.size, mtimeMs: info.mtimeMs } : null;
  }

  read<T>(key: string, fallback: T, maxBytes = 2 ** 20): T {
    const path = this.path(key);
    const stat = inspect(path);
    if (!stat) return fallback;
    if (stat.size > maxBytes) throw new Error('邻里文件过大');
    return JSON.parse(readFileSync(path, 'utf8'));
  }

  readBytes(key: string, max: number) {
    const path = this.path(key);
    const stat = inspect(path);
    if (!stat?.isFile() || stat.size > max) throw new Error('贴纸不存在或过大');
    const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      const current = fstatSync(fd);
      if (current.ino !== stat.ino || current.dev !== stat.dev || current.size !== stat.size
        || current.nlink !== 1 || !current.isFile()) throw new Error('贴纸路径已改变');
      const bytes = Buffer.alloc(stat.size + 1);
      if (readSync(fd, bytes) !== stat.size) throw new Error('贴纸读取失败');
      return bytes.subarray(0, stat.size);
    } finally {
      closeSync(fd);
    }
  }

  writeBytes(key: string, bytes: Buffer) {
    const path = this.path(key);
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    atomic(path, bytes, false);
  }

  write(key: string, value: unknown, unique = false) {
    const path = this.path(key);
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    atomic(path, JSON.stringify(value), unique);
  }

  remove(key: string) {
    const path = this.path(key);
    if (inspect(path)?.isFile()) unlinkSync(path);
  }
}

export class NeighborhoodStore {
  readonly local: Area;
  readonly shared: Area;
  readonly identity: PeerIdentity;
  private readonly defaultName: string;
  private profile: Partial<NeighborhoodProfile>;

  constructor(privateDir: string, sharedDir: string, displayName: string) {
    this.local = new Area(join(privateDir, 'neighborhood'));
    this.shared = new Area(sharedDirectory(sharedDir));
    const a = resolve(privateDir).toLowerCase() + sep;
    const b = this.shared.root.toLowerCase() + sep;
    if (a.startsWith(b) || b.startsWith(a)) throw new Error('私有区与共享目录不能重叠');
    for (const key of ['keys', 'budgets', 'cursors', 'ledger', 'rooms', 'outbox', 'outbox/pending']) this.local.directory(key);
    for (const key of ['discovery', 'channels', 'pairing']) this.shared.directory(key);
    const saved = this.local.read<PeerIdentity | null>('identity.json', null);
    this.defaultName = publicName(Array.from(displayName.trim()).slice(0, 32).join('') || '邻居');
    this.profile = this.normalize(this.local.read('profile.json', {}));
    this.identity = {
      version: 1, peerId: saved ? uuid(saved.peerId) : randomUUID(), bootId: randomUUID(),
      displayName: this.profile.displayName || this.defaultName,
    };
    this.local.write('identity.json', this.identity);
  }

  get ownerName() {
    return this.profile.ownerName || '主人';
  }

  private normalize(input: Partial<NeighborhoodProfile>) {
    const field = (value: unknown, max: number) =>
      value === undefined || (typeof value === 'string' && !value.trim()) ? undefined : publicName(value, max);
    return { displayName: field(input.displayName, 32), ownerName: field(input.ownerName, 24) };
  }

  updateProfile(patch: Partial<NeighborhoodProfile>): NeighborhoodProfile {
    this.assertUnique();
    const next = this.normalize({ ...this.profile, ...patch });
    this.local.write('profile.json', next);
    this.profile = next;
    this.identity.displayName = next.displayName || this.defaultName;
    this.local.write('identity.json', this.identity);
    return { displayName: this.identity.displayName, ownerName: this.ownerName };
  }

  announce(port: number) {
    const { peerId, bootId } = this.identity;
    this.shared.write('discovery/' + peerId + '/' + bootId + '.json', {
      peerId, bootId, version: 1, host: '127.0.0.1', port, expiresAt: Date.now() + 45_000,
    });
  }

  discover(id: string) {
    const dir = 'discovery/' + uuid(id);
    const entries: Array<{ bootId: string; port: number }> = [];
    for (const file of this.shared.list(dir)) {
      if (!file.endsWith('.json')) continue;
      try {
        const row = this.shared.read<{
          peerId: string; bootId: string; version: number; host: string; expiresAt: number; port: number;
        } | null>(dir + '/' + file, null);
        if (row?.peerId === id && row.version === 1 && row.host === '127.0.0.1'
          && row.expiresAt > Date.now() && row.expiresAt <= Date.now() + 45_000
          && Number.isInteger(row.port) && row.port > 0 && row.port <= 65535 && file === uuid(row.bootId) + '.json') {
          entries.push({ bootId: row.bootId, port: row.port });
        }
      } catch {
        // 其他进程可能刚撤回公告，忽略无效发现记录。
      }
    }
    return entries;
  }

  assertUnique() {
    const { peerId, bootId } = this.identity;
    if (this.discover(peerId).some(item => item.bootId !== bootId)) {
      throw new Error('检测到相同 peerId，请为复制的实例重新生成身份');
    }
  }

  async clearDeadAnnouncements(refused: (port: number) => Promise<boolean>) {
    const { peerId, bootId } = this.identity;
    for (const old of this.discover(peerId)) {
      if (old.bootId === bootId || !await refused(old.port)) continue;
      const same = this.discover(peerId).some(row => row.bootId === old.bootId && row.port === old.port);
      if (same) this.shared.remove('discovery/' + peerId + '/' + old.bootId + '.json');
    }
  }

  withdraw() {
    const { peerId, bootId } = this.identity;
    this.shared.remove('discovery/' + peerId + '/' + bootId + '.json');
  }
}
