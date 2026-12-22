import { useCallback, useEffect, useRef, useState } from 'react';
import { Archive, Download, HardDrive, RefreshCw, Upload } from 'lucide-react';
import { formatBytes, formatLocalClock, formatLocalDayKey, toErrorMessage } from '../../api/client';
import type {
  AssetBundleImportResult, AssetBundleMode, BundleModule as AssetBundleModule, AssetBundlePayload,
  BackupSnapshotInfo, WebUiPanelContext,
} from '../../api/types';

const MODULE_LABELS: Record<AssetBundleModule, string> = {
  imggen_profiles: '生图模型档案（不含 API Key）',
  style_presets: '画风 LoRA 快捷包',
  prompt_vocab: '填词词表与触发词',
  wardrobe_library: '衣柜与素材库（含图）',
  custom_refs: '自定义参考图库（含图）',
  room_layout: '小房间多房间布局（含图）',
  outing_places: '漫游地点册与自定义风物',
  dining_custom: '朝暮小灶私房菜与双人口味/忌口，含想吃清单，不含私密食记与互动',
};
const MODULES = Object.keys(MODULE_LABELS) as AssetBundleModule[];
type BackupList = { backups: BackupSnapshotInfo[] };

function downloadBundle(bundle: AssetBundlePayload) {
  const day = formatLocalDayKey(bundle.exportedAt).replaceAll('-', '');
  const blob = new Blob([JSON.stringify(bundle)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `zhaomuwen-assets-${day}.json`;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
}

function snapshotTime(backup: BackupSnapshotInfo) {
  return `${formatLocalDayKey(backup.createdAt)} ${formatLocalClock(backup.createdAt)}`;
}

export function MigrationSection({ ctx, diningEnabled }: { ctx: WebUiPanelContext; diningEnabled: boolean }) {
  const availableModule = (id: AssetBundleModule) => id !== 'dining_custom' || diningEnabled;
  const [modules, setModules] = useState(() => MODULES.filter(availableModule));
  const [mode, setMode] = useState<AssetBundleMode>('merge');
  const [source, setSource] = useState<{ name: string; bundle: AssetBundlePayload } | null>(null);
  const [selected, setSelected] = useState<AssetBundleModule[]>([]);
  const picker = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<AssetBundleImportResult | null>(null);
  const [backups, setBackups] = useState<BackupSnapshotInfo[] | null>(null);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState('');
  const [assetError, setAssetError] = useState('');
  const [backupError, setBackupError] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = useCallback(async () => {
    setBackupError('');
    try {
      const data = await ctx.invoke<BackupList>('backup_list');
      setBackups(data.backups);
    } catch (error) {
      setBackupError(`快照列表读取失败：${toErrorMessage(error)}`);
    }
  }, [ctx]);

  const run = useCallback(async (action: string, task: () => Promise<void>, onError = setBackupError) => {
    setBusy(action);
    onError('');
    try {
      await task();
    } catch (error) {
      onError(toErrorMessage(error));
    } finally {
      setBusy('');
    }
  }, []);

  useEffect(() => {
    void run('刷新', refresh);
  }, [refresh, run]);

  const exportBundle = () => run('导出', async () => {
    const { bundle } = await ctx.invoke<{ bundle: AssetBundlePayload }>('asset_bundle_export', [{ modules }]);
    if (!ctx.signal.aborted) downloadBundle(bundle);
  }, setAssetError);

  const readBundle = (file: File) => run('读取', async () => {
    setSource(null);
    setResult(null);
    const bundle: AssetBundlePayload = JSON.parse(await file.text());
    if (bundle?.kind !== 'zhaomuwen-asset-bundle' || bundle.version !== 1 || !bundle.data) {
      throw new Error('请选择有效的朝暮温资产包。');
    }
    const available = MODULES.filter((id) => availableModule(id) && bundle.data[id] != null);
    if (!available.length) throw new Error('资产包中没有可导入的模块。');
    setSelected(available);
    setSource({ name: file.name, bundle });
  }, setAssetError);

  const importBundle = () => run('导入', async () => {
    if (!source || !selected.length) return;
    setResult(null);
    setNotice('');
    const data = Object.fromEntries(selected.map((id) => [id, source.bundle.data[id]]));
    const bundle = { ...source.bundle, modules: selected, data };
    if (ctx.signal.aborted) return;
    const imported = await ctx.invoke<AssetBundleImportResult>('asset_bundle_import', [{ bundle, mode }]);
    setResult(imported);
    setSource(null);
    await refresh();
  }, setAssetError);

  const createBackup = () => run('创建', async () => {
    setNotice('');
    const data = await ctx.invoke<BackupList>('backup_create', [{ label: label.trim() }]);
    setBackups(data.backups);
    setLabel('');
    setNotice('已创建本机备份。');
  });

  const restoreBackup = (backup: BackupSnapshotInfo) => run('恢复', async () => {
    const title = `恢复到 ${snapshotTime(backup)} 的快照？`;
    const body = `快照 ${backup.id} 将覆盖本机同名文件，包括本地密钥。建议先备份当前数据。确定恢复吗？`;
    const confirmed = ctx.ui
      ? await ctx.ui.confirm({ title, body, danger: true })
      : window.confirm(`${title}\n${body}`);
    if (!confirmed || ctx.signal.aborted) return;
    setNotice('');
    const data = await ctx.invoke<BackupList>('backup_restore', [{ id: backup.id }]);
    setBackups(data.backups);
    setResult(null);
    setNotice('快照已恢复，请刷新页面或重启应用使更改生效。');
  });

  return (
    <div className="cw-stack" style={{ overflowWrap: 'anywhere' }}>
      <section className="cw-card cw-stack">
        <h3 className="cw-card-title"><Archive size={16} />跨实例资产包导出与导入</h3>
        <div className="cw-stack-sm">
          <strong>选择导出模块</strong>
          <div className="cw-grid-2">
            {MODULES.map((id) => (
              <label key={id}>
                <input
                  type="checkbox"
                  value={id}
                  checked={modules.includes(id)}
                  disabled={!!busy || !availableModule(id)}
                  onChange={(e) => setModules(e.target.checked ? [...modules, id] : modules.filter((m) => m !== id))}
                /> {MODULE_LABELS[id]}
              </label>
            ))}
          </div>
          <div className="cw-card-meta">
            <button type="button" className="cw-btn is-primary" disabled={!!busy || !modules.length} onClick={exportBundle}>
              <Download size={14} />{busy === '导出' ? '正在导出…' : '导出资产包 (.json)'}
            </button>
            <span className="cw-setting-desc">安全提示：自动剥离云端 API Key 与密钥</span>
          </div>
        </div>

        <div className="cw-stack-sm" style={{ borderTop: '1px solid var(--cw-border)', paddingTop: 16 }}>
          <strong>导入本地资产包</strong>
          <div className="cw-setting-desc">仅导入可信来源的文件。导入前会自动创建本机回滚备份。</div>
          <div className="cw-card-meta">
            <input
              hidden ref={picker} type="file" accept=".json,application/json"
              onChange={(e) => {
                const selected = e.target.files?.[0];
                if (!selected) return;
                void readBundle(selected);
                e.target.value = '';
              }}
            />
            <button type="button" className="cw-btn" disabled={!!busy} onClick={() => picker.current?.click()}>
              <Upload size={14} />选择资产包导入
            </button>
            <span className="cw-time">{source?.name ?? '未选择文件'}</span>
          </div>
          {source && (
            <div className="cw-grid-2" role="group" aria-label="选择导入模块">
              {MODULES.filter((id) => source.bundle.data[id] != null).map((id) => (
                <label key={id}>
                  <input type="checkbox" value={id} checked={selected.includes(id)} disabled={!!busy || !availableModule(id)}
                    onChange={(e) => setSelected(e.target.checked ? [...selected, id] : selected.filter((m) => m !== id))} />
                  {' '}{MODULE_LABELS[id]}
                </label>
              ))}
            </div>
          )}
          <div className="cw-card-meta">
            <select
              aria-label="导入模式" className="cw-input" style={{ width: 'auto', maxWidth: '100%' }}
              value={mode} disabled={!!busy} onChange={(e) => setMode(e.target.value as AssetBundleMode)}
            >
              <option value="merge">安全合并（默认，跳过已有同名/同 ID）</option>
              <option value="overwrite">覆盖同名项</option>
            </select>
            <button type="button" className="cw-btn is-primary" disabled={!!busy || !source || !selected.length} onClick={importBundle}>
              {busy === '导入' ? '正在导入…' : '开始导入'}
            </button>
          </div>
          {assetError && <div role="alert" className="cw-banner is-error">{assetError}</div>}
          {result && (
            <div role="status" className="cw-stack-sm">
              <div className="cw-banner">已导入，回滚备份 ID：{result.backupId}</div>
              {MODULES.map((id) => {
                const count = result.summary[id];
                return count && (
                  <div key={id} className="cw-setting-desc">
                    {MODULE_LABELS[id]} · 新增 {count.added} · 更新 {count.updated} · 跳过 {count.skipped}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <section className="cw-card cw-stack">
        <div className="cw-card-head">
          <h3 className="cw-card-title"><HardDrive size={16} />本机整库快照备份与恢复</h3>
          <button type="button" className="cw-btn is-sm" disabled={!!busy} onClick={() => run('刷新', refresh)}>
            <RefreshCw size={13} />{busy === '刷新' ? '刷新中…' : '刷新'}
          </button>
        </div>
        <div className="cw-setting-desc">仅保留最近 10 份快照，包含本机密钥，不含生图相册和缩略图缓存。请勿分享快照。</div>
        <div className="cw-card-meta">
          <input
            className="cw-input" style={{ flex: '1 1 200px', minWidth: 0 }} placeholder="备份备注（可选）"
            aria-label="备份备注" value={label} disabled={!!busy} onChange={(e) => setLabel(e.target.value)}
          />
          <button type="button" className="cw-btn is-primary" disabled={!!busy} onClick={createBackup}>
            {busy === '创建' ? '正在创建…' : '立即创建备份'}
          </button>
        </div>
        {backupError && <div role="alert" className="cw-banner is-error">{backupError}</div>}
        {notice && <div role="status" className="cw-banner">{notice}</div>}
        {busy === '恢复' && <div role="status">正在恢复快照…</div>}
        {backups?.length === 0 && <div className="cw-empty">还没有本机快照。</div>}
        {!!backups?.length && (
          <div className="cw-settings-list">
            {backups.map((backup) => (
              <div key={backup.id} className="cw-setting-row">
                <div className="cw-setting-copy">
                  <strong>{snapshotTime(backup)}</strong> · {backup.label || '无备注'}
                  <div className="cw-setting-desc">{backup.filesCount} 个文件 · {formatBytes(backup.totalBytes)} · {backup.id}</div>
                </div>
                <button type="button" className="cw-btn is-danger is-sm" disabled={!!busy} onClick={() => restoreBackup(backup)}>
                  恢复到此快照
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
