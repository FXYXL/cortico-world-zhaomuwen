/**
 * 多房间新建与管理弹窗：
 * - 新建模式：提供一键房间灵感模板（书房 / 客厅 / 阳光露台 / 甜品茶室 / 游戏房）、3 套极简 SVG 户型壳、配色与房间级日程关键词，
 *   并支持建完立即一键 AI 现画空房底图；
 * - 管理模式：对现有全部房间改名、切换户型壳、改房间关键词、调整门牌顺序、删除自建房（主卧受保护不可删）。
 */
import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Home, Plus, Sparkles, Trash2, X } from 'lucide-react';
import type { RoomLayoutPreset, RoomSpaceSummary, RoomTheme } from '../../api/types';
import { useEscapeClose } from '../../utils/hooks';

export const LAYOUT_PRESET_LABELS: Record<RoomLayoutPreset, { title: string; desc: string }> = {
  diorama_bedroom: { title: '✨ 3D 温馨卧室', desc: '软床与暖灯，拖动旋转视角，也可导入自定义蓝图' },
  diorama_living: { title: '✨ 3D 海风书房', desc: '围坐沙发与阅读角，滚轮缩放，双击归位' },
  diorama_lounge: { title: '✨ 3D 餐厨影音大客厅', desc: '开放厨房、双人餐桌与家庭影院，一起下厨、追番、打游戏' },
  diorama_tatami: { title: '✨ 3D 和风庭院茶室', desc: '榻榻米和室 + 日式暖被炉 + 枯山水庭院，含动态惊鹿竹筒流水与红枫石灯笼' },
  diorama_terrace: { title: '✨ 3D 星空玻璃花房露台', desc: '半室内玻璃花房 + 露天观星木栈道，含藤编吊椅、花架串灯与望远镜' },
  iso_bedroom: { title: '等轴测卧室小方盒', desc: '叠被双枕、原木书桌和飘窗，房间材质与家具可单独调整' },
  iso_living: { title: '等轴测客厅书房盒', desc: '窗边沙发和书架，留出宽敞地面自由装修' },
  bedroom: { title: '温馨卧室壳', desc: '落地窗、书桌、懒人沙发、软床与小衣架' },
  living: { title: '客厅 / 书房通用壳', desc: '大窗、挂画、落地灯与原木书柜，中间大留白自由装修' },
  blank: { title: '纯净留白画布', desc: '仅柔光墙面、木地板与挂画，适合从零 DIY 或配 AI 底图' },
};
const layouts = Object.keys(LAYOUT_PRESET_LABELS) as RoomLayoutPreset[];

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
  { name: '3D 奶油盲盒卧室', layoutPreset: 'diorama_bedroom', theme: 'cream', keywords: ['卧室', '晚安', '午睡'] },
  { name: '3D 和风庭院茶室', layoutPreset: 'diorama_tatami', theme: 'cream', keywords: ['和室', '茶室', '榻榻米', '被炉', '喝茶', '品茶', '庭院'] },
  { name: '3D 星空玻璃花房露台', layoutPreset: 'diorama_terrace', theme: 'starlight', keywords: ['露台', '阳台', '花房', '观星', '看星星', '下午茶', '种花', '赏花', '晒太阳'] },
  { name: '3D 餐厨影音大客厅', layoutPreset: 'diorama_lounge', theme: 'cream', keywords: ['厨房', '餐厅', '吃饭', '看剧', '游戏'] },
  { name: '3D 海风书房', layoutPreset: 'diorama_living', theme: 'sea', keywords: ['客厅', '书房', '阅读', '喝茶'] },
  { name: '云朵卧室', layoutPreset: 'iso_bedroom', theme: 'cream', keywords: ['卧室', '午休', '赖床'] },
  { name: '海风书房', layoutPreset: 'iso_living', theme: 'sea', keywords: ['书房', '喝茶', '夜读'] },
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
  onSetMain: (roomId: string) => Promise<void>;
  onDelete: (roomId: string) => Promise<RoomSpaceSummary[] | undefined>;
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
  onSetMain,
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

  useEffect(() => {
    if (rooms.length && !rooms.some(r => r.id === editingRoomId)) selectManageRoom(rooms[0]);
  }, [rooms, editingRoomId]);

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
                <span style={{ fontSize: 12, fontWeight: 600 }}>初始户型（自定义底图或 AI 现画会覆盖内置场景）</span>
                <small>5 套盲盒户型均支持 3D 盲盒 / 2.5D 同款轻画双向自动切换。</small>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 8 }}>
                  {layouts.map((preset) => (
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
                      {!r.builtin && <button className="cw-chip" type="button" disabled={saving}
                        onClick={e => { e.stopPropagation(); void onSetMain(r.id); }}>★ 设为主房</button>}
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
              const target = rooms.find((r) => r.id === editingRoomId);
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
                      <span style={{ fontSize: 12, fontWeight: 600 }}>房间户型</span>
                      <select
                        className="cw-input"
                        value={editLayout}
                        onChange={(e) => setEditLayout(e.target.value as RoomLayoutPreset)}
                      >
                        {layouts.map((p) => (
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
                              const remaining = await onDelete(target.id);
                              if (remaining?.length) selectManageRoom(remaining[0]);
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
                      {saving ? '保存中…' : `保存对「${target.name}」的修改`}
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
