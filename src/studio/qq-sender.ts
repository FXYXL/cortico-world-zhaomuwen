/**
 * 可选 QQ 发图通道：
 * - off：仅存本地工坊相册，不碰 QQ；
 * - mirror：把图片复制到 QQ 插件图片目录，返回 `[图片:文件名]` 标记由猫猫按需配文字发出；
 * - onebot：直连 SnowLuma / NapCat 的 OneBot v11 HTTP 接口发图（支持自动发现端口与 token）。
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { StudioQqConfig } from './imggen-types.ts';

export interface QqTarget {
  kind: 'private' | 'group';
  id: string;
}

export function parseQqTarget(raw: string): QqTarget | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const m = /^(private|group)\s*[:：]\s*(\d{4,15})$/i.exec(s);
  if (m) return { kind: m[1].toLowerCase() as 'private' | 'group', id: m[2] };
  if (/^\d{4,15}$/.test(s)) return { kind: 'private', id: s };
  return null;
}

export function describeQqTarget(t: QqTarget): string {
  return t.kind === 'private' ? `QQ 私聊 ${t.id}` : `QQ 群 ${t.id}`;
}

/** 尝试从 SnowLuma 配置目录读取最新 onebot_<QQ>.json 的 HTTP 端口与 accessToken。 */
export function discoverSnowlumaConfig(dir: string): { url: string; token: string } | null {
  try {
    const d = String(dir ?? '').trim();
    if (!d || !existsSync(d)) return null;
    const files = readdirSync(d)
      .filter((f) => /^onebot_\d+\.json$/.test(f))
      .map((f) => ({ f, mtime: statSync(join(d, f)).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime);
    if (!files.length) return null;
    const raw = JSON.parse(readFileSync(join(d, files[0].f), 'utf8')) as {
      networks?: { httpServers?: Record<string, unknown> };
    };
    const servers = raw?.networks?.httpServers ?? {};
    const first = Object.values(servers).find(
      (v) => v && typeof v === 'object' && Number((v as { port?: unknown }).port) > 0,
    ) as { host?: unknown; port?: unknown; accessToken?: unknown } | undefined;
    if (!first) return null;
    const port = Number(first.port);
    if (!Number.isFinite(port) || port <= 0) return null;
    const host = String(first.host || '127.0.0.1');
    return {
      url: `http://${host}:${port}`,
      token: String(first.accessToken || ''),
    };
  } catch {
    return null;
  }
}

function resolveOnebotEndpoint(qq: StudioQqConfig, savedToken: string): { url: string; token: string } {
  if (qq.autoDiscoverSnowluma && qq.snowlumaConfigDir.trim()) {
    const found = discoverSnowlumaConfig(qq.snowlumaConfigDir);
    if (found) return found;
  }
  return {
    url: (qq.onebotUrl || 'http://127.0.0.1:3000').replace(/\/+$/, ''),
    token: savedToken.trim() || String(process.env.SNOWLUMA_HTTP_TOKEN ?? '').trim(),
  };
}

async function callOnebot(
  url: string,
  token: string,
  action: string,
  body: unknown,
  timeoutMs = 20_000,
): Promise<{ ok: boolean; detail: string; data?: unknown }> {
  const endpoint = `${url.replace(/\/+$/, '')}/${action}`;
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const e = err as Error;
    const why = e?.name === 'TimeoutError' ? '协议端响应超时' : String(e?.message ?? err);
    return { ok: false, detail: `连不上 OneBot 协议端（${endpoint}）：${why}` };
  }
  const text = await res.text();
  let json: { status?: string; retcode?: number; message?: string; wording?: string; data?: unknown } | null = null;
  try {
    json = JSON.parse(text);
  } catch {
    // 忽略非 JSON
  }
  if (!res.ok) return { ok: false, detail: `协议端返回 HTTP ${res.status}：${text.slice(0, 180)}` };
  if (!json) return { ok: false, detail: `协议端返回非 JSON：${text.slice(0, 180)}` };
  if (json.status === 'ok' || json.retcode === 0) return { ok: true, detail: 'ok', data: json.data };
  const why = json.wording || json.message || text.slice(0, 180);
  return { ok: false, detail: `协议端拒绝请求（retcode=${json.retcode ?? '?'}）：${why}` };
}

/** 测试 OneBot 协议端连通性。 */
export async function testOnebotConnection(
  qq: StudioQqConfig,
  savedToken: string,
): Promise<{ ok: boolean; detail: string }> {
  const ep = resolveOnebotEndpoint(qq, savedToken);
  const res = await callOnebot(ep.url, ep.token, 'get_login_info', {}, 8_000);
  if (!res.ok) return { ok: false, detail: res.detail };
  const d = res.data as { user_id?: number; nickname?: string } | undefined;
  const who = [d?.nickname, d?.user_id ? `(${d.user_id})` : ''].filter(Boolean).join(' ');
  return { ok: true, detail: `协议端在线：${who || ep.url}` };
}

/** 按配置将图片发往 QQ（mirror 复制目录 / onebot 直发）。 */
export async function deliverImagesToQq(input: {
  qq: StudioQqConfig;
  onebotToken: string;
  targetRaw?: string;
  caption?: string;
  images: ReadonlyArray<{ bytes: Buffer; filePath: string }>;
}): Promise<{ ok: boolean; note: string; mirrorTags?: string[] }> {
  const { qq, images } = input;
  if (qq.mode === 'off' || images.length === 0) {
    return { ok: true, note: '' };
  }

  if (qq.mode === 'mirror') {
    const dir = String(qq.qqImageDir ?? '').trim();
    if (!dir) {
      return { ok: false, note: 'QQ 镜像模式尚未填写 QQ 图片目录，已仅存本地相册。' };
    }
    try {
      mkdirSync(dir, { recursive: true });
      const tags: string[] = [];
      for (const img of images) {
        const fname = basename(img.filePath);
        const dst = join(dir, fname);
        if (!existsSync(dst)) copyFileSync(img.filePath, dst);
        tags.push(`[图片:${fname}]`);
      }
      return {
        ok: true,
        mirrorTags: tags,
        note: `已同步到 QQ 图片目录，可在回复里附带 ${tags.join(' ')}`,
      };
    } catch (err) {
      return { ok: false, note: `同步 QQ 图片目录失败：${err instanceof Error ? err.message : String(err)}` };
    }
  }

  // onebot HTTP 直发
  const target = parseQqTarget(input.targetRaw || qq.defaultTarget);
  if (!target) {
    return { ok: false, note: '未指定合法 QQ 发送目标（格式：private:QQ号 或 group:群号），已仅存本地相册。' };
  }
  const ep = resolveOnebotEndpoint(qq, input.onebotToken);
  const segments: Array<Record<string, unknown>> = images.map((img) => {
    if (img.filePath && existsSync(img.filePath)) {
      return { type: 'image', data: { file: `file:///${img.filePath.replace(/\\/g, '/')}` } };
    }
    return { type: 'image', data: { file: `base64://${img.bytes.toString('base64')}` } };
  });
  const cap = String(input.caption ?? '').trim();
  if (cap) segments.push({ type: 'text', data: { text: cap } });

  const action = target.kind === 'private' ? 'send_private_msg' : 'send_group_msg';
  const body = target.kind === 'private'
    ? { user_id: Number(target.id), message: segments }
    : { group_id: Number(target.id), message: segments };

  const res = await callOnebot(ep.url, ep.token, action, body, 120_000);
  if (!res.ok) return { ok: false, note: `QQ 发送失败：${res.detail}` };
  return { ok: true, note: `已发送到 ${describeQqTarget(target)}` };
}
