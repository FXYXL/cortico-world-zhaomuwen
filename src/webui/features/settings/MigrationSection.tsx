import { useCallback, useEffect, useRef, useState } from 'react';
import { Archive, Check, Download, Edit3, HardDrive, Lock, RefreshCw, ShieldAlert, Trash2, Unlock, Upload, X } from 'lucide-react';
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
  const [createLocked, setCreateLocked] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState('');
  const [pendingRestore, setPendingRestore] = useState<BackupSnapshotInfo | null>(null);
  const [restoreCountdown, setRestoreCountdown] = useState(5);
  const [autoBackupBeforeRestore, setAutoBackupBeforeRestore] = useState(true);
  const [busy, setBusy] = useState('');
  const [assetError, setAssetError] = useState('');
  const [backupError, setBackupError] = useState('');
  const [notice, setNotice] = useState('');

  // 恢复确认弹窗 5 秒强制倒计时，防手滑误覆写当前数据。
  useEffect(() => {
    if (!pendingRestore) return;
    setRestoreCountdown(5);
    const timer = window.setInterval(() => {
      setRestoreCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [pendingRestore]);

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
    const data = await ctx.invoke<BackupList>('backup_create', [{ label: label.trim(), locked: createLocked }]);
    setBackups(data.backups);
    setLabel('');
    setCreateLocked(false);
    setNotice(createLocked ? '已创建并锁定本机快照。' : '已创建本机快照。');
  });

  const toggleLockBackup = (backup: BackupSnapshotInfo) => run('更新', async () => {
    setNotice('');
    const nextLocked = !backup.locked;
    const data = await ctx.invoke<BackupList>('backup_update', [{ id: backup.id, locked: nextLocked }]);
    setBackups(data.backups);
    setNotice(nextLocked ? `已锁定 ${snapshotTime(backup)} 的快照，永不被自动滚动清理。` : `已解锁 ${snapshotTime(backup)} 的快照。`);
  });

  const saveBackupLabel = (backup: BackupSnapshotInfo) => run('更新', async () => {
    setNotice('');
    const data = await ctx.invoke<BackupList>('backup_update', [{ id: backup.id, label: editingLabel.trim() }]);
    setBackups(data.backups);
    setEditingId(null);
    setEditingLabel('');
    setNotice('快照备注已更新。');
  });

  const deleteBackup = (backup: BackupSnapshotInfo) => run('删除', async () => {
    if (backup.locked) return;
    const title = `删除 ${snapshotTime(backup)} 的快照？`;
    const body = `将永久删除本机快照 ${backup.id}（${backup.label || '无备注'}），不影响当前正在使用的数据。`;
    const confirmed = ctx.ui
      ? await ctx.ui.confirm({ title, body, danger: true })
      : window.confirm(`${title}\n${body}`);
    if (!confirmed || ctx.signal.aborted) return;
    setNotice('');
    const data = await ctx.invoke<BackupList>('backup_delete', [{ id: backup.id }]);
    setBackups(data.backups);
    if (editingId === backup.id) {
      setEditingId(null);
      setEditingLabel('');
    }
    setNotice('已删除该本机快照。');
  });

  const openRestoreModal = (backup: BackupSnapshotInfo) => {
    setAutoBackupBeforeRestore(true);
    setPendingRestore(backup);
  };

  const confirmRestoreBackup = () => {
    if (!pendingRestore || restoreCountdown > 0 || busy) return;
    const target = pendingRestore;
    const autoBackup = autoBackupBeforeRestore;
    setPendingRestore(null);
    void run('恢复', async () => {
      setNotice('');
      const data = await ctx.invoke<BackupList & { preRestoreBackupId?: string }>('backup_restore', [{
        id: target.id,
        autoBackupBeforeRestore: autoBackup,
      }]);
      setBackups(data.backups);
      setResult(null);
      setNotice(
        data.preRestoreBackupId
          ? `已恢复到 ${snapshotTime(target)} 的快照（已自动留存兜底快照 ${data.preRestoreBackupId}），请刷新页面或重启应用使更改生效。`
          : `已恢复到 ${snapshotTime(target)} 的快照，请刷新页面或重启应用使更改生效。`,
      );
    });
  };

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
        <div className="cw-setting-desc">未锁定快照自动保留最近 20 份，已锁定快照永不被自动清理或删除；包含本机密钥，不含生图相册、缩略图缓存与邻里通信账本。请勿分享快照。</div>
        <div className="cw-card-meta">
          <input
            className="cw-input" style={{ flex: '1 1 200px', minWidth: 0 }} placeholder="备份备注（可选）"
            aria-label="备份备注" value={label} disabled={!!busy} onChange={(e) => setLabel(e.target.value)}
          />
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={createLocked}
              disabled={!!busy}
              onChange={(e) => setCreateLocked(e.target.checked)}
            />
            <span>创建后立即锁定</span>
          </label>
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
            {backups.map((backup) => {
              const isEditing = editingId === backup.id;
              return (
                <div key={backup.id} className="cw-setting-row" style={{ alignItems: 'flex-start', gap: 10 }}>
                  <div className="cw-setting-copy" style={{ flex: '1 1 240px', minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <strong>{snapshotTime(backup)}</strong>
                      {backup.locked && <span className="cw-pill tone-accent"><Lock size={11} />已锁定</span>}
                      {!isEditing && <span>· {backup.label || '无备注'}</span>}
                    </div>
                    {isEditing && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                        <input
                          type="text"
                          className="cw-input"
                          style={{ flex: '1 1 180px', minWidth: 0 }}
                          maxLength={80}
                          placeholder="输入新的快照备注（留空清除）"
                          aria-label="编辑快照备注"
                          value={editingLabel}
                          disabled={!!busy}
                          onChange={(e) => setEditingLabel(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void saveBackupLabel(backup);
                            if (e.key === 'Escape') { setEditingId(null); setEditingLabel(''); }
                          }}
                        />
                        <button type="button" className="cw-btn is-primary is-sm" disabled={!!busy} onClick={() => saveBackupLabel(backup)}>
                          <Check size={12} />保存
                        </button>
                        <button type="button" className="cw-btn is-ghost is-sm" disabled={!!busy} onClick={() => { setEditingId(null); setEditingLabel(''); }}>
                          <X size={12} />取消
                        </button>
                      </div>
                    )}
                    <div className="cw-setting-desc">{backup.filesCount} 个文件 · {formatBytes(backup.totalBytes)} · {backup.id}</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="cw-btn is-ghost is-sm"
                      disabled={!!busy}
                      title={backup.locked ? '解锁快照（允许删除或参与 20 份自动滚动）' : '锁定快照（永不被自动滚动清理或误删）'}
                      onClick={() => toggleLockBackup(backup)}
                    >
                      {backup.locked ? <><Unlock size={12} />解锁</> : <><Lock size={12} />锁定</>}
                    </button>
                    <button
                      type="button"
                      className="cw-btn is-ghost is-sm"
                      disabled={!!busy}
                      title="修改快照备注"
                      onClick={() => { setEditingId(backup.id); setEditingLabel(backup.label || ''); }}
                    >
                      <Edit3 size={12} />改备注
                    </button>
                    <button
                      type="button"
                      className="cw-btn is-ghost is-sm"
                      disabled={!!busy || Boolean(backup.locked)}
                      title={backup.locked ? '已锁定，请先解锁后再删除' : '删除此快照'}
                      onClick={() => deleteBackup(backup)}
                    >
                      <Trash2 size={12} />删除
                    </button>
                    <button type="button" className="cw-btn is-danger is-sm" disabled={!!busy} onClick={() => openRestoreModal(backup)}>
                      恢复到此快照
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {pendingRestore && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="确认恢复本机快照"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1200,
            background: 'rgba(15, 18, 28, 0.58)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setPendingRestore(null);
          }}
        >
          <div
            className="cw-card cw-stack"
            style={{
              width: 'min(480px, 100%)',
              background: 'var(--cw-surface)',
              border: '1px solid var(--cw-danger, var(--cw-border))',
              boxShadow: 'var(--cw-shadow-lg, 0 16px 40px rgba(0, 0, 0, 0.28))',
              padding: 20,
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShieldAlert size={18} style={{ color: 'var(--cw-danger, #c84b4b)', flexShrink: 0 }} />
              <h3 className="cw-card-title" style={{ margin: 0 }}>高危操作 · 确认恢复到此快照？</h3>
            </div>
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 'var(--cw-radius-sm)',
                background: 'var(--cw-surface-muted)',
                border: '1px solid var(--cw-border)',
              }}
            >
              <div style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>目标快照时间点</div>
              <div style={{ fontSize: 16, fontWeight: 700, marginTop: 2 }}>{snapshotTime(pendingRestore)}</div>
              <div style={{ fontSize: 12.5, color: 'var(--cw-ink-2)', marginTop: 4 }}>
                备注：{pendingRestore.label || '无备注'}
                {pendingRestore.locked ? ' · 🔒 已锁定' : ''}
              </div>
              <div className="cw-setting-desc" style={{ marginTop: 2 }}>
                {pendingRestore.filesCount} 个文件 · {formatBytes(pendingRestore.totalBytes)} · {pendingRestore.id}
              </div>
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--cw-ink-2)', lineHeight: 1.6 }}>
              此操作将用该时间点的快照覆盖本机的记忆、手记、日程、房间、配置与本地密钥（不含生图相册与邻里账本）。请仔细核对上方时间点后再确认。
            </div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={autoBackupBeforeRestore}
                onChange={(e) => setAutoBackupBeforeRestore(e.target.checked)}
              />
              <span>恢复前先自动为当前最新数据打一份安全兜底快照（强烈推荐）</span>
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
              <button type="button" className="cw-btn is-ghost" onClick={() => setPendingRestore(null)}>
                取消
              </button>
              <button
                type="button"
                className="cw-btn is-danger"
                disabled={restoreCountdown > 0 || !!busy}
                onClick={confirmRestoreBackup}
              >
                {restoreCountdown > 0 ? `请核对时间（${restoreCountdown}s）` : '确认恢复到此快照'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
