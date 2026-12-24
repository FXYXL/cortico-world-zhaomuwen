/**
 * 多房间新建与管理弹窗：
 * - 新建模式：提供一键房间灵感模板（书房 / 客厅 / 阳光露台 / 甜品茶室 / 游戏房）、3 套极简 SVG 户型壳、配色与房间级日程关键词，
 *   并支持建完立即一键 AI 现画空房底图；
 * - 管理模式：对现有全部房间改名、切换户型壳、改房间关键词、调整门牌顺序、删除自建房（主卧受保护不可删）。
 */
import { useState } from 'react';
import { ArrowDown, ArrowUp, Home, Plus, Sparkles, Trash2, X } from 'lucide-react';
import type { RoomLayoutPreset, RoomSpaceSummary, RoomTheme } from '../../api/types';
import { useEscapeClose } from '../../utils/hooks';

export const LAYOUT_PRESET_LABELS: Record<RoomLayoutPreset, { title: string; desc: string }> = {
  bedroom: { title: '温馨卧室壳', desc: '落地窗、书桌、懒人沙发、软床与小衣架' },
  living: { title: '客厅 / 书房通用壳', desc: '大窗、挂画、落地灯与原木书柜，中间大留白自由装修' },
  blank: { title: '纯净留白画布', desc: '仅柔光墙面、木地板与挂画，适合从零 DIY 或配 AI 底图' },
};

const THEME_LABELS: Record<RoomTheme, string> = {
  cream: '奶油原木',
  starlight: '星空夜读',
  sea: '晨海微风',
};

const ROOM_TEMPLATES: ReadonlyArray<{
  name: string;
  layoutPreset: RoomLayoutPreset;
  theme: RoomTheme;
  keywords: string[];
}> = [
  { name: '温馨书房', layoutPreset: 'living', theme: 'cream', keywords: ['书房', '画画', '手账', '看书', '学习', '办公', '写字'] },
  { name: '懒人客厅', layoutPreset: 'living', theme: 'cream', keywords: ['客厅', '看剧', '追番', '打游戏', '沙发', '吃零食', '喝茶'] },
  { name: '阳光露台', layoutPreset: 'blank', theme: 'sea', keywords: ['露台', '阳台', '晒太阳', '吹风', '看雨', '浇花', '下午茶'] },
  { name: '夜读星阁', layoutPreset: 'living', theme: 'starlight', keywords: ['星阁', '听歌', '黑胶', '夜读', '冥想', '发呆'] },
  { name: '甜品茶角', layoutPreset: 'blank', theme: 'cream', keywords: ['茶角', '甜品', '蛋糕', '咖啡', '奶茶', '烘焙', '干饭'] },
];

interface RoomSpaceModalProps {
  mode: 'create' | 'manage';
  rooms: RoomSpaceSummary[];
  defaultTheme: RoomTheme;
  imggenEnabled: boolean;
  saving: boolean;
  onCancel: () => void;
  onCreate: (input: {
    name: string;
    layoutPreset: RoomLayoutPreset;
    theme: RoomTheme;
    keywords: string[];
    openAiBgAfter?: boolean;
  }) => Promise<void>;
  onUpdate: (
    roomId: string,
    patch: { name?: string; layoutPreset?: RoomLayoutPreset; keywords?: string[]; theme?: RoomTheme },
  ) => Promise<void>;
  onDelete: (roomId: string) => Promise<void>;
  onReorder: (orderedIds: string[]) => Promise<void>;
}

export function RoomSpaceModal({
  mode: initialMode,
  rooms,
  defaultTheme,
  imggenEnabled,
  saving,
  onCancel,
  onCreate,
  onUpdate,
  onDelete,
  onReorder,
}: RoomSpaceModalProps) {
  const [mode, setMode] = useState<'create' | 'manage'>(initialMode);
  const [name, setName] = useState<string>('');
  const [layoutPreset, setLayoutPreset] = useState<RoomLayoutPreset>('living');
  const [theme, setTheme] = useState<RoomTheme>(defaultTheme);
  const [keywordsText, setKeywordsText] = useState<string>('');
  const [editingRoomId, setEditingRoomId] = useState<string>(rooms[0]?.id ?? 'main');
  const [editName, setEditName] = useState<string>(rooms[0]?.name ?? '');
  const [editLayout, setEditLayout] = useState<RoomLayoutPreset>(rooms[0]?.layoutPreset ?? 'bedroom');
  const [editTheme, setEditTheme] = useState<RoomTheme>(rooms[0]?.theme ?? defaultTheme);
  const [editKeywords, setEditKeywords] = useState<string>((rooms[0]?.keywords ?? []).join(', '));
  const [confirmDeleteId, setConfirmDeleteId] = useState<string>('');

  const selectManageRoom = (r: RoomSpaceSummary) => {
    setEditingRoomId(r.id);
    setEditName(r.name);
    setEditLayout(r.layoutPreset);
    setEditTheme(r.theme);
    setEditKeywords((r.keywords ?? []).join(', '));
    setConfirmDeleteId('');
  };

  const parseKw = (raw: string) =>
    raw
      .split(/[,，、;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);

  const handleSubmitCreate = async (openAiBgAfter = false) => {
    if (!name.trim()) return;
    await onCreate({
      name: name.trim(),
      layoutPreset,
      theme,
      keywords: parseKw(keywordsText),
      openAiBgAfter,
    });
  };

  const handleMoveOrder = async (roomId: string, dir: -1 | 1) => {
    const extras = rooms.filter((r) => !r.builtin).map((r) => r.id);
    const idx = extras.indexOf(roomId);
    const nextIdx = idx + dir;
    if (idx < 0 || nextIdx < 0 || nextIdx >= extras.length) return;
    const swapped = [...extras];
    [swapped[idx], swapped[nextIdx]] = [swapped[nextIdx], swapped[idx]];
    await onReorder(['main', ...swapped]);
  };

  useEscapeClose(!saving, onCancel);

  const canCreateMore = rooms.length < 8;

  return (
    <div
      className="cw-studio-lightbox"
      style={{ zIndex: 92 }}
      onClick={() => {
        if (!saving) onCancel();
      }}
    >
      <div
        className="cw-card cw-stack-sm"
        style={{
          width: 'min(94vw, 680px)',
          maxHeight: '86vh',
          overflowY: 'auto',
          gap: 12,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className={`cw-btn is-sm${mode === 'create' ? ' is-primary' : ' is-ghost'}`}
              onClick={() => setMode('create')}
            >
              <Plus size={13} /> 新建房间
            </button>
            <button
              type="button"
              className={`cw-btn is-sm${mode === 'manage' ? ' is-primary' : ' is-ghost'}`}
              onClick={() => {
                setMode('manage');
                const hit = rooms.find((r) => r.id === editingRoomId) ?? rooms[0];
                if (hit) selectManageRoom(hit);
              }}
            >
              <Home size={13} /> 管理全部房间（{rooms.length}/8）
            </button>
          </div>
          <button type="button" className="cw-icon-btn" disabled={saving} onClick={onCancel}>
            <X size={15} />
          </button>
        </div>

        {mode === 'create' ? (
          !canCreateMore ? (
            <div className="cw-empty">已达到 8 间房间上限，可以先在「管理全部房间」中精简不常用的房间。</div>
          ) : (
            <div className="cw-stack-sm" style={{ gap: 10 }}>
              <div className="cw-stack-sm" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--cw-ink-2)' }}>快捷灵感模板（点一下自动预填）</span>
                <div className="cw-chips">
                  {ROOM_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.name}
                      type="button"
                      className="cw-chip"
                      onClick={() => {
                        setName(tpl.name);
                        setLayoutPreset(tpl.layoutPreset);
                        setTheme(tpl.theme);
                        setKeywordsText(tpl.keywords.join(', '));
                      }}
                    >
                      {tpl.name}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 150px', gap: 10 }}>
                <label className="cw-stack-sm" style={{ gap: 3 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>房间名称 *</span>
                  <input
                    type="text"
                    className="cw-input"
                    placeholder="如 书房 / 阳光露台 / 秘密游戏房"
                    value={name}
                    onChange={(e) => setName(e.target.value.slice(0, 24))}
                  />
                </label>
                <label className="cw-stack-sm" style={{ gap: 3 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>初始配色</span>
                  <select className="cw-input" value={theme} onChange={(e) => setTheme(e.target.value as RoomTheme)}>
                    {(Object.keys(THEME_LABELS) as RoomTheme[]).map((t) => (
                      <option key={t} value={t}>{THEME_LABELS[t]}</option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="cw-stack-sm" style={{ gap: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>初始 2.5D 矢量户型壳（建完随时可换自定义底图或 AI 现画）</span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 8 }}>
                  {(['living', 'blank', 'bedroom'] as RoomLayoutPreset[]).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setLayoutPreset(preset)}
                      style={{
                        textAlign: 'left',
                        padding: '9px 11px',
                        borderRadius: 'var(--cw-radius-sm)',
                        cursor: 'pointer',
                        border: layoutPreset === preset ? '1.5px solid var(--cw-accent)' : '1px solid var(--cw-border)',
                        background: layoutPreset === preset ? 'var(--cw-accent-soft)' : 'var(--cw-surface-muted)',
                      }}
                    >
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--cw-ink)' }}>{LAYOUT_PRESET_LABELS[preset].title}</div>
                      <div style={{ fontSize: 11, color: 'var(--cw-ink-3)', marginTop: 3 }}>{LAYOUT_PRESET_LABELS[preset].desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <label className="cw-stack-sm" style={{ gap: 3 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>日程自动串门关键词（逗号分隔，命中后角色自动切到这间房）</span>
                <input
                  type="text"
                  className="cw-input"
                  placeholder="如 书房, 画画, 看书, 写手记（房间名本身也会自动参与匹配）"
                  value={keywordsText}
                  onChange={(e) => setKeywordsText(e.target.value)}
                />
              </label>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap', paddingTop: 6, borderTop: '1px solid var(--cw-border)' }}>
                <button type="button" className="cw-btn is-sm is-ghost" disabled={saving} onClick={onCancel}>
                  取消
                </button>
                {imggenEnabled && (
                  <button
                    type="button"
                    className="cw-btn is-sm"
                    disabled={saving || !name.trim()}
                    onClick={() => void handleSubmitCreate(true)}
                  >
                    <Sparkles size={13} /> 创建并 AI 现画底图
                  </button>
                )}
                <button
                  type="button"
                  className="cw-btn is-sm is-primary"
                  disabled={saving || !name.trim()}
                  onClick={() => void handleSubmitCreate(false)}
                >
                  <Plus size={13} /> {saving ? '创建中…' : '创建房间'}
                </button>
              </div>
            </div>
          )
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(160px, 210px) minmax(0, 1fr)', gap: 12 }}>
            {/* 左侧门牌顺序列表 */}
            <div className="cw-stack-sm" style={{ gap: 6, borderRight: '1px solid var(--cw-border)', paddingRight: 8 }}>
              {rooms.map((r, idx) => {
                const isSel = editingRoomId === r.id;
                const extraIdx = rooms.filter((x) => !x.builtin).findIndex((x) => x.id === r.id);
                const extraCount = rooms.filter((x) => !x.builtin).length;
                return (
                  <div
                    key={r.id}
                    onClick={() => selectManageRoom(r)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '6px 8px',
                      borderRadius: 'var(--cw-radius-sm)',
                      cursor: 'pointer',
                      border: isSel ? '1px solid var(--cw-accent)' : '1px solid var(--cw-border)',
                      background: isSel ? 'var(--cw-accent-soft)' : 'var(--cw-surface-muted)',
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {r.isOccupied ? '🐾 ' : ''}{r.name}
                      </div>
                      <div style={{ fontSize: 10.5, color: 'var(--cw-ink-3)' }}>
                        {r.builtin ? '主房' : `第 ${idx + 1} 间`} · {r.spotCount} 点位
                      </div>
                    </div>
                    {!r.builtin && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <button
                          type="button"
                          className="cw-icon-btn"
                          style={{ padding: 2 }}
                          disabled={saving || extraIdx <= 0}
                          title="上移顺序"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleMoveOrder(r.id, -1);
                          }}
                        >
                          <ArrowUp size={11} />
                        </button>
                        <button
                          type="button"
                          className="cw-icon-btn"
                          style={{ padding: 2 }}
                          disabled={saving || extraIdx >= extraCount - 1}
                          title="下移顺序"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleMoveOrder(r.id, 1);
                          }}
                        >
                          <ArrowDown size={11} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* 右侧房间属性编辑 */}
            {(() => {
              const target = rooms.find((r) => r.id === editingRoomId) ?? rooms[0];
              if (!target) return null;
              return (
                <div className="cw-stack-sm" style={{ gap: 10 }}>
                  <label className="cw-stack-sm" style={{ gap: 3 }}>
                    <span style={{ fontSize: 12, fontWeight: 600 }}>房间名称</span>
                    <input
                      type="text"
                      className="cw-input"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value.slice(0, 24))}
                    />
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <label className="cw-stack-sm" style={{ gap: 3 }}>
                      <span style={{ fontSize: 12, fontWeight: 600 }}>SVG 户型壳</span>
                      <select
                        className="cw-input"
                        value={editLayout}
                        onChange={(e) => setEditLayout(e.target.value as RoomLayoutPreset)}
                      >
                        {(['bedroom', 'living', 'blank'] as RoomLayoutPreset[]).map((p) => (
                          <option key={p} value={p}>{LAYOUT_PRESET_LABELS[p].title}</option>
                        ))}
                      </select>
                    </label>
                    <label className="cw-stack-sm" style={{ gap: 3 }}>
                      <span style={{ fontSize: 12, fontWeight: 600 }}>手账配色</span>
                      <select
                        className="cw-input"
                        value={editTheme}
                        onChange={(e) => setEditTheme(e.target.value as RoomTheme)}
                      >
                        {(Object.keys(THEME_LABELS) as RoomTheme[]).map((t) => (
                          <option key={t} value={t}>{THEME_LABELS[t]}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <label className="cw-stack-sm" style={{ gap: 3 }}>
                    <span style={{ fontSize: 12, fontWeight: 600 }}>房间级自动串门关键词</span>
                    <input
                      type="text"
                      className="cw-input"
                      placeholder="逗号分隔，如 书房, 看书, 写手记"
                      value={editKeywords}
                      onChange={(e) => setEditKeywords(e.target.value)}
                    />
                  </label>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', paddingTop: 6, borderTop: '1px solid var(--cw-border)' }}>
                    {!target.builtin ? (
                      confirmDeleteId === target.id ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: 12, color: 'var(--cw-danger)' }}>确认删除「{target.name}」？</span>
                          <button
                            type="button"
                            className="cw-btn is-sm is-danger"
                            disabled={saving}
                            onClick={async () => {
                              await onDelete(target.id);
                              setConfirmDeleteId('');
                            }}
                          >
                            确认删除
                          </button>
                          <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setConfirmDeleteId('')}>
                            取消
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="cw-btn is-sm is-danger"
                          disabled={saving}
                          onClick={() => setConfirmDeleteId(target.id)}
                        >
                          <Trash2 size={12} /> 删除此房间
                        </button>
                      )
                    ) : (
                      <span style={{ fontSize: 11.5, color: 'var(--cw-ink-3)' }}>主卧为默认主房间（不可删除，可改名与换风格）</span>
                    )}

                    <button
                      type="button"
                      className="cw-btn is-sm is-primary"
                      disabled={saving || !editName.trim()}
                      onClick={() => void onUpdate(target.id, {
                        name: editName.trim(),
                        layoutPreset: editLayout,
                        theme: editTheme,
                        keywords: parseKw(editKeywords),
                      })}
                    >
                      {saving ? '保存中…' : '保存房间设置'}
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
}
