import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import {
  createSnapshotBackup,
  deleteSnapshotBackup,
  exportAssetBundle,
  importAssetBundle,
  listSnapshotBackups,
  restoreSnapshotBackup,
  updateSnapshotBackup,
} from '../src/backup.ts';
import { collectRoomPoseLabels, collectRoomSpotLabels } from '../src/room/service.ts';
import { companionDefaults } from '../src/config.ts';
import { createRoomSpace, readRoomState, saveRoomAsset } from '../src/room/store.ts';
import { writeLoraCatalog } from '../src/studio/comfy-lora-meta.ts';
import {
  readImggenSettings,
  readImggenSecrets,
  saveGalleryImage,
  saveProfileApiKey,
  writeImggenSettings,
} from '../src/studio/imggen-store.ts';
import { addStudioEntryImage, scanStudioLibrary, upsertStudioEntry } from '../src/studio/library.ts';
import { readStudioPresets, writeStudioPresets } from '../src/studio/presets.ts';
import { addCustomRef, readCustomRefs } from '../src/studio/ref-library.ts';
import { CompanionWorld } from '../src/world.ts';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

const PNG_DATA_URL = `data:image/png;base64,${PNG.toString('base64')}`;

function makeTemp(t: TestContext, prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('资产包导出包含 6 模块与图片且严格剥离密钥，支持 merge 与 overwrite 导入', (t) => {
  const srcDir = makeTemp(t, 'cw-bundle-src-');
  const dstDir = makeTemp(t, 'cw-bundle-dst-');

  // 准备源实例资产（含云端 API Key 与自定义 Header 中的 token）
  writeImggenSettings(srcDir, {
    activeProfileId: 'p-comfy',
    profiles: [
      {
        id: 'p-comfy',
        name: 'Krea2 本地',
        backend: 'comfyui',
        comfyUrl: 'http://127.0.0.1:8188',
        comfyArch: 'krea2',
        extraHeaders: JSON.stringify({ Authorization: 'Bearer TOP_SECRET_HDR', 'X-Safe': 'ok' }),
      },
    ],
    stylePresets: [{ id: 'st-ink', name: '东方水墨', promptHint: 'ink wash' }],
  });
  saveProfileApiKey(srcDir, 'p-comfy', 'sk-SUPER-SECRET-API-KEY-999');
  writeStudioPresets(srcDir, {
    ...readStudioPresets(srcDir),
    situations: [{ id: 'sit-sunset', label: '海边夕阳', text: 'seaside sunset' }],
  });
  writeLoraCatalog(srcDir, { 'ink.safetensors': { trigger: 'ink_style', note: '水墨画风' } });

  const entry = upsertStudioEntry(srcDir, { category: 'outfits', id: 'maid-blue', name: '深蓝女仆装', desc: '蓝紫长裙' });
  assert.equal(entry.id, 'maid-blue');
  const imgRes = addStudioEntryImage(srcDir, 'outfits', 'maid-blue', { dataUrl: PNG_DATA_URL, setAsCover: true });
  assert.ok(imgRes.filename);

  const ref = addCustomRef(srcDir, {
    title: '撑伞侧身',
    purpose: 'pose',
    desc: '单手撑伞回眸',
    bytes: PNG,
  });
  assert.ok(ref.id);

  const assetRes = saveRoomAsset(srcDir, PNG_DATA_URL, 'bg');
  assert.ok(assetRes.filename);
  createRoomSpace(srcDir, { name: '海景书房', layoutPreset: 'living', keywords: ['书房'] });

  // 执行导出并验证绝对不泄露任何密钥
  const bundle = exportAssetBundle(srcDir, [
    'imggen_profiles', 'style_presets', 'prompt_vocab', 'wardrobe_library', 'custom_refs', 'room_layout',
  ]);
  const rawText = JSON.stringify(bundle);
  assert.equal(bundle.kind, 'zhaomuwen-asset-bundle');
  assert.equal(bundle.version, 1);
  assert.ok(!rawText.includes('sk-SUPER-SECRET-API-KEY-999'), '绝不能导出 API Key');
  assert.ok(!rawText.includes('TOP_SECRET_HDR'), '绝不能导出 Authorization 请求头');
  assert.equal(bundle.data.wardrobe_library?.[0]?.files.length, 1);
  assert.equal(bundle.data.custom_refs?.files.length, 1);

  // 目标实例预置自己的密钥与同 ID 画风，验证 merge 不覆盖且保留目标机密钥
  writeImggenSettings(dstDir, {
    profiles: [],
    stylePresets: [{ id: 'st-ink', name: '东方水墨', promptHint: 'old local hint' }],
  });
  saveProfileApiKey(dstDir, 'dst-only', 'sk-DST-PRIVATE-KEY');

  const mergeRes = importAssetBundle(dstDir, bundle, 'merge');
  assert.equal(mergeRes.ok, true);
  assert.equal(mergeRes.mode, 'merge');
  assert.ok(mergeRes.backupId.startsWith('backup-'));
  assert.equal(mergeRes.summary.imggen_profiles?.added, 1);
  assert.equal(mergeRes.summary.style_presets?.skipped, 1);
  assert.equal(mergeRes.summary.wardrobe_library?.added, 1);
  assert.equal(mergeRes.summary.custom_refs?.added, 1);
  assert.equal(mergeRes.summary.room_layout?.added, 1);

  assert.equal(readImggenSettings(dstDir).stylePresets[0].promptHint, 'old local hint');
  assert.equal(readImggenSecrets(dstDir).profileKeys['dst-only'], 'sk-DST-PRIVATE-KEY');
  assert.equal(scanStudioLibrary(dstDir).byCategory.outfits.length, 1);
  assert.equal(readCustomRefs(dstDir).length, 1);
  assert.equal(readRoomState(dstDir).extraRooms?.length, 1);

  // overwrite 模式应覆盖同 ID 画风，且仍然保留目标机密钥
  const overRes = importAssetBundle(dstDir, bundle, 'overwrite');
  assert.equal(overRes.summary.style_presets?.updated, 1);
  assert.equal(readImggenSettings(dstDir).stylePresets[0].promptHint, 'ink wash');
  assert.equal(readImggenSecrets(dstDir).profileKeys['dst-only'], 'sk-DST-PRIVATE-KEY');
});

test('整库快照备份排除相册原图、拒绝非法 ID、可还原旧数据，且 settings 面板 RPC 全通', async (t) => {
  const dir = makeTemp(t, 'cw-backup-snap-');
  const world = new CompanionWorld({
    id: 'chaomuwen-xishuwen',
    cfg: { ...companionDefaults(), enabled: true, builtinImggenEnabled: true },
    timezone: 'Asia/Shanghai',
    dataDir: dir,
    botDir: dir,
  } as never);
  const dataDir = join(dir, 'private-companion');
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(join(dataDir, 'custom-note.json'), JSON.stringify({ v: 1 }), 'utf8');
  saveGalleryImage(dataDir, PNG, 'png', {
    profileId: 'p', profileName: '测试', backend: 'cloud', model: 'm',
    prompt: '大图', composedPrompt: '大图', characters: [], outfits: [], scene: '', props: [],
    keywords: {}, refCount: 0, source: 'panel',
  });

  const snap = createSnapshotBackup(dataDir, '改动前');
  assert.ok(snap.filesCount >= 1);
  assert.equal(existsSync(join(dataDir, 'backups', snap.id, 'studio', 'gallery')), false, '快照不应拷贝超大相册目录');

  // 篡改文件后还原
  writeFileSync(join(dataDir, 'custom-note.json'), JSON.stringify({ v: 2 }), 'utf8');
  assert.throws(() => restoreSnapshotBackup(dataDir, '../etc'), /非法备份 ID/);
  const restored = restoreSnapshotBackup(dataDir, snap.id);
  assert.equal(restored.ok, true);
  assert.deepEqual(JSON.parse(readFileSync(join(dataDir, 'custom-note.json'), 'utf8')), { v: 1 });
  assert.ok(listSnapshotBackups(dataDir).some((b) => b.id === snap.id));

  // 通过 settings 面板 invoke 全部 5 个备份/迁移 RPC
  const invoke = world.webUi().invoke!;
  const created = await invoke('settings', 'backup_create', [{ label: '设置页手动备份' }]) as {
    ok: boolean; backup: { id: string }; backups: Array<{ id: string }>;
  };
  assert.equal(created.ok, true);
  const listed = await invoke('settings', 'backup_list', []) as { backups: Array<{ id: string }> };
  assert.ok(listed.backups.some((b) => b.id === created.backup.id));
  const exported = await invoke('settings', 'asset_bundle_export', [{ modules: ['prompt_vocab'] }]) as {
    ok: boolean; bundle: unknown;
  };
  assert.equal(exported.ok, true);
  const imported = await invoke('settings', 'asset_bundle_import', [{ bundle: exported.bundle, mode: 'merge' }]) as {
    ok: boolean;
  };
  assert.equal(imported.ok, true);
  const restoredRpc = await invoke('settings', 'backup_restore', [{ id: created.backup.id }]) as { ok: boolean };
  assert.equal(restoredRpc.ok, true);
});

test('快照保险箱：未锁定上限 20 份、锁定豁免清理与禁删、改备注、恢复前自动兜底及点位姿势中文化', async (t) => {
  const dir = makeTemp(t, 'cw-backup-vault-');
  const world = new CompanionWorld({
    id: 'chaomuwen-xishuwen',
    cfg: { ...companionDefaults(), enabled: true, builtinRoomEnabled: true },
    timezone: 'Asia/Shanghai',
    dataDir: dir,
    botDir: dir,
  } as never);
  const dataDir = join(dir, 'private-companion');
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(join(dataDir, 'note.json'), JSON.stringify({ step: 0 }), 'utf8');

  // 先创建 1 份锁定里程碑快照，再连续创建 22 份未锁定快照。
  const pinned = createSnapshotBackup(dataDir, '里程碑底版', { locked: true });
  for (let i = 1; i <= 22; i += 1) {
    createSnapshotBackup(dataDir, `普通-${i}`);
  }
  const all = listSnapshotBackups(dataDir);
  assert.equal(all.filter((b) => b.locked).length, 1);
  assert.equal(all.filter((b) => !b.locked).length, 20);
  assert.ok(all.some((b) => b.id === pinned.id), '锁定快照永不被自动滚动顶掉');

  // 锁定态禁止删除，改备注正常，解锁后可删除。
  assert.throws(() => deleteSnapshotBackup(dataDir, pinned.id), /已锁定/);
  const renamed = updateSnapshotBackup(dataDir, pinned.id, { label: 'v0.7.0 稳定底版' });
  assert.equal(renamed.label, 'v0.7.0 稳定底版');
  assert.equal(renamed.locked, true);

  // 通过 settings 面板 RPC 验收改备注、解锁、删除与恢复前自动兜底快照。
  const invoke = world.webUi().invoke!;
  writeFileSync(join(dataDir, 'note.json'), JSON.stringify({ step: 99 }), 'utf8');
  const restored = await invoke('settings', 'backup_restore', [{
    id: pinned.id,
    autoBackupBeforeRestore: true,
  }]) as { ok: boolean; preRestoreBackupId?: string; backups: Array<{ id: string }> };
  assert.equal(restored.ok, true);
  assert.ok(restored.preRestoreBackupId, '应自动留存恢复前兜底快照');
  assert.deepEqual(JSON.parse(readFileSync(join(dataDir, 'note.json'), 'utf8')), { step: 0 });
  assert.deepEqual(
    JSON.parse(readFileSync(join(dataDir, 'backups', restored.preRestoreBackupId!, 'note.json'), 'utf8')),
    { step: 99 },
  );

  const unlocked = await invoke('settings', 'backup_update', [{ id: pinned.id, locked: false }]) as {
    ok: boolean; backup: { locked?: boolean };
  };
  assert.equal(unlocked.ok, true);
  assert.equal(Boolean(unlocked.backup.locked), false);
  const deleted = await invoke('settings', 'backup_delete', [{ id: pinned.id }]) as {
    ok: boolean; backups: Array<{ id: string }>;
  };
  assert.equal(deleted.ok, true);
  assert.equal(deleted.backups.some((b) => b.id === pinned.id), false);

  // 点位与姿势中文字典覆盖 3D 客厅与日常姿势。
  const spots = collectRoomSpotLabels(readRoomState(dataDir));
  assert.equal(spots.dining, '餐桌旁');
  assert.equal(spots['spot-dining'], '餐桌旁');
  assert.equal(spots.kitchen, '小灶台旁');
  assert.equal(spots.kotatsu, '暖被炉边');
  const poses = collectRoomPoseLabels(dataDir);
  assert.equal(poses.eating, '用餐');
  assert.equal(poses.reading, '看书');
  assert.equal(poses.sit, '坐姿 / 专注');
});

test('满 20 份未锁定快照时恢复最旧快照并自动兜底，不会提前误删恢复目标', (t) => {
  const dir = makeTemp(t, 'cw-backup-oldest-');
  const dataDir = join(dir, 'private-companion');
  mkdirSync(dataDir, { recursive: true });
  let oldestId = '';
  for (let i = 1; i <= 20; i += 1) {
    writeFileSync(join(dataDir, 'note.json'), JSON.stringify({ step: i }), 'utf8');
    const snap = createSnapshotBackup(dataDir, `快照-${i}`);
    if (i === 1) oldestId = snap.id;
  }
  writeFileSync(join(dataDir, 'note.json'), JSON.stringify({ step: 999 }), 'utf8');
  const restored = restoreSnapshotBackup(dataDir, oldestId, { autoBackupBeforeRestore: true });
  assert.equal(restored.ok, true);
  assert.ok(restored.preRestoreBackupId, '应成功创建恢复前兜底快照');
  assert.deepEqual(JSON.parse(readFileSync(join(dataDir, 'note.json'), 'utf8')), { step: 1 });
  assert.deepEqual(
    JSON.parse(readFileSync(join(dataDir, 'backups', restored.preRestoreBackupId!, 'note.json'), 'utf8')),
    { step: 999 },
  );
  const after = listSnapshotBackups(dataDir);
  assert.equal(after.filter((b) => !b.locked).length, 20);
  assert.ok(after.some((b) => b.id === restored.preRestoreBackupId));
});
