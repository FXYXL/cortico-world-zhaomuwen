/**
 * 通用能力槽位与活动动作库子面板：
 * - 6 个标准能力槽位（衣柜/地点/吃饭/外出/生图/房间），采用单槽位唯一生效源（off/external/builtin）防冲突；
 * - 支持分别配置「规划前查询工具」与「执行期动作工具」；
 * - 自定义娱乐活动动作库可视化编辑。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Blocks, ChevronDown, ChevronRight, Eye, EyeOff, Plug, Plus, RefreshCw, Save, Tags, Trash2, Wrench } from 'lucide-react';
import { BUILTIN_SLOT_SPECS, NEARBY_SLOT_NOTE, resolveBuiltinSlotNote, type BuiltinCapabilityFlags } from '../../../life/planner.ts';
import type {
  ActionCategory,
  CapabilityProviderMode,
  CapabilitySlotConfig,
  CapabilitySlotPriority,
  CapabilityTriggerStage,
  CategoryBehavior,
  CategoryColorToken,
  CustomActivityAction,
  LifeCapabilitiesConfig,
  PlanCategoryDef,
  TimeWindowTag,
  ToolStepSpec,
} from '../../api/types';

const TRIGGER_STAGE_LABELS: Record<CapabilityTriggerStage, { label: string; hint: string }> = {
  plan: { label: '规划日程前', hint: '请角色规划或细化日程前，带出规划前只读查询工具与约定' },
  moment: { label: '时段切换时', hint: '自然跨段或改完此刻勾选通知时，按绑定分类带出执行期工具与提示词' },
  free: { label: '自由时间轻唤时', hint: '白天自由档位或点「现在轻唤一次」时，带出执行期工具与提示词' },
  env: { label: '常驻背景约定', hint: '以极简一句写进系统背景，平时聊天也记得此约定' },
};

const CAT_BEHAVIOR_LABELS: Record<CategoryBehavior, string> = {
  free: '自由活动',
  busy: '忙碌占用',
  asleep: '睡眠休息',
};

const CAT_COLOR_LABELS: Record<CategoryColorToken, string> = {
  accent: '紫粉',
  amber: '琥珀',
  sage: '鼠尾草绿',
  plum: '柔梅',
  rose: '玫瑰红',
  slate: '石板灰',
  teal: '青绿',
};

const ACTION_CAT_LABELS: Record<ActionCategory, string> = {
  entertainment: '娱乐休闲',
  meal: '吃饭美食',
  outing: '出门逛逛',
  creative: '创作折腾',
  social: '互动分享',
  other: '其他',
};

const WINDOW_LABELS: Record<TimeWindowTag, string> = {
  morning: '上午',
  noon: '午间',
  afternoon: '下午',
  evening: '傍晚',
  night: '夜间',
};

interface CapabilitiesPanelProps {
  petName?: string;
  capabilities: LifeCapabilitiesConfig;
  builtinFlags?: BuiltinCapabilityFlags;
  saving: boolean;
  onSave: (next: LifeCapabilitiesConfig) => Promise<void>;
}

const BUILTIN_SLOT_PREVIEWS: Record<
  string,
  {
    flagKey: 'wardrobe' | 'imggen' | 'room' | 'outing' | 'dining' | 'neighborhood';
    settingName: string;
    prepareDesc: string;
    executeDesc: string;
    defaultNote: string;
  }
> = {
  dining: {
    flagKey: 'dining',
    settingName: '朝暮小灶',
    prepareDesc: 'companion_dining(action="menu") · 查询三餐菜单',
    executeDesc: 'companion_dining(action="cook/eat/feed/finish") · 下厨、点餐、共餐与收桌',
    defaultNote: BUILTIN_SLOT_SPECS.dining.defaultNote,
  },
  places: {
    flagKey: 'outing',
    settingName: '内置漫游与外出',
    prepareDesc: 'companion_outing(action="places") · 查看地点、营业状态和天气推荐',
    executeDesc: '仅用于规划，实际出发由外出槽位接管',
    defaultNote: BUILTIN_SLOT_SPECS.places.defaultNote,
  },
  outing: {
    flagKey: 'outing',
    settingName: '内置漫游与外出',
    prepareDesc: '规划时可配合地点槽位选址',
    executeDesc: 'companion_outing(action="go/wander/home") · 出发、探索角落与回家结算',
    defaultNote: BUILTIN_SLOT_SPECS.outing.defaultNote,
  },
  wardrobe: {
    flagKey: 'wardrobe',
    settingName: '内置衣柜与素材库',
    prepareDesc: 'companion_wardrobe(action="list", category="outfits") · 规划前查询可用服装正名',
    executeDesc: 'companion_wardrobe(action="wear", outfit="服饰名") · 换装并同步当前穿着',
    defaultNote: BUILTIN_SLOT_SPECS.wardrobe.defaultNote,
  },
  imggen: {
    flagKey: 'imggen',
    settingName: '内置生图工坊',
    prepareDesc: '（规划阶段无需调用，出图前可按需查 companion_draw(action="keywords")）',
    executeDesc: 'companion_draw(prompt="...", characters=[...], situation="...") · 拍照出图存相册（可选发 QQ）',
    defaultNote: BUILTIN_SLOT_SPECS.imggen.defaultNote,
  },
  room: {
    flagKey: 'room',
    settingName: '内置 2D 温馨小房间',
    prepareDesc: 'companion_room(action="look") · 规划前可按需查看家里的房间、角落与可用姿态',
    executeDesc: 'companion_room(action="move|note|lamp|frame", room="...", spot="...", pose="...") · 同步房间角落、姿势、留纸条、开关暖灯或换挂画',
    defaultNote: BUILTIN_SLOT_SPECS.room.defaultNote,
  },
  neighborhood: {
    flagKey: 'neighborhood',
    settingName: '朝暮邻里（本机多宠）',
    prepareDesc: 'companion_neighborhood(action="plan_list") · 规划前查看邻里近况与明日共同日程约定',
    executeDesc: 'companion_neighborhood + companion_group_activity · 按约开启多宠共厨/同游、客厅商量约日程、串门、写信或捎饭',
    defaultNote: BUILTIN_SLOT_SPECS.neighborhood?.defaultNote
      ?? '规划日程前可先看邻里共同约定，若伙伴们已约好时间请顺手对齐时段排进日程，也可先发起邀约；到点或闲暇时可真实赴约共厨、同游、串门或客厅聊聊。',
  },
};

interface DetectedWorldInfo {
  id: string;
  label: string;
  status: string;
  tools: string[];
}

const CUSTOM_TOOL_SENTINEL = '__cw_custom_tool__';

function ToolStepsEditor({
  title,
  steps,
  detectedTools,
  visibleWorldGroups,
  probeReady,
  onChange,
}: {
  title: string;
  steps: ToolStepSpec[];
  detectedTools: ReadonlySet<string>;
  visibleWorldGroups: ReadonlyArray<{ id: string; label: string; tools: string[] }>;
  probeReady: boolean;
  onChange: (next: ToolStepSpec[]) => void;
}) {
  const [customRows, setCustomRows] = useState<Record<number, boolean>>({});
  const visibleToolSet = useMemo(() => {
    const s = new Set<string>();
    for (const g of visibleWorldGroups) {
      for (const t of g.tools) s.add(t);
    }
    return s;
  }, [visibleWorldGroups]);

  const addStep = () => onChange([...steps, { toolName: '', purpose: '', argsHint: '' }]);
  const patchStep = (idx: number, patch: Partial<ToolStepSpec>) =>
    onChange(steps.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  const removeStep = (idx: number) => {
    setCustomRows({});
    onChange(steps.filter((_, i) => i !== idx));
  };

  return (
    <div className="cw-stack-sm" style={{ gap: 7 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--cw-ink-2)' }}>{title}</span>
        <button type="button" className="cw-btn is-ghost is-sm" onClick={addStep}>
          <Plus size={12} /> 添加工具
        </button>
      </div>
      {steps.length === 0 ? (
        <div style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>暂未配置工具步骤</div>
      ) : (
        steps.map((step, idx) => {
          const cleanName = step.toolName.trim();
          const hasTool = Boolean(cleanName) && detectedTools.has(cleanName);
          const hasDropdownOptions = visibleWorldGroups.length > 0;
          const isCustomMode = !hasDropdownOptions
            || Boolean(customRows[idx])
            || (Boolean(cleanName) && !visibleToolSet.has(cleanName));

          return (
            <div
              key={idx}
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(150px, 200px) minmax(110px, 1fr) minmax(95px, 130px) auto auto',
                gap: 6,
                alignItems: 'center',
              }}
            >
              {isCustomMode ? (
                <div style={{ display: 'flex', gap: 4, alignItems: 'center', minWidth: 0 }}>
                  <input
                    type="text"
                    className="cw-input"
                    style={{ minWidth: 0, flex: 1 }}
                    placeholder="手填工具名（如 feast_eat）"
                    value={step.toolName}
                    onChange={(e) => patchStep(idx, { toolName: e.target.value })}
                  />
                  {hasDropdownOptions && (
                    <button
                      type="button"
                      className="cw-btn is-ghost is-sm"
                      style={{ padding: '4px 6px', fontSize: 11 }}
                      title="切回从已装插件下拉选择"
                      onClick={() => setCustomRows((prev) => ({ ...prev, [idx]: false }))}
                    >
                      选
                    </button>
                  )}
                </div>
              ) : (
                <select
                  className="cw-input"
                  value={cleanName}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === CUSTOM_TOOL_SENTINEL) {
                      setCustomRows((prev) => ({ ...prev, [idx]: true }));
                      return;
                    }
                    patchStep(idx, { toolName: val });
                  }}
                >
                  <option value="">-- 请选择已装工具 --</option>
                  {visibleWorldGroups.map((g) => (
                    <optgroup key={g.id} label={g.label}>
                      {g.tools.map((tool) => (
                        <option key={`${g.id}:${tool}`} value={tool}>{tool}</option>
                      ))}
                    </optgroup>
                  ))}
                  <option value={CUSTOM_TOOL_SENTINEL}>✎ 手动输入其他工具名…</option>
                </select>
              )}
              <input
                type="text"
                className="cw-input"
                placeholder="用途说明（如 开吃一道菜并记账）"
                value={step.purpose}
                onChange={(e) => patchStep(idx, { purpose: e.target.value })}
              />
              <input
                type="text"
                className="cw-input"
                placeholder="参数提示（可选）"
                value={step.argsHint ?? ''}
                onChange={(e) => patchStep(idx, { argsHint: e.target.value })}
              />
              {probeReady && cleanName ? (
                <span
                  className={`cw-tool-dot ${hasTool ? 'is-found' : 'is-missing'}`}
                  title={hasTool ? '当前实例已加载此工具，可直接联调' : '当前实例未检测到此工具，请确认插件已安装启用或工具名拼写无误'}
                >
                  {hasTool ? '● 已检测到' : '○ 未检测到'}
                </span>
              ) : (
                <span />
              )}
              <button
                type="button"
                className="cw-btn is-danger is-sm"
                onClick={() => removeStep(idx)}
                title="移除此工具"
              >
                <Trash2 size={12} />
              </button>
            </div>
          );
        })
      )}
    </div>
  );
}

const HIDDEN_WORLDS_KEY = 'cw_hidden_probe_worlds_v1';

function readHiddenWorldIds(): string[] {
  try {
    const raw = window.localStorage.getItem(HIDDEN_WORLDS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function capabilityDraft(capabilities: LifeCapabilitiesConfig): LifeCapabilitiesConfig {
  return {
    ...capabilities,
    slots: capabilities.slots.map(slot => ({ ...slot, promptNote: resolveBuiltinSlotNote(slot) })),
  };
}

export function CapabilitiesPanel({ petName = '她', capabilities, builtinFlags, saving, onSave }: CapabilitiesPanelProps) {
  const [draft, setDraft] = useState(() => capabilityDraft(capabilities));
  const [dirty, setDirty] = useState<boolean>(false);
  const [detectedWorlds, setDetectedWorlds] = useState<DetectedWorldInfo[]>([]);
  const [probeReady, setProbeReady] = useState<boolean>(false);
  const [probing, setProbing] = useState<boolean>(false);
  const [copiedTool, setCopiedTool] = useState<string>('');
  const [saveWarn, setSaveWarn] = useState<string>('');
  /** 整块外部工具探测面板是否展开 */
  const [probeOpen, setProbeOpen] = useState<boolean>(false);
  /** 整块事件分类管理面板是否展开 */
  const [categoriesOpen, setCategoriesOpen] = useState<boolean>(false);
  /** 整块能力槽位面板是否展开 */
  const [slotsOpen, setSlotsOpen] = useState<boolean>(true);
  /** 单个能力槽位卡片是否展开（按 slot ID 记录） */
  const [expandedSlots, setExpandedSlots] = useState<Record<string, boolean>>({});
  /** 整块自定义动作库面板是否展开 */
  const [actionsOpen, setActionsOpen] = useState<boolean>(false);
  /** 各个插件的工具列表是否展开（按 worldId 记录） */
  const [expandedWorlds, setExpandedWorlds] = useState<Record<string, boolean>>({});
  /** 一键隐藏的插件 ID 列表（持久化，联动过滤工具名下拉框） */
  const [hiddenWorldIds, setHiddenWorldIds] = useState<string[]>(() => readHiddenWorldIds());
  const lastCapsJsonRef = useRef<string>(JSON.stringify(capabilities));

  useEffect(() => {
    const incoming = JSON.stringify(capabilities);
    if (incoming !== lastCapsJsonRef.current) {
      lastCapsJsonRef.current = incoming;
      setDraft(capabilityDraft(capabilities));
      setDirty(false);
      setSaveWarn('');
    }
  }, [capabilities]);

  const probeInstalledTools = useCallback(async () => {
    setProbing(true);
    try {
      const resp = await fetch('/api/worlds', { cache: 'no-store' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = (await resp.json()) as { worlds?: unknown[] } | unknown[];
      const rawList = Array.isArray(json)
        ? json
        : Array.isArray((json as { worlds?: unknown[] })?.worlds)
          ? (json as { worlds: unknown[] }).worlds
          : [];
      const parsed: DetectedWorldInfo[] = [];
      for (const item of rawList) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        const id = typeof obj.id === 'string' ? obj.id : '';
        if (!id) continue;
        const label = typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim() : id;
        const status = typeof obj.status === 'string' ? obj.status : 'unknown';
        const tools = Array.isArray(obj.tools)
          ? obj.tools.filter((t): t is string => typeof t === 'string' && Boolean(t.trim()))
          : [];
        parsed.push({ id, label, status, tools });
      }
      setDetectedWorlds(parsed);
      setProbeReady(true);
    } catch {
      setProbeReady(false);
    } finally {
      setProbing(false);
    }
  }, []);

  useEffect(() => {
    void probeInstalledTools();
  }, [probeInstalledTools]);

  const externalWorlds = useMemo(
    () => detectedWorlds.filter((w) => w.id !== 'chaomuwen-xishuwen' && w.tools.length > 0),
    [detectedWorlds],
  );

  const detectedToolSet = useMemo(() => {
    const set = new Set<string>();
    for (const w of detectedWorlds) {
      if (w.status === 'active' || w.status === 'online' || w.status === 'unknown') {
        for (const t of w.tools) set.add(t);
      }
    }
    return set;
  }, [detectedWorlds]);

  const hiddenWorldSet = useMemo(() => new Set(hiddenWorldIds), [hiddenWorldIds]);

  const toggleHideWorld = (worldId: string) => {
    setHiddenWorldIds((prev) => {
      const exists = prev.includes(worldId);
      const next = exists ? prev.filter((id) => id !== worldId) : [...prev, worldId];
      try {
        window.localStorage.setItem(HIDDEN_WORLDS_KEY, JSON.stringify(next));
      } catch {
        // 忽略本地存储写入失败
      }
      if (!exists) {
        setExpandedWorlds((m) => ({ ...m, [worldId]: false }));
      }
      return next;
    });
  };

  const restoreAllHiddenWorlds = () => {
    setHiddenWorldIds([]);
    try {
      window.localStorage.removeItem(HIDDEN_WORLDS_KEY);
    } catch {
      // 忽略本地存储写入失败
    }
  };

  const toggleExpandWorld = (worldId: string) => {
    setExpandedWorlds((prev) => ({ ...prev, [worldId]: !prev[worldId] }));
  };

  const visibleWorldGroups = useMemo(
    () => externalWorlds
      .filter((w) => !hiddenWorldSet.has(w.id))
      .map((w) => ({ id: w.id, label: w.label, tools: w.tools })),
    [externalWorlds, hiddenWorldSet],
  );

  const allExternalTools = useMemo(() => {
    const list: Array<{ tool: string; worldLabel: string }> = [];
    const seen = new Set<string>();
    for (const w of visibleWorldGroups) {
      for (const tool of w.tools) {
        if (seen.has(tool)) continue;
        seen.add(tool);
        list.push({ tool, worldLabel: w.label });
      }
    }
    return list;
  }, [visibleWorldGroups]);

  const totalExternalToolCount = useMemo(
    () => externalWorlds.reduce((sum, w) => sum + w.tools.length, 0),
    [externalWorlds],
  );

  const hiddenExternalCount = useMemo(
    () => externalWorlds.filter((w) => hiddenWorldSet.has(w.id)).length,
    [externalWorlds, hiddenWorldSet],
  );

  const copyTimerRef = useRef<number | null>(null);

  const copyToolName = (name: string) => {
    setCopiedTool(name);
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(name).catch(() => {});
    }
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      setCopiedTool((cur) => (cur === name ? '' : cur));
    }, 1800);
  };

  useEffect(() => () => {
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
  }, []);

  const updateCategory = (idx: number, patch: Partial<PlanCategoryDef>) => {
    setDraft((prev) => ({
      ...prev,
      categories: prev.categories.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
    }));
    setDirty(true);
  };

  const addCategory = () => {
    const id = `cat_${Date.now().toString(36).slice(-5)}`;
    setDraft((prev) => ({
      ...prev,
      categories: [
        ...prev.categories,
        {
          id,
          label: '新事件分类',
          color: 'rose',
          behavior: 'free',
          allowFreeWake: true,
          keywords: [],
          momentIntro: '',
          builtin: false,
        },
      ],
    }));
    setCategoriesOpen(true);
    setDirty(true);
  };

  const removeCategory = (idx: number) => {
    setDraft((prev) => {
      const target = prev.categories[idx];
      if (!target || target.builtin) return prev;
      return {
        ...prev,
        categories: prev.categories.filter((_, i) => i !== idx),
        slots: prev.slots.map((s) => ({
          ...s,
          triggerCategories: (s.triggerCategories ?? []).filter((cid) => cid !== target.id),
        })),
      };
    });
    setDirty(true);
  };

  const toggleExpandSlot = (slotId: string) => {
    setExpandedSlots((prev) => ({ ...prev, [slotId]: !prev[slotId] }));
  };

  const updateSlot = (idx: number, patch: Partial<CapabilitySlotConfig>) => {
    setDraft((prev) => ({
      ...prev,
      slots: prev.slots.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    }));
    setDirty(true);
  };

  const addCustomSlot = () => {
    const id = `slot_${Date.now().toString(36).slice(-5)}`;
    setDraft((prev) => ({
      ...prev,
      slots: [
        ...prev.slots,
        {
          slot: id,
          label: '新建能力槽位',
          description: '自定义外部插件能力槽位，可按触发时机与绑定分类自动生效。',
          provider: 'external',
          builtin: false,
          builtinAvailable: false,
          triggerStages: ['moment', 'free'],
          triggerCategories: [],
          priority: 'primary',
          prepareTools: [],
          executeTools: [],
          promptNote: '',
        },
      ],
    }));
    setSlotsOpen(true);
    setExpandedSlots((prev) => ({ ...prev, [id]: true }));
    setDirty(true);
  };

  const removeCustomSlot = (idx: number) => {
    setDraft((prev) => {
      const target = prev.slots[idx];
      if (!target || target.builtin) return prev;
      return {
        ...prev,
        slots: prev.slots.filter((_, i) => i !== idx),
      };
    });
    setDirty(true);
  };

  const toggleSlotStage = (idx: number, stage: CapabilityTriggerStage) => {
    const cur = draft.slots[idx]?.triggerStages ?? [];
    const next = cur.includes(stage) ? cur.filter((x) => x !== stage) : [...cur, stage];
    updateSlot(idx, { triggerStages: next });
  };

  const toggleSlotCategory = (idx: number, catId: string) => {
    const cur = draft.slots[idx]?.triggerCategories ?? [];
    const next = cur.includes(catId) ? cur.filter((x) => x !== catId) : [...cur, catId];
    updateSlot(idx, { triggerCategories: next });
  };

  const categoryLabelMap = useMemo(
    () => new Map((draft.categories ?? []).map((c) => [c.id, c.label])),
    [draft.categories],
  );

  const updateAction = (idx: number, patch: Partial<CustomActivityAction>) => {
    setDraft((prev) => ({
      ...prev,
      actions: prev.actions.map((a, i) => (i === idx ? { ...a, ...patch } : a)),
    }));
    setDirty(true);
  };

  const addAction = () => {
    const id = `act-${Date.now().toString(36).slice(-5)}`;
    setDraft((prev) => ({
      ...prev,
      actions: [
        ...prev.actions,
        {
          id,
          name: '新的自定义活动',
          category: 'entertainment',
          enabled: true,
          dayTypes: [],
          timeWindows: [],
          description: '',
          tools: [],
          cooldownHours: 12,
          weight: 3,
        },
      ],
    }));
    setDirty(true);
  };

  const removeAction = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      actions: prev.actions.filter((_, i) => i !== idx),
    }));
    setDirty(true);
  };

  const handleSave = async () => {
    const seenCatIds = new Set<string>();
    for (const c of draft.categories ?? []) {
      const cleanId = c.id.trim();
      if (!cleanId) {
        setSaveWarn(`事件分类「${c.label || '未命名'}」缺少英文 ID，请填写后再保存。`);
        return;
      }
      if (seenCatIds.has(cleanId)) {
        setSaveWarn(`事件分类 ID「${cleanId}」重复，请改成唯一的 ID 后再保存。`);
        return;
      }
      seenCatIds.add(cleanId);
    }
    const seenSlotIds = new Set<string>();
    for (const s of draft.slots) {
      const cleanSlot = s.slot.trim();
      if (!cleanSlot) {
        setSaveWarn(`能力槽位「${s.label || '未命名'}」缺少英文 ID，请填写后再保存。`);
        return;
      }
      if (seenSlotIds.has(cleanSlot)) {
        setSaveWarn(`能力槽位 ID「${cleanSlot}」重复，请改成唯一的 ID 后再保存。`);
        return;
      }
      seenSlotIds.add(cleanSlot);
    }
    const emptySlots: string[] = [];
    for (const s of draft.slots) {
      if (s.provider !== 'external') continue;
      const hasEmpty = [...s.prepareTools, ...s.executeTools].some((t) => !t.toolName.trim());
      if (hasEmpty) emptySlots.push(s.label);
    }
    const emptyActions = draft.actions
      .filter((a) => a.tools.some((t) => !t.toolName.trim()))
      .map((a) => a.name);
    if (emptySlots.length > 0 || emptyActions.length > 0) {
      const names = [...emptySlots, ...emptyActions].join('、');
      setSaveWarn(`以下条目里存在未填「工具名」的空步骤：${names}。请先填好工具名或点右侧删除空行后再保存，避免被自动清理。`);
      return;
    }
    setSaveWarn('');
    await onSave(draft);
    setDirty(false);
  };

  return (
    <div className="cw-stack">
      <div
        className="cw-banner"
        style={{
          position: 'sticky',
          top: 8,
          zIndex: 20,
          background: 'color-mix(in srgb, var(--cw-surface) 94%, transparent)',
          backdropFilter: 'blur(8px)',
          border: `1px solid ${dirty ? 'var(--cw-accent)' : 'var(--cw-border)'}`,
          color: 'var(--cw-ink-2)',
          boxShadow: dirty ? '0 6px 20px rgba(0, 0, 0, 0.12)' : '0 2px 10px rgba(0, 0, 0, 0.05)',
        }}
      >
        <span>
          {dirty ? (
            <b style={{ color: 'var(--cw-accent-strong)' }}>你有未保存的口子修改，改完记得点右侧保存~</b>
          ) : (
            <>每个标准能力槽位可单独选择<b>关闭、外部插件工具或可用的内置模块</b>，同时只生效一个来源。</>
          )}
        </span>
        <button
          type="button"
          className="cw-btn is-primary is-sm"
          disabled={saving}
          onClick={() => void handleSave()}
        >
          <Save size={13} /> {saving ? '保存中…' : dirty ? '保存全部口子 *' : '保存全部口子'}
        </button>
      </div>

      {saveWarn && <div className="cw-banner is-error">{saveWarn}</div>}

      {/* 当前实例已加载的外部插件工具实时探测（整块可折叠 + 单插件可折叠与一键隐藏联动下拉框） */}
      <section className="cw-card cw-stack-sm">
        <div
          className="cw-card-head"
          style={{ marginBottom: probeOpen ? 2 : 0, cursor: 'pointer', userSelect: 'none' }}
          onClick={() => setProbeOpen((v) => !v)}
        >
          <h3 className="cw-card-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {probeOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            <Plug size={14} /> 当前实例已检测到的外部插件工具
            {probeReady && (
              <span className="cw-pill tone-ok">
                {externalWorlds.length} 个插件 · 下拉可选 {allExternalTools.length}/{totalExternalToolCount} 个工具
              </span>
            )}
            {hiddenExternalCount > 0 && (
              <span className="cw-pill">已隐藏 {hiddenExternalCount} 个插件</span>
            )}
          </h3>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }} onClick={(e) => e.stopPropagation()}>
            {hiddenExternalCount > 0 && (
              <button
                type="button"
                className="cw-btn is-ghost is-sm"
                onClick={restoreAllHiddenWorlds}
              >
                <Eye size={12} /> 全部显示
              </button>
            )}
            <button
              type="button"
              className="cw-btn is-ghost is-sm"
              disabled={probing}
              onClick={() => void probeInstalledTools()}
            >
              <RefreshCw size={12} /> {probing ? '探测中…' : '重新探测'}
            </button>
          </div>
        </div>

        {probeOpen && (
          !probeReady ? (
            <div style={{ fontSize: 12.5, color: 'var(--cw-ink-3)' }}>
              未能读取宿主插件列表（不影响手填工具名，点「重新探测」可重试）。
            </div>
          ) : externalWorlds.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--cw-ink-2)' }}>
              当前实例只加载了本插件，暂未检测到其他外部工具插件。装好外部插件并启用后，点右上角「重新探测」就会自动列出全部可用工具名，下方输入框也能直接下拉选用。
            </div>
          ) : (
            <div className="cw-stack-sm" style={{ gap: 8 }}>
              <div style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>
                点击插件行可展开/折叠工具列表；点击工具名可复制；对不需要的插件点「隐藏工具」，会同步从下方工具名下拉框中过滤掉。
                {copiedTool && <b style={{ marginLeft: 8, color: 'var(--cw-accent-strong)' }}>已复制：{copiedTool}</b>}
              </div>
              {externalWorlds.map((w) => {
                const isHidden = hiddenWorldSet.has(w.id);
                const isExpanded = Boolean(expandedWorlds[w.id]) && !isHidden;
                return (
                  <div
                    key={w.id}
                    style={{
                      padding: '9px 11px',
                      borderRadius: 'var(--cw-radius-sm)',
                      background: 'var(--cw-surface-muted)',
                      border: '1px solid var(--cw-border)',
                      opacity: isHidden ? 0.9 : 1,
                      display: 'grid',
                      gap: isExpanded ? 8 : 0,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        flexWrap: 'wrap',
                        cursor: isHidden ? 'default' : 'pointer',
                        userSelect: 'none',
                      }}
                      onClick={() => {
                        if (!isHidden) toggleExpandWorld(w.id);
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                        {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                        <b style={{ fontSize: 13 }}>{w.label}</b>
                        <span className="cw-tag">{w.id}</span>
                        <span className={`cw-pill ${w.status === 'active' ? 'tone-ok' : ''}`}>{w.status}</span>
                        <span className="cw-time">{w.tools.length} 个工具</span>
                        {isHidden && <span className="cw-tag">已从下拉隐藏</span>}
                      </div>
                      <button
                        type="button"
                        className="cw-btn is-ghost is-sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleHideWorld(w.id);
                        }}
                        title={isHidden ? '恢复在探测区与下方工具名下拉框中显示该插件的工具' : '一键隐藏该插件的所有工具，并从下方工具名下拉框中过滤'}
                      >
                        {isHidden ? <><Eye size={12} /> 显示工具</> : <><EyeOff size={12} /> 隐藏工具</>}
                      </button>
                    </div>
                    {isExpanded && (
                      <div className="cw-tag-row">
                        {w.tools.map((tool) => (
                          <button
                            key={tool}
                            type="button"
                            className="cw-chip"
                            style={{ padding: '2px 8px', fontSize: 11.5 }}
                            onClick={() => copyToolName(tool)}
                            title="点击复制工具名"
                          >
                            {tool}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        )}
      </section>

      {/* 日程事件分类配置（可折叠 + 自由新增/修改分类与自由时间轻唤开关） */}
      <section className="cw-card cw-stack-sm">
        <div
          className="cw-card-head"
          style={{ marginBottom: categoriesOpen ? 4 : 0, cursor: 'pointer', userSelect: 'none' }}
          onClick={() => setCategoriesOpen((v) => !v)}
        >
          <h3 className="cw-card-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {categoriesOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            <Tags size={14} /> 日程事件分类配置
            <span className="cw-pill">共 {(draft.categories ?? []).length} 个分类</span>
          </h3>
          <div style={{ display: 'flex', gap: 6 }} onClick={(e) => e.stopPropagation()}>
            <button type="button" className="cw-btn is-sm" onClick={addCategory}>
              <Plus size={13} /> 新增事件分类
            </button>
          </div>
        </div>

        {categoriesOpen && (
          <div className="cw-stack-sm" style={{ gap: 8 }}>
            <div style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>
              内置 7 个基础分类可改名、换色与改轻唤策略；你也可以自由新增分类（如「追番刷B站」「练歌K歌」），再到下方能力槽位勾选绑定，到点自动触发对应提示词。
            </div>
            {(draft.categories ?? []).map((cat, idx) => (
              <div
                key={`cat-row-${idx}`}
                style={{
                  padding: '11px 13px',
                  borderRadius: 'var(--cw-radius-sm)',
                  background: 'var(--cw-surface-muted)',
                  border: '1px solid var(--cw-border)',
                  display: 'grid',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className={`cw-color-dot tone-${cat.color}`} />
                  <input
                    type="text"
                    className="cw-input"
                    style={{ width: 130, fontWeight: 600 }}
                    placeholder="分类显示名"
                    value={cat.label}
                    onChange={(e) => updateCategory(idx, { label: e.target.value })}
                  />
                  {cat.builtin ? (
                    <span className="cw-tag">{cat.id} · 内置</span>
                  ) : (
                    <input
                      type="text"
                      className="cw-input"
                      style={{ width: 130 }}
                      placeholder="英文ID（如 bilibili）"
                      value={cat.id}
                      onChange={(e) => {
                        const nextId = e.target.value.replace(/[^\w-]/g, '').slice(0, 32);
                        const oldId = cat.id;
                        setDraft((prev) => ({
                          ...prev,
                          categories: prev.categories.map((c, i) => (i === idx ? { ...c, id: nextId } : c)),
                          slots: oldId && nextId
                            ? prev.slots.map((s) => ({
                                ...s,
                                triggerCategories: (s.triggerCategories ?? []).map((cid) => (cid === oldId ? nextId : cid)),
                              }))
                            : prev.slots,
                        }));
                        setDirty(true);
                      }}
                    />
                  )}
                  <select
                    className="cw-input"
                    style={{ width: 100 }}
                    value={cat.color}
                    onChange={(e) => updateCategory(idx, { color: e.target.value as CategoryColorToken })}
                  >
                    {(Object.keys(CAT_COLOR_LABELS) as CategoryColorToken[]).map((col) => (
                      <option key={col} value={col}>{CAT_COLOR_LABELS[col]}</option>
                    ))}
                  </select>
                  <select
                    className="cw-input"
                    style={{ width: 108 }}
                    value={cat.behavior}
                    onChange={(e) => updateCategory(idx, { behavior: e.target.value as CategoryBehavior })}
                  >
                    {(Object.keys(CAT_BEHAVIOR_LABELS) as CategoryBehavior[]).map((b) => (
                      <option key={b} value={b}>{CAT_BEHAVIOR_LABELS[b]}</option>
                    ))}
                  </select>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={cat.allowFreeWake}
                      onChange={(e) => updateCategory(idx, { allowFreeWake: e.target.checked })}
                    />
                    允许自由时间轻唤
                  </label>
                  {!cat.builtin && (
                    <button
                      type="button"
                      className="cw-btn is-danger is-sm"
                      style={{ marginLeft: 'auto' }}
                      onClick={() => removeCategory(idx)}
                      title="删除此自建分类"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(160px, 1fr) minmax(160px, 1fr)', gap: 8 }}>
                  <input
                    type="text"
                    className="cw-input"
                    placeholder="自动归类关键词（逗号分隔，如 B站,追番,看番）"
                    value={(cat.keywords ?? []).join(', ')}
                    onChange={(e) =>
                      updateCategory(idx, {
                        keywords: e.target.value.split(/[,，、\s]+/).map((x) => x.trim()).filter(Boolean),
                      })
                    }
                  />
                  <input
                    type="text"
                    className="cw-input"
                    placeholder="切入该分类时的开场导语（可选，如「到追番时间啦！」）"
                    value={cat.momentIntro ?? ''}
                    onChange={(e) => updateCategory(idx, { momentIntro: e.target.value })}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 标准与自建能力槽位（整块可折叠 + 单槽位可折叠 + 触发时机 & 分类绑定） */}
      <section className="cw-card cw-stack-sm">
        <div
          className="cw-card-head"
          style={{ marginBottom: slotsOpen ? 4 : 0, cursor: 'pointer', userSelect: 'none' }}
          onClick={() => setSlotsOpen((v) => !v)}
        >
          <h3 className="cw-card-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {slotsOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            <Blocks size={14} /> 能力槽位与分类绑定
            <span className="cw-pill tone-ok">
              已启用 {draft.slots.filter((s) => !(s.slot === 'neighborhood' && s.builtin && !builtinFlags?.neighborhood) && s.provider !== 'off').length}/
              {draft.slots.filter((s) => !(s.slot === 'neighborhood' && s.builtin && !builtinFlags?.neighborhood)).length}
            </span>
          </h3>
          <div style={{ display: 'flex', gap: 6 }} onClick={(e) => e.stopPropagation()}>
            <button type="button" className="cw-btn is-sm" onClick={addCustomSlot}>
              <Plus size={13} /> 新建能力槽位
            </button>
          </div>
        </div>

        {slotsOpen && (
          <div className="cw-stack-sm">
            {draft.slots.map((slot, idx) => {
              if (slot.slot === 'neighborhood' && slot.builtin && !builtinFlags?.neighborhood) return null;
              const isExpanded = Boolean(expandedSlots[slot.slot]);
              const stages = slot.triggerStages ?? [];
              const boundCats = slot.triggerCategories ?? [];
              const builtinPreview = BUILTIN_SLOT_PREVIEWS[slot.slot];
              const builtinReady = builtinPreview ? Boolean(builtinFlags?.[builtinPreview.flagKey]) : false;
              return (
                <div
                  key={`slot-row-${idx}`}
                  style={{
                    padding: '13px 15px',
                    borderRadius: 'var(--cw-radius-md)',
                    background: 'var(--cw-surface-muted)',
                    border: `1px solid ${slot.provider !== 'off' ? 'var(--cw-accent)' : 'var(--cw-border)'}`,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      flexWrap: 'wrap',
                      cursor: 'pointer',
                      userSelect: 'none',
                    }}
                    onClick={() => toggleExpandSlot(slot.slot)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap', minWidth: 0 }}>
                      {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      <b>{slot.label}</b>
                      <span className="cw-tag">{slot.slot}</span>
                      <span className={`cw-pill ${slot.provider === 'external' ? 'tone-ok' : slot.provider === 'builtin' ? (builtinReady ? 'tone-accent' : 'tone-warn') : ''}`}>
                        {slot.provider === 'external'
                          ? '外部工具已接入'
                          : slot.provider === 'builtin'
                            ? (builtinReady ? (slot.slot === 'dining' ? '朝暮小灶已接管' : slot.slot === 'neighborhood' ? '朝暮邻里已接管' : '内置能力接管') : '内置待开启')
                            : '未启用'}
                      </span>
                      <span className="cw-time">
                        时机 {stages.length} · 分类 {boundCats.length === 0 ? '不限(非睡眠)' : boundCats.map((cid) => categoryLabelMap.get(cid) || cid).join('/')}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }} onClick={(e) => e.stopPropagation()}>
                      <select
                        className="cw-input"
                        style={{ width: 155 }}
                        value={slot.provider}
                        onChange={(e) => {
                          const nextMode = e.target.value as CapabilityProviderMode;
                          const patch: Partial<CapabilitySlotConfig> = { provider: nextMode };
                          if (nextMode === 'external' && (builtinPreview?.flagKey === 'outing' || builtinPreview?.flagKey === 'dining')
                            && slot.promptNote === builtinPreview.defaultNote) {
                            patch.promptNote = '';
                          }
                          if (nextMode === 'builtin' && builtinPreview) {
                            patch.promptNote = resolveBuiltinSlotNote({ ...slot, provider: 'builtin' });
                          }
                          updateSlot(idx, patch);
                          if (nextMode === 'external' || nextMode === 'builtin') {
                            setExpandedSlots((prev) => ({ ...prev, [slot.slot]: true }));
                          }
                        }}
                      >
                        <option value="off">未启用（留口子）</option>
                        <option value="external">外接第三方工具</option>
                        {slot.builtinAvailable && (
                          <option value="builtin">
                            {builtinReady ? '使用内置能力' : '使用内置能力（需配置页启用）'}
                          </option>
                        )}
                      </select>
                      {!slot.builtin && (
                        <button
                          type="button"
                          className="cw-btn is-danger is-sm"
                          onClick={() => removeCustomSlot(idx)}
                          title="删除此自建能力槽位"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="cw-stack-sm" style={{ gap: 11, marginTop: 11, paddingTop: 11, borderTop: '1px dashed var(--cw-border)' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: slot.builtin ? 'minmax(140px, 210px) minmax(180px, 1fr)' : 'minmax(120px, 160px) minmax(130px, 190px) minmax(160px, 1fr)', gap: 8 }}>
                        {!slot.builtin && (
                          <input
                            type="text"
                            className="cw-input"
                            placeholder="自定义槽位ID（如 bili）"
                            value={slot.slot}
                            onChange={(e) => {
                              const nextSlotId = e.target.value.replace(/[^\w-]/g, '').slice(0, 40);
                              const oldSlotId = slot.slot;
                              updateSlot(idx, { slot: nextSlotId });
                              setExpandedSlots((prev) => {
                                const nextMap = { ...prev, [nextSlotId]: true };
                                if (oldSlotId !== nextSlotId) delete nextMap[oldSlotId];
                                return nextMap;
                              });
                            }}
                          />
                        )}
                        <input
                          type="text"
                          className="cw-input"
                          placeholder="槽位显示名称"
                          value={slot.label}
                          onChange={(e) => updateSlot(idx, { label: e.target.value })}
                        />
                        <input
                          type="text"
                          className="cw-input"
                          placeholder="槽位用途说明"
                          value={slot.description}
                          onChange={(e) => updateSlot(idx, { description: e.target.value })}
                        />
                      </div>

                      {/* 何时触发（4 个生命周期时机多选） */}
                      <div className="cw-stack-sm" style={{ gap: 5 }}>
                        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--cw-ink-2)' }}>何时触发此槽位（多选）</div>
                        <div className="cw-chips">
                          {(Object.keys(TRIGGER_STAGE_LABELS) as CapabilityTriggerStage[]).map((st) => {
                            const active = stages.includes(st);
                            return (
                              <button
                                key={st}
                                type="button"
                                className={`cw-chip${active ? ' is-active' : ''}`}
                                style={{ padding: '3px 10px', fontSize: 11.5 }}
                                title={TRIGGER_STAGE_LABELS[st].hint}
                                onClick={() => toggleSlotStage(idx, st)}
                              >
                                {TRIGGER_STAGE_LABELS[st].label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* 绑定触发的事件分类 + 提示优先级 */}
                      <div className="cw-stack-sm" style={{ gap: 5 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--cw-ink-2)' }}>
                            绑定触发的事件分类（全不选 = 任意非睡眠分类均可触发）
                          </span>
                          <select
                            className="cw-input"
                            style={{ width: 150, fontSize: 12 }}
                            value={slot.priority || 'primary'}
                            onChange={(e) => updateSlot(idx, { priority: e.target.value as CapabilitySlotPriority })}
                            title="时段切换提醒里的展示分组：主推显示为本场景专属，顺带显示在下方可选联动"
                          >
                            <option value="primary">主推（本场景专属）</option>
                            <option value="secondary">顺带（可选联动）</option>
                          </select>
                        </div>
                        <div className="cw-chips">
                          {(draft.categories ?? []).map((cat) => {
                            const active = boundCats.includes(cat.id);
                            return (
                              <button
                                key={cat.id}
                                type="button"
                                className={`cw-chip${active ? ' is-active' : ''}`}
                                style={{ padding: '3px 9px', fontSize: 11.5, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                                onClick={() => toggleSlotCategory(idx, cat.id)}
                              >
                                <span className={`cw-color-dot tone-${cat.color}`} />
                                {cat.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {slot.provider === 'external' ? (
                        <>
                          <ToolStepsEditor
                            title="规划日程前调用的只读查询工具（需勾选「规划日程前」才会带出）"
                            steps={slot.prepareTools}
                            detectedTools={detectedToolSet}
                            visibleWorldGroups={visibleWorldGroups}
                            probeReady={probeReady}
                            onChange={(prepareTools) => updateSlot(idx, { prepareTools })}
                          />
                          <ToolStepsEditor
                            title="日程时段切换 / 自由时间触发时调用的动作工具链"
                            steps={slot.executeTools}
                            detectedTools={detectedToolSet}
                            visibleWorldGroups={visibleWorldGroups}
                            probeReady={probeReady}
                            onChange={(executeTools) => updateSlot(idx, { executeTools })}
                          />
                          <div>
                            <div style={{ fontSize: 12, color: 'var(--cw-ink-3)', marginBottom: 4 }}>给模型的自然语言约定（触发时直接随工具带给{petName}）</div>
                            <input
                              type="text"
                              className="cw-input"
                              value={slot.promptNote}
                              onChange={(e) => updateSlot(idx, { promptNote: e.target.value })}
                            />
                          </div>
                        </>
                      ) : slot.provider === 'builtin' ? (
                        <div className="cw-stack-sm" style={{ gap: 8 }}>
                          {!builtinReady && builtinPreview && (
                            <div
                              style={{
                                fontSize: 12,
                                padding: '8px 10px',
                                borderRadius: 'var(--cw-radius-sm)',
                                background: 'color-mix(in srgb, var(--cw-amber) 14%, var(--cw-surface))',
                                border: '1px solid color-mix(in srgb, var(--cw-amber) 45%, var(--cw-border))',
                                color: 'var(--cw-ink)',
                              }}
                            >
                              请先在「配置 → 内置能力」开启「{builtinPreview.settingName}」。开启前左侧隐藏对应页签，也不会向{petName}下发内置工具。
                            </div>
                          )}
                          {builtinPreview && (
                            <div
                              style={{
                                fontSize: 12,
                                padding: '9px 11px',
                                borderRadius: 'var(--cw-radius-sm)',
                                background: 'var(--cw-surface)',
                                border: '1px solid var(--cw-border)',
                                color: 'var(--cw-ink-2)',
                                display: 'grid',
                                gap: 4,
                              }}
                            >
                              <div><b>内置规划前工具：</b><code>{builtinPreview.prepareDesc}</code></div>
                              <div><b>内置执行期工具：</b><code>{builtinPreview.executeDesc}</code></div>
                            </div>
                          )}
                          <div>
                            <div style={{ fontSize: 12, color: 'var(--cw-ink-3)', marginBottom: 4 }}>给模型的补充约定（触发时随内置工具一并带给{petName}）</div>
                            <input
                              type="text"
                              className="cw-input"
                              value={slot.promptNote}
                              onChange={(e) => updateSlot(idx, { promptNote: e.target.value })}
                            />
                            {builtinReady && slot.slot === 'places' && builtinFlags?.outingNearby && <small>{NEARBY_SLOT_NOTE}</small>}
                          </div>
                        </div>
                      ) : (
                        <div style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>
                          当前槽位为「未启用」，把右上角切到「外接第三方工具」{slot.builtinAvailable ? '或「使用内置能力」' : ''}即可生效。
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 自定义娱乐活动动作库（可折叠） */}
      <section className="cw-card cw-stack-sm">
        <div
          className="cw-card-head"
          style={{ marginBottom: actionsOpen ? 4 : 0, cursor: 'pointer', userSelect: 'none' }}
          onClick={() => setActionsOpen((v) => !v)}
        >
          <h3 className="cw-card-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {actionsOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            <Wrench size={14} /> 自定义活动与娱乐动作库（共 {draft.actions.length} 条）
          </h3>
          <button
            type="button"
            className="cw-btn is-sm"
            onClick={(e) => {
              e.stopPropagation();
              setActionsOpen(true);
              addAction();
            }}
          >
            <Plus size={14} /> 新增活动动作
          </button>
        </div>

        {actionsOpen && (
          <div className="cw-stack-sm">
          {draft.actions.map((act, idx) => (
            <div
              key={act.id}
              style={{
                padding: '14px 16px',
                borderRadius: 'var(--cw-radius-md)',
                background: 'var(--cw-surface-muted)',
                border: '1px solid var(--cw-border)',
                opacity: act.enabled ? 1 : 0.65,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                <input
                  type="checkbox"
                  role="switch"
                  className="cw-switch"
                  checked={act.enabled}
                  onChange={(e) => updateAction(idx, { enabled: e.target.checked })}
                />
                <input
                  type="text"
                  className="cw-input"
                  style={{ width: 200, fontWeight: 600 }}
                  value={act.name}
                  onChange={(e) => updateAction(idx, { name: e.target.value })}
                />
                <select
                  className="cw-input"
                  style={{ width: 118 }}
                  value={act.category}
                  onChange={(e) => updateAction(idx, { category: e.target.value as ActionCategory })}
                >
                  {(Object.keys(ACTION_CAT_LABELS) as ActionCategory[]).map((c) => (
                    <option key={c} value={c}>{ACTION_CAT_LABELS[c]}</option>
                  ))}
                </select>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, color: 'var(--cw-ink-2)' }}>
                  冷却(h)
                  <input
                    type="number"
                    className="cw-input"
                    style={{ width: 62 }}
                    min={0}
                    max={168}
                    value={act.cooldownHours}
                    onChange={(e) => updateAction(idx, { cooldownHours: Number(e.target.value) || 0 })}
                  />
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, color: 'var(--cw-ink-2)' }}>
                  权重
                  <input
                    type="number"
                    className="cw-input"
                    style={{ width: 58 }}
                    min={1}
                    max={10}
                    value={act.weight}
                    onChange={(e) => updateAction(idx, { weight: Number(e.target.value) || 1 })}
                  />
                </label>
                <button
                  type="button"
                  className="cw-btn is-danger is-sm"
                  style={{ marginLeft: 'auto' }}
                  onClick={() => removeAction(idx)}
                >
                  <Trash2 size={13} />
                </button>
              </div>

              <div className="cw-stack-sm" style={{ gap: 8 }}>
                <input
                  type="text"
                  className="cw-input"
                  placeholder={`活动描述（给${petName}规划或挑选娱乐时参考）`}
                  value={act.description}
                  onChange={(e) => updateAction(idx, { description: e.target.value })}
                />

                <div className="cw-chips">
                  <span style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>适合时段：</span>
                  {(Object.keys(WINDOW_LABELS) as TimeWindowTag[]).map((w) => {
                    const active = act.timeWindows.includes(w);
                    return (
                      <button
                        key={w}
                        type="button"
                        className={`cw-chip${active ? ' is-active' : ''}`}
                        style={{ padding: '2px 9px', fontSize: 11.5 }}
                        onClick={() => {
                          const next = active
                            ? act.timeWindows.filter((x) => x !== w)
                            : [...act.timeWindows, w];
                          updateAction(idx, { timeWindows: next });
                        }}
                      >
                        {WINDOW_LABELS[w]}
                      </button>
                    );
                  })}
                  <span style={{ fontSize: 11.5, color: 'var(--cw-ink-3)' }}>（全不选 = 全天皆可）</span>
                </div>

                <ToolStepsEditor
                  title="玩这项活动时顺手调用的工具链（可选）"
                  steps={act.tools}
                  detectedTools={detectedToolSet}
                  visibleWorldGroups={visibleWorldGroups}
                  probeReady={probeReady}
                  onChange={(tools) => updateAction(idx, { tools })}
                />
              </div>
            </div>
          ))}
          </div>
        )}
      </section>
    </div>
  );
}
