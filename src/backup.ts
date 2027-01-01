import {
  copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { join, relative, sep } from 'node:path';
import type {
  AssetBundleFile, AssetBundleImportResult, AssetBundleMode, AssetBundleModule, AssetBundlePayload, BackupSnapshotInfo,
} from './backup-types.ts';
import {
  applySpacePatch, listRoomSpaces, MAX_TOTAL_ROOMS, normalizeRoomState, readRoomState, roomAssetsDir, roomStatePath, writeRoomState,
} from './room/store.ts';
import { isIso } from './room/diorama.ts';
import type { RoomSpace } from './room/types.ts';
import { exportDiningCustom, importDiningCustom } from './dining/portable.ts';
import { portableOutingPlaces, readOutingPlacesFile, writeOutingPlacesFile } from './outing/store.ts';
import { writeJsonAtomic } from './store.ts';
import { readLoraCatalog, studioLoraCatalogPath, writeLoraCatalog, type StudioLoraCatalog } from './studio/comfy-lora-meta.ts';
import { readImggenSettings, studioSettingsPath, writeImggenSettings } from './studio/imggen-store.ts';
import { PRESET_GROUPS, type StudioProfile } from './studio/imggen-types.ts';
import { isValidLibraryCategory, scanStudioLibrary, sniffStudioImage, studioLibraryRoot } from './studio/library.ts';
import { readStudioPresets, studioPresetsPath, writeStudioPresets } from './studio/presets.ts';
import { readCustomRefs, studioRefsDir, studioRefsIndexPath } from './studio/ref-library.ts';
import { STUDIO_LIBRARY_CATEGORIES } from './studio/types.ts';

export type * from './backup-types.ts';

const BACKUP_ID = /^backup-[a-zA-Z0-9_-]+$/;
const META = 'backup-meta.json';
const MAX_UNLOCKED_BACKUPS = 20;
const MODULES: AssetBundleModule[] = [
  'imggen_profiles', 'style_presets', 'prompt_vocab', 'wardrobe_library', 'custom_refs', 'room_layout', 'outing_places', 'dining_custom',
];
const LIBRARY_LIMIT = 8 * 1024 * 1024;

function safeName(name: string): string {
  if (typeof name !== 'string' || !name || name !== name.trim() || name.startsWith('.') || name.endsWith('.')
    || /[\\/:*?"<>|\x00-\x1f]/.test(name) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name)
    || /^(imggen|nearby)-secrets\.json(?:\.tmp-.*)?$/i.test(name)) {
    throw new Error('非法资产文件名或条目 ID');
  }
  return name;
}

// 单段名之外还要检查已有的目录链接、文件链接，避免读写落到其他位置。
function checked(root: string, path: string): string {
  let current = root;
  for (const part of relative(root, path).split(sep)) {
    if (part === '..') throw new Error('非法路径');
    current = join(current, part);
    const stat = lstatSync(current, { throwIfNoEntry: false });
    if (stat?.isSymbolicLink() || (stat?.isFile() && stat.nlink > 1)) {
      throw new Error('禁止通过链接访问数据文件');
    }
  }
  return path;
}

function checkJson(root: string, path: string): void {
  checked(root, path);
  checked(root, `${path}.tmp-${process.pid}`);
}

function copyTree(source: string, target: string, restoring = false) {
  let filesCount = 0;
  let totalBytes = 0;
  function visit(from: string, to: string) {
    mkdirSync(to, { recursive: true });
    for (const entry of readdirSync(from, { withFileTypes: true })) {
      const src = join(from, entry.name);
      const rel = relative(source, src).split(sep).join('/').toLowerCase();
      // 跳过原子写盘过程中可能残留的临时文件。
      if (entry.name.includes('.tmp-')) continue;
      if (rel === 'neighborhood') continue;
      if (rel === META || rel === 'backups' || rel === 'studio/.thumbs' || rel === 'studio/gallery') continue;
      const dst = checked(to, join(to, entry.name));
      if (entry.isDirectory()) {
        visit(src, dst);
      } else if (entry.isFile()) {
        // 邻里账本不随快照回退，恢复旧快照时也须保留配套的当前库存及操作标识。
        if (restoring && rel === 'dining/pantry.json'
          && existsSync(checked(target, join(target, 'neighborhood', 'fridge', 'ledger.json')))) {
          const current = existsSync(dst) ? JSON.parse(readFileSync(dst, 'utf8')) : { items: [] };
          const saved = JSON.parse(readFileSync(src, 'utf8'));
          writeJsonAtomic(dst, { ...saved, items: current.items, inventoryOperationId: current.inventoryOperationId });
        } else copyFileSync(src, dst);
        filesCount++;
        totalBytes += lstatSync(dst).size;
      }
    }
  }
  visit(source, target);
  return { filesCount, totalBytes };
}

export function listSnapshotBackups(dataDir: string): BackupSnapshotInfo[] {
  const root = checked(dataDir, join(dataDir, 'backups'));
  if (!existsSync(root)) return [];
  const result: BackupSnapshotInfo[] = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || !BACKUP_ID.test(entry.name)) continue;
    try {
      const meta = JSON.parse(readFileSync(checked(root, join(root, entry.name, META)), 'utf8'));
      const { id, createdAt, label, locked, filesCount, totalBytes } = meta;
      if (id !== entry.name || typeof createdAt !== 'string' || !Number.isFinite(Date.parse(createdAt))
        || !Number.isSafeInteger(filesCount) || filesCount < 0 || !Number.isSafeInteger(totalBytes) || totalBytes < 0
        || (label !== undefined && typeof label !== 'string')
        || (locked !== undefined && typeof locked !== 'boolean')) continue;
      result.push({
        id,
        createdAt,
        ...(label ? { label } : {}),
        ...(locked ? { locked: true } : {}),
        filesCount,
        totalBytes,
      });
    } catch {
      // 忽略未完成或元数据损坏的快照。
    }
  }
  return result.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

function pruneUnlockedBackups(dataDir: string, protectIds: ReadonlySet<string> = new Set()) {
  const root = checked(dataDir, join(dataDir, 'backups'));
  const unlocked = listSnapshotBackups(dataDir).filter((item) => !item.locked && !protectIds.has(item.id));
  const keepCount = Math.max(0, MAX_UNLOCKED_BACKUPS - protectIds.size);
  for (const old of unlocked.slice(keepCount)) {
    rmSync(checked(root, join(root, old.id)), { recursive: true });
  }
}

export function createSnapshotBackup(
  dataDir: string,
  label?: string,
  options?: { locked?: boolean; protectIds?: string[] },
): BackupSnapshotInfo {
  const root = checked(dataDir, join(dataDir, 'backups'));
  mkdirSync(root, { recursive: true });
  const previous = listSnapshotBackups(dataDir);
  const createdAt = new Date(Math.max(Date.now(), previous.length ? Date.parse(previous[0].createdAt) + 1 : 0)).toISOString();
  const stamp = createdAt.slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
  const suffix = Math.floor(Math.random() * 36 ** 4).toString(36).padStart(4, '0');
  const id = `backup-${stamp}-${suffix}`;
  const dir = join(root, id);
  mkdirSync(dir, { mode: 0o700 });
  const cleanLabel = typeof label === 'string' ? label.trim().slice(0, 80) : '';
  const locked = options?.locked === true;
  const protect = new Set((options?.protectIds ?? []).filter((item) => typeof item === 'string' && BACKUP_ID.test(item)));
  try {
    const info: BackupSnapshotInfo = {
      id,
      createdAt,
      ...(cleanLabel ? { label: cleanLabel } : {}),
      ...(locked ? { locked: true } : {}),
      ...copyTree(dataDir, dir),
    };
    writeJsonAtomic(join(dir, META), info);
    // 仅对未锁定且未受保护的快照执行 20 份滚动清理，已锁定或正在恢复的目标快照豁免。
    const unlockedPrevious = previous.filter((item) => !item.locked && !protect.has(item.id));
    const keepOldUnlocked = locked ? MAX_UNLOCKED_BACKUPS : MAX_UNLOCKED_BACKUPS - 1;
    for (const old of unlockedPrevious.slice(keepOldUnlocked)) {
      rmSync(checked(root, join(root, old.id)), { recursive: true });
    }
    return info;
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
}

export function updateSnapshotBackup(
  dataDir: string,
  backupId: string,
  patch: { label?: string; locked?: boolean },
): BackupSnapshotInfo {
  if (typeof backupId !== 'string' || !BACKUP_ID.test(backupId)) throw new Error('非法备份 ID');
  const existing = listSnapshotBackups(dataDir).find((item) => item.id === backupId);
  if (!existing) throw new Error('备份不存在或已损坏');
  const metaPath = checked(dataDir, join(dataDir, 'backups', backupId, META));
  const nextLabel = patch.label !== undefined ? String(patch.label).trim().slice(0, 80) : (existing.label ?? '');
  const nextLocked = patch.locked !== undefined ? Boolean(patch.locked) : Boolean(existing.locked);
  const updated: BackupSnapshotInfo = {
    id: existing.id,
    createdAt: existing.createdAt,
    ...(nextLabel ? { label: nextLabel } : {}),
    ...(nextLocked ? { locked: true } : {}),
    filesCount: existing.filesCount,
    totalBytes: existing.totalBytes,
  };
  writeJsonAtomic(metaPath, updated);
  return updated;
}

export function deleteSnapshotBackup(dataDir: string, backupId: string): { ok: true; id: string } {
  if (typeof backupId !== 'string' || !BACKUP_ID.test(backupId)) throw new Error('非法备份 ID');
  const existing = listSnapshotBackups(dataDir).find((item) => item.id === backupId);
  if (!existing) throw new Error('备份不存在或已损坏');
  if (existing.locked) throw new Error('该快照已锁定，请先解锁后再删除');
  const dir = checked(dataDir, join(dataDir, 'backups', backupId));
  rmSync(dir, { recursive: true });
  return { ok: true as const, id: backupId };
}

export function restoreSnapshotBackup(
  dataDir: string,
  backupId: string,
  options?: { autoBackupBeforeRestore?: boolean },
) {
  if (typeof backupId !== 'string' || !BACKUP_ID.test(backupId)) throw new Error('非法备份 ID');
  if (!listSnapshotBackups(dataDir).some((item) => item.id === backupId)) throw new Error('备份不存在或已损坏');
  let preRestoreBackupId: string | undefined;
  if (options?.autoBackupBeforeRestore === true) {
    // 创建恢复前兜底快照时临时保护当前恢复目标，防止满 20 份未锁定时先误删最旧目标。
    preRestoreBackupId = createSnapshotBackup(dataDir, `恢复前自动兜底（目标 ${backupId.slice(-11)}）`, {
      protectIds: [backupId],
    }).id;
  }
  const dir = checked(dataDir, join(dataDir, 'backups', backupId));
  const restoredFiles = copyTree(dir, dataDir, true).filesCount;
  if (preRestoreBackupId) {
    // 恢复成功后再按上限温和修剪未锁定旧快照，确保兜底快照完整保留。
    pruneUnlockedBackups(dataDir, new Set([preRestoreBackupId]));
  }
  return {
    ok: true as const,
    id: backupId,
    restoredFiles,
    ...(preRestoreBackupId ? { preRestoreBackupId } : {}),
  };
}

type BundleData = AssetBundlePayload['data'];
// 词表存储只识别 PRESET_GROUPS，触发词由独立的 LoRA 词典维护。
type BundleVocab = NonNullable<BundleData['prompt_vocab']> & { loraTriggers?: StudioLoraCatalog };
type LibraryEntry = NonNullable<BundleData['wardrobe_library']>[number]['entry'];
type Counts = { added: number; updated: number; skipped: number };

function librarySnapshot(dataDir: string) {
  // 扫描器会自行创建分类目录、读取 entry.json 并枚举 chibi，先检查这些路径。
  for (const category of STUDIO_LIBRARY_CATEGORIES) {
    const base = checked(dataDir, join(studioLibraryRoot(dataDir), category));
    if (!existsSync(base)) continue;
    for (const item of readdirSync(base, { withFileTypes: true })) {
      if (item.name.startsWith('.')) continue;
      const dir = checked(dataDir, join(base, safeName(item.name)));
      if (!item.isDirectory()) continue;
      checked(dataDir, join(dir, 'entry.json'));
      if (category === 'characters') checked(dataDir, join(dir, 'chibi'));
    }
  }
  return scanStudioLibrary(dataDir).byCategory;
}

function chibiNames(entry: LibraryEntry): string[] {
  return [...Object.values(entry.chibiSprites ?? {}), ...(entry.chibiRef ? [entry.chibiRef] : [])];
}

function roomImageNames(rooms: RoomSpace[]): Set<string> {
  const names = new Set<string>();
  for (const room of rooms) {
    safeName(room.id);
    const { dayAsset, nightAsset } = room.background;
    if (dayAsset) names.add(safeName(dayAsset));
    if (nightAsset) names.add(safeName(nightAsset));
    for (const { image } of room.objects) {
      if (image?.kind === 'room_asset') names.add(safeName(image.ref));
    }
  }
  return names;
}

function imagePath(dataDir: string, dir: string, filename: string): string {
  const path = checked(dataDir, join(dir, safeName(filename)));
  if (!/\.(png|jpe?g|webp|gif)$/i.test(filename)) throw new Error('非法资产图片文件名');
  return path;
}

function exportImages(dataDir: string, dir: string, names: Iterable<string>, limit = Infinity): AssetBundleFile[] {
  const files: AssetBundleFile[] = [];
  for (const filename of new Set(names)) {
    const path = imagePath(dataDir, dir, filename);
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat?.isFile() || stat.size > limit) continue;
    const bytes = readFileSync(path);
    if (sniffStudioImage(bytes)) files.push({ filename, base64: bytes.toString('base64') });
  }
  return files;
}

function portableProfile(profile: StudioProfile): StudioProfile {
  // 设置读取器已按白名单提取档案字段。自定义请求头和请求体中也可能有手填的凭据。
  const sensitive = /(?:authorization|cookie|(?:api|amap)[-_]?key|secret|token|password|credential|^key$)/i;
  function stripCredentials(raw: string) {
    if (!sensitive.test(raw)) return raw;
    try {
      return JSON.stringify(JSON.parse(raw), (key, value) => sensitive.test(key) ? undefined : value);
    } catch {
      return '';
    }
  }
  return { ...profile, extraHeaders: stripCredentials(profile.extraHeaders), extraBody: stripCredentials(profile.extraBody) };
}

export function exportAssetBundle(dataDir: string, rawModules: AssetBundleModule[]): AssetBundlePayload {
  const modules = MODULES.filter((key) => Array.isArray(rawModules) && rawModules.includes(key));
  if (!modules.length) throw new Error('请至少选择一个要导出的模块');
  const data: BundleData = {};
  if (modules.includes('imggen_profiles') || modules.includes('style_presets')) {
    checked(dataDir, studioSettingsPath(dataDir));
    const settings = readImggenSettings(dataDir);
    if (modules.includes('imggen_profiles')) {
      data.imggen_profiles = {
        profiles: settings.profiles.map(portableProfile),
        activeProfileId: settings.activeProfileId,
        comfyAutoStart: settings.comfyAutoStart,
        comfyStartCommand: settings.comfyLaunchCommand,
        comfyRestartOnArchSwitch: settings.comfyRestartOnArchSwitch,
        autoWearFromWardrobe: settings.autoWearFromWardrobe,
        asyncCloudDraw: settings.cloudAsyncTool,
      };
    }
    if (modules.includes('style_presets')) data.style_presets = settings.stylePresets ?? [];
  }
  if (modules.includes('prompt_vocab')) {
    checkJson(dataDir, studioPresetsPath(dataDir));
    checked(dataDir, studioLoraCatalogPath(dataDir));
    const vocab: BundleVocab = readStudioPresets(dataDir);
    const triggers = readLoraCatalog(dataDir);
    if (Object.keys(triggers).length) vocab.loraTriggers = triggers;
    data.prompt_vocab = vocab;
  }
  if (modules.includes('wardrobe_library')) {
    const library = librarySnapshot(dataDir);
    data.wardrobe_library = STUDIO_LIBRARY_CATEGORIES.flatMap((category) => library[category].map((entry) => {
      const base = join(studioLibraryRoot(dataDir), category);
      const dir = entry.loose ? base : join(base, safeName(entry.id));
      return {
        entry,
        files: exportImages(dataDir, dir, entry.images, LIBRARY_LIMIT),
        chibiFiles: category === 'characters' && !entry.loose
          ? exportImages(dataDir, join(dir, 'chibi'), chibiNames(entry), LIBRARY_LIMIT) : [],
        ...(entry.chibiOutfitSprites && {
          chibiOutfitFiles: Object.fromEntries(Object.entries(entry.chibiOutfitSprites).map(([id, sprites]) => [
            id, exportImages(dataDir, join(dir, 'chibi', 'outfits', safeName(id)), Object.values(sprites), LIBRARY_LIMIT),
          ])),
        }),
      };
    }));
  }
  if (modules.includes('custom_refs')) {
    checked(dataDir, studioRefsIndexPath(dataDir));
    const items = readCustomRefs(dataDir);
    data.custom_refs = { items, files: exportImages(dataDir, studioRefsDir(dataDir), items.map((item) => item.filename)) };
  }
  if (modules.includes('dining_custom')) {
    checked(dataDir, join(dataDir, 'dining', 'custom-ingredients.json'));
    checked(dataDir, join(dataDir, 'dining', 'custom-dishes.json'));
    checked(dataDir, join(dataDir, 'dining', 'profile.json'));
    data.dining_custom = exportDiningCustom(dataDir);
  }
  if (modules.includes('outing_places')) {
    checked(dataDir, join(dataDir, 'outing', 'places.json'));
    data.outing_places = portableOutingPlaces(readOutingPlacesFile(dataDir));
  }
  if (modules.includes('room_layout')) {
    checked(dataDir, roomStatePath(dataDir));
    const state = readRoomState(dataDir);
    // 离房纸条与拾物属于本机手账，不能随布局迁移。
    delete state.character.focus;
    if (state.character.dining) {
      delete state.character.dining;
      delete state.character.manualRoomId;
      delete state.character.manualPose;
      delete state.character.manualSpot;
      delete state.character.manualStatus;
      delete state.character.manualSetAt;
    }
    if (state.character.outing) {
      delete state.character.outing;
      delete state.character.manualSpot;
      delete state.character.manualSetAt;
      delete state.character.manualStatus;
    }
    for (const room of listRoomSpaces(state)) {
      const objects = room.objects.filter((o) => o.action.type !== 'souvenir' && !o.id.startsWith('dining:'));
      if (room.builtin) state.objects = objects;
      else room.objects = objects;
    }
    data.room_layout = { state, files: exportImages(dataDir, roomAssetsDir(dataDir), roomImageNames(listRoomSpaces(state))) };
  }
  return { version: 1, kind: 'zhaomuwen-asset-bundle', exportedAt: new Date().toISOString(), modules, data };
}

function writeAssetImages(dataDir: string, dir: string, files: unknown, limit = Infinity): void {
  if (!Array.isArray(files) || !files.length) return;
  mkdirSync(checked(dataDir, dir), { recursive: true });
  for (const item of files) {
    if (!item || typeof item !== 'object') continue;
    const { filename, base64 } = item as Partial<AssetBundleFile>;
    if (typeof filename !== 'string' || typeof base64 !== 'string' || !base64) continue;
    const dst = imagePath(dataDir, dir, filename);
    const bytes = Buffer.from(base64, 'base64');
    if (!bytes.length || bytes.length > limit || !sniffStudioImage(bytes)) continue;
    writeFileSync(dst, bytes);
  }
}

export function importAssetBundle(
  dataDir: string,
  rawBundle: unknown,
  mode: AssetBundleMode = 'merge',
): AssetBundleImportResult {
  if (mode !== 'merge' && mode !== 'overwrite') throw new Error('不支持的导入模式');
  if (!rawBundle || typeof rawBundle !== 'object') throw new Error('资产包格式无效');
  const bundle = rawBundle as Partial<AssetBundlePayload>;
  if (bundle.kind !== 'zhaomuwen-asset-bundle' || bundle.version !== 1 || !bundle.data || typeof bundle.data !== 'object') {
    throw new Error('不是有效的朝暮温资产包（version=1）');
  }

  // 导入前自动保留一份本地快照，方便随时回滚。
  const backup = createSnapshotBackup(dataDir, '导入资产包前自动备份');
  const summary: AssetBundleImportResult['summary'] = {};
  const data = bundle.data;

  // 1. 模型档案与画风快捷包（绝不碰 imggen-secrets.json）。
  if (data.imggen_profiles || data.style_presets) {
    checkJson(dataDir, studioSettingsPath(dataDir));
    const settings = readImggenSettings(dataDir);
    let nextSettings = { ...settings };

    if (data.imggen_profiles && typeof data.imggen_profiles === 'object') {
      const counts: Counts = { added: 0, updated: 0, skipped: 0 };
      const incomingProfiles = Array.isArray(data.imggen_profiles.profiles)
        ? data.imggen_profiles.profiles.map(portableProfile)
        : [];
      const merged = [...nextSettings.profiles];
      for (const prof of incomingProfiles) {
        if (!prof || typeof prof.id !== 'string' || !prof.id.trim()) continue;
        const idxById = merged.findIndex((p) => p.id === prof.id);
        const idxByName = merged.findIndex((p) => p.name === prof.name);
        const hitIdx = idxById >= 0 ? idxById : (mode === 'merge' ? idxByName : -1);
        if (hitIdx >= 0) {
          if (mode === 'overwrite') {
            merged[hitIdx] = prof;
            counts.updated++;
          } else {
            counts.skipped++;
          }
        } else {
          merged.push(prof);
          counts.added++;
        }
      }
      nextSettings = {
        ...nextSettings,
        profiles: merged,
        ...(mode === 'overwrite' || !nextSettings.activeProfileId ? {
          activeProfileId: data.imggen_profiles.activeProfileId || nextSettings.activeProfileId,
          comfyAutoStart: data.imggen_profiles.comfyAutoStart ?? nextSettings.comfyAutoStart,
          comfyLaunchCommand: data.imggen_profiles.comfyStartCommand ?? nextSettings.comfyLaunchCommand,
          comfyRestartOnArchSwitch: data.imggen_profiles.comfyRestartOnArchSwitch ?? nextSettings.comfyRestartOnArchSwitch,
          autoWearFromWardrobe: data.imggen_profiles.autoWearFromWardrobe ?? nextSettings.autoWearFromWardrobe,
          cloudAsyncTool: data.imggen_profiles.asyncCloudDraw ?? nextSettings.cloudAsyncTool,
        } : {}),
      };
      summary.imggen_profiles = counts;
    }

    if (Array.isArray(data.style_presets)) {
      const counts: Counts = { added: 0, updated: 0, skipped: 0 };
      const merged = [...(nextSettings.stylePresets ?? [])];
      for (const preset of data.style_presets) {
        if (!preset || typeof preset.id !== 'string' || !preset.id.trim()) continue;
        const idxById = merged.findIndex((s) => s.id === preset.id);
        const idxByName = merged.findIndex((s) => s.name === preset.name);
        const hitIdx = idxById >= 0 ? idxById : (mode === 'merge' ? idxByName : -1);
        if (hitIdx >= 0) {
          if (mode === 'overwrite') {
            merged[hitIdx] = preset;
            counts.updated++;
          } else {
            counts.skipped++;
          }
        } else {
          merged.push(preset);
          counts.added++;
        }
      }
      nextSettings = { ...nextSettings, stylePresets: merged };
      summary.style_presets = counts;
    }

    writeImggenSettings(dataDir, nextSettings);
  }

  // 2. 填词词表与 LoRA 触发词词典。
  if (data.prompt_vocab && typeof data.prompt_vocab === 'object') {
    checkJson(dataDir, studioPresetsPath(dataDir));
    const counts: Counts = { added: 0, updated: 0, skipped: 0 };
    const current = readStudioPresets(dataDir);
    const incoming = data.prompt_vocab as BundleVocab;
    const nextPresets = { ...current };
    for (const group of PRESET_GROUPS) {
      const list = Array.isArray(incoming[group]) ? incoming[group] : [];
      const curList = [...(current[group] ?? [])];
      for (const item of list) {
        if (!item || typeof item.name !== 'string' || !item.name.trim()) continue;
        const idx = curList.findIndex((c) => c.name === item.name);
        if (idx >= 0) {
          if (mode === 'overwrite') {
            curList[idx] = item;
            counts.updated++;
          } else {
            counts.skipped++;
          }
        } else {
          curList.push(item);
          counts.added++;
        }
      }
      nextPresets[group] = curList;
    }
    writeStudioPresets(dataDir, nextPresets);

    if (incoming.loraTriggers && typeof incoming.loraTriggers === 'object') {
      checkJson(dataDir, studioLoraCatalogPath(dataDir));
      const curCatalog = readLoraCatalog(dataDir);
      const nextCatalog: StudioLoraCatalog = { ...curCatalog };
      for (const [key, entry] of Object.entries(incoming.loraTriggers)) {
        if (!key || !entry || typeof entry !== 'object') continue;
        if (key in nextCatalog) {
          if (mode === 'overwrite') {
            nextCatalog[key] = entry;
            counts.updated++;
          } else {
            counts.skipped++;
          }
        } else {
          nextCatalog[key] = entry;
          counts.added++;
        }
      }
      writeLoraCatalog(dataDir, nextCatalog);
    }
    summary.prompt_vocab = counts;
  }

  // 3. 衣柜与素材库。
  if (Array.isArray(data.wardrobe_library)) {
    const counts: Counts = { added: 0, updated: 0, skipped: 0 };
    const existing = librarySnapshot(dataDir);
    for (const item of data.wardrobe_library) {
      if (!item || typeof item !== 'object' || !item.entry || typeof item.entry !== 'object') continue;
      const entry = item.entry;
      if (!isValidLibraryCategory(entry.category)) continue;
      const id = safeName(entry.id);
      const list = existing[entry.category] ?? [];
      const dupById = list.find((e) => e.id === id);
      const dupByName = list.find((e) => e.name === entry.name);
      const exists = Boolean(dupById || (mode === 'merge' && dupByName));
      if (exists && mode === 'merge') {
        counts.skipped++;
        continue;
      }
      const entryDir = checked(dataDir, join(studioLibraryRoot(dataDir), entry.category, id));
      mkdirSync(entryDir, { recursive: true });
      const { id: _id, category: _cat, images: _imgs, loose: _loose, chibiSprites: _cs, chibiOutfitSprites: _cos, chibiRef: _cr, ...metaRest } = entry;
      const entryJsonPath = join(entryDir, 'entry.json');
      checkJson(dataDir, entryJsonPath);
      writeJsonAtomic(entryJsonPath, metaRest);
      writeAssetImages(dataDir, entryDir, item.files, LIBRARY_LIMIT);
      if (entry.category === 'characters' && Array.isArray(item.chibiFiles) && item.chibiFiles.length) {
        writeAssetImages(dataDir, join(entryDir, 'chibi'), item.chibiFiles, LIBRARY_LIMIT);
      }
      if (entry.category === 'characters' && item.chibiOutfitFiles) {
        for (const [outfitId, files] of Object.entries(item.chibiOutfitFiles)) {
          writeAssetImages(dataDir, join(entryDir, 'chibi', 'outfits', safeName(outfitId)), files, LIBRARY_LIMIT);
        }
      }
      if (dupById) counts.updated++;
      else counts.added++;
    }
    summary.wardrobe_library = counts;
  }

  // 4. 自定义参考图库。
  if (data.custom_refs && typeof data.custom_refs === 'object') {
    checkJson(dataDir, studioRefsIndexPath(dataDir));
    const counts: Counts = { added: 0, updated: 0, skipped: 0 };
    const curItems = readCustomRefs(dataDir);
    const merged = [...curItems];
    const incomingItems = Array.isArray(data.custom_refs.items) ? data.custom_refs.items : [];
    const allowedFiles = new Set<string>();
    for (const ref of incomingItems) {
      if (!ref || typeof ref.id !== 'string' || !ref.id.trim() || typeof ref.filename !== 'string') continue;
      safeName(ref.filename);
      const idxById = merged.findIndex((r) => r.id === ref.id);
      const idxByTitle = merged.findIndex((r) => r.title === ref.title && r.purpose === ref.purpose);
      const hitIdx = idxById >= 0 ? idxById : (mode === 'merge' ? idxByTitle : -1);
      if (hitIdx >= 0) {
        if (mode === 'overwrite') {
          merged[hitIdx] = ref;
          allowedFiles.add(ref.filename);
          counts.updated++;
        } else {
          counts.skipped++;
        }
      } else {
        merged.push(ref);
        allowedFiles.add(ref.filename);
        counts.added++;
      }
    }
    mkdirSync(checked(dataDir, studioRefsDir(dataDir)), { recursive: true });
    const filesToWrite = (data.custom_refs.files ?? []).filter((f) => f && allowedFiles.has(f.filename));
    writeAssetImages(dataDir, studioRefsDir(dataDir), filesToWrite, LIBRARY_LIMIT);
    writeJsonAtomic(studioRefsIndexPath(dataDir), merged);
    summary.custom_refs = counts;
  }

  // 5. 小房间布局与本地素材。
  if (data.room_layout && typeof data.room_layout === 'object' && data.room_layout.state) {
    checkJson(dataDir, roomStatePath(dataDir));
    const counts: Counts = { added: 0, updated: 0, skipped: 0 };
    const incomingState = normalizeRoomState(data.room_layout.state);
    if (mode === 'overwrite') {
      writeRoomState(dataDir, incomingState);
      counts.updated += listRoomSpaces(incomingState).length;
    } else {
      // 空实例合并时也接收小方盒主房布局，已有主房仍由本地配置优先。
      const main = listRoomSpaces(incomingState)[0];
      const takeMain = !existsSync(roomStatePath(dataDir))
        && (main.isoConfig || isIso(main.layoutPreset));
      const local = readRoomState(dataDir);
      const curState = takeMain ? applySpacePatch(local, 'main', () => main) : local;
      if (takeMain) counts.updated++;
      const existingRooms = [...(curState.extraRooms ?? [])];
      const incomingExtra = incomingState.extraRooms ?? [];
      for (const room of incomingExtra) {
        if (!room?.id || room.id === 'main') continue;
        safeName(room.id);
        if (existingRooms.some((r) => r.id === room.id || r.name === room.name)) {
          counts.skipped++;
        } else if (existingRooms.length + 1 < MAX_TOTAL_ROOMS) {
          existingRooms.push(room);
          counts.added++;
        } else {
          counts.skipped++;
        }
      }
      writeRoomState(dataDir, { ...curState, extraRooms: existingRooms });
    }
    writeAssetImages(dataDir, roomAssetsDir(dataDir), data.room_layout.files, LIBRARY_LIMIT);
    summary.room_layout = counts;
  }

  if (data.dining_custom) {
    checkJson(dataDir, join(dataDir, 'dining', 'custom-ingredients.json'));
    checkJson(dataDir, join(dataDir, 'dining', 'custom-dishes.json'));
    checkJson(dataDir, join(dataDir, 'dining', 'profile.json'));
    summary.dining_custom = importDiningCustom(dataDir, data.dining_custom, mode);
  }

  if (data.outing_places) {
    checkJson(dataDir, join(dataDir, 'outing', 'places.json'));
    const incoming = portableOutingPlaces(data.outing_places);
    const current = readOutingPlacesFile(dataDir);
    const counts: Counts = { added: 0, updated: 0, skipped: 0 };
    const custom = new Map(current.custom.map((place) => [place.id, place]));
    for (const place of incoming.custom) {
      if (custom.has(place.id)) counts.updated++;
      else counts.added++;
      custom.set(place.id, place);
    }
    const overrides = { ...current.overrides };
    for (const [id, patch] of Object.entries(incoming.overrides)) {
      const prev = overrides[id];
      if (prev) counts.updated++;
      else counts.added++;
      overrides[id] = { ...prev, ...patch };
      if (patch.timeVibes) overrides[id].timeVibes = { ...prev?.timeVibes, ...patch.timeVibes };
    }
    writeOutingPlacesFile(dataDir, mode === 'overwrite' ? incoming : { custom: [...custom.values()], overrides });
    summary.outing_places = counts;
  }

  return { ok: true, mode, backupId: backup.id, summary };
}
