/**
 * 朝暮温-夕拾温 · 配置中心面板（独立 settings 页签）。
 * 与工作台共用温润杂志风设计令牌与外观主题。
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Blocks,
  Brain,
  FolderOpen,
  Globe,
  MessageCircleHeart,
  RotateCcw,
  Save,
  Search,
  Sliders,
  Sparkles,
  Sun,
} from 'lucide-react';
import { toErrorMessage } from '../../api/client.ts';
import type { OutingNearbySecretStatus, SettingFieldItem, WebUiPanelContext } from '../../api/types.ts';
import { ThemePicker } from '../../theme/ThemePicker.tsx';
import { useTheme } from '../../theme/useTheme.ts';
import { MigrationSection } from './MigrationSection.tsx';
import { NeighborhoodView } from '../neighborhood/NeighborhoodView';

interface SettingSubGroup {
  id: string;
  title: string;
  hint?: string;
  /** 仅用于设置页搜索匹配的历史同义词，不直接展示在界面文案上。 */
  searchAliases?: string[];
  keys: string[];
}

interface SectionDef {
  id: string;
  name: string;
  icon: typeof Sliders;
  banner?: string;
  groups: SettingSubGroup[];
}

const SECTIONS: SectionDef[] = [
  {
    id: 'quick',
    name: '常用总览',
    icon: Sparkles,
    groups: [
      {
        id: 'quick-core',
        title: '角色与核心总开关',
        hint: '最常调整的基础称呼与主引擎开关',
        keys: ['displayName', 'lifeEngineEnabled', 'proactiveEnabled', 'memoryEnabled', 'idleActivitiesEnabled'],
      },
      {
        id: 'quick-modules',
        title: '内置生活空间开关',
        hint: '按需启停各互动模块，关闭后侧栏与工具会同步收起',
        keys: [
          'builtinRoomEnabled', 'builtinOutingEnabled', 'builtinDiningEnabled',
          'builtinWardrobeEnabled', 'builtinImggenEnabled', 'builtinLettersEnabled',
        ],
      },
    ],
  },
  {
    id: 'life',
    name: '生活与日程',
    icon: Sun,
    groups: [
      {
        id: 'life-schedule',
        title: '每日日程引擎',
        hint: '控制每日计划生成时刻、提醒频次与切段互动方式',
        keys: [
          'lifeEngineEnabled', 'lifePlanTime', 'lifeReminderPreset', 'lifeFreeSlots',
          'lifeSegmentNotifyMode', 'lifeSegmentSpeakMode', 'lifeFreeBusyCall',
        ],
      },
      {
        id: 'life-journal',
        title: '生活手记与随笔',
        hint: '定时写手记提醒、篇幅与注入上下文的字数预算',
        keys: [
          'lifeJournalReminderEnabled', 'lifeJournalReminderTime', 'lifeJournalReminderPrompt',
          'lifeJournalMaxChars', 'lifeJournalContextChars', 'journalInPrompt',
        ],
      },
      {
        id: 'life-rhythm',
        title: '作息、精力与说话风格',
        hint: '角色的睡眠窗口、精力自然衰减与日常口吻备注',
        keys: ['displayName', 'sleepStart', 'sleepEnd', 'energyDecayPerHour', 'agendaEnabled', 'idleActivitiesEnabled', 'styleNote'],
      },
    ],
  },
  {
    id: 'proactive',
    name: '主动开口',
    icon: MessageCircleHeart,
    banner: '这里收拢了全部主动开口基础开关；如需细分 8 类触发由头、挂接外部插件工具、查看决策打分或创建自定义开口规则，请打开「心理轨迹 → 主动开口」控制台。',
    groups: [
      {
        id: 'proactive-core',
        title: '开口开关与性格节奏',
        hint: '控制每天主动次数、决策方式与主动积极程度',
        keys: ['proactiveEnabled', 'proactiveDailyCap', 'proactiveDecision', 'proactiveClinginess'],
      },
      {
        id: 'proactive-guard',
        title: '打扰边界与冷却时段',
        hint: '保护刚聊完的静默窗口和夜间免打扰边界',
        keys: ['idleGateMin', 'quietStart', 'quietEnd'],
      },
      {
        id: 'proactive-cognition',
        title: '后台认知念头',
        hint: '角色在后台定期审视近况形成念头，可选择只留心里或允许自然开口',
        keys: ['cognitionMode', 'cognitionContactMode', 'cognitionIntervalMin'],
      },
      {
        id: 'proactive-heartbeat',
        title: '低频轻心跳补漏',
        hint: '长时间没有明确由头时，按空闲时长与低概率偶尔冒泡',
        keys: ['heartbeatEnabled', 'heartbeatMinIdleMinutes', 'heartbeatChancePercent'],
      },
    ],
  },
  {
    id: 'sense',
    name: '环境与感知',
    icon: Globe,
    groups: [
      {
        id: 'sense-world',
        title: '天气与节日感知',
        hint: '把所在城市的实时天气变化和节日节气带进她的生活',
        keys: ['weatherEnabled', 'weatherCity', 'holidayEnabled'],
      },
      {
        id: 'sense-screen',
        title: '桌面看屏陪伴',
        hint: '仅在你长时间没说话且确认你在电脑前时，可按需看一眼桌面',
        keys: ['screenEnabled', 'screenProbeAfterMinutes', 'screenProbeSalience', 'screenProbeIdleLimitSeconds'],
      },
      {
        id: 'sense-web',
        title: '按需联网搜索',
        hint: '查天气外的实时新闻、攻略或资料时启用',
        keys: ['webSearchEnabled', 'webSearchModel', 'webSearchMaxSearches', 'webSearchMaxTokens'],
      },
    ],
  },
  {
    id: 'builtins',
    name: '内置空间与插件',
    icon: Blocks,
    groups: [
      {
        id: 'builtins-room',
        title: '温馨小房间',
        hint: '3D 微缩盲盒、2.5D 同款轻画与「此刻」首页橱窗展示',
        keys: ['builtinRoomEnabled', 'roomShowInNow', 'room3dEnabled', 'room3dInNow'],
      },
      {
        id: 'builtins-neighborhood',
        title: '朝暮邻里（本机多宠）',
        hint: '多宠邻里配对、公共客厅与自主互动 · 重启插件后生效',
        searchAliases: ['双宠'],
        keys: ['builtinNeighborhoodEnabled', 'neighborhoodSharedDir'],
      },
      {
        id: 'builtins-outing',
        title: '漫游与周边探索',
        hint: '出门散步、手账拾物以及可选的真实周边地点搜索',
        keys: ['builtinOutingEnabled', 'outingNearbyEnabled', 'outingNearbyAnchor', 'outingNearbyRadiusKm'],
      },
      {
        id: 'builtins-dining',
        title: '朝暮小灶',
        hint: '冰箱食材、做饭共餐节奏与周边菜场联动',
        keys: ['builtinDiningEnabled', 'diningCookPace', 'diningNearbyMarketEnabled'],
      },
      {
        id: 'builtins-letters',
        title: '慢邮局与时光胶囊',
        hint: '双向长信与定时开启的未来胶囊',
        keys: ['builtinLettersEnabled'],
      },
      {
        id: 'builtins-studio',
        title: '生图工坊与衣柜素材',
        hint: '生图工具总开关以及衣柜列表传给模型的详细度',
        keys: [
          'builtinImggenEnabled', 'builtinWardrobeEnabled',
          'wardrobeListIncludeTags', 'wardrobeListIncludeSeasonsOccasions', 'wardrobeListIncludeDesc', 'wardrobeListLimit',
        ],
      },
    ],
  },
  {
    id: 'memory',
    name: '记忆与上下文',
    icon: Brain,
    groups: [
      {
        id: 'memory-core',
        title: '记忆采集与联想',
        hint: '控制记忆记录方式、自动按话题回忆与保留周期',
        keys: ['memoryEnabled', 'memoryCapture', 'memoryAutoRecallEnabled', 'memoryRetentionDays'],
      },
      {
        id: 'memory-context',
        title: '上下文注入与预算',
        hint: '调节每次聊天带入的记忆条数、心底默契排序与单段字符上限',
        keys: [
          'memoryNotesInPrompt', 'selfBeliefsInPrompt', 'selfBeliefsOrder', 'recentMemoryInPrompt',
          'memorySnippetChars', 'contextRulesMaxChars', 'userModelInPrompt', 'workingMemoryInPrompt', 'emotionEchoEnabled',
        ],
      },
      {
        id: 'memory-musing-merge',
        title: '胡思乱想与夜间整理',
        hint: '空闲碎碎念频次与夜间相似琐事合并遗忘策略',
        keys: ['musingEnabled', 'musingIdleHours', 'musingDailyCap', 'mergeEnabled', 'mergeMode', 'mergeSimilarity'],
      },
      {
        id: 'memory-tools-sync',
        title: '日志、维护工具与 GitMem 同步',
        hint: '底层排障、心理日志详细度与工作区镜像读取',
        keys: ['mindLogLevel', 'exposeMaintenanceTools', 'gitmemWorkspace', 'gitmemReadThrough'],
      },
    ],
  },
  { id: 'migration', name: '数据与迁移', icon: Archive, groups: [] },
];

const ENUM_LABELS: Record<string, string> = {
  off: '关闭',
  summary: '摘要',
  shadow: '只记录',
  act: '允许行动',
  hold: '只保留意图',
  send: '允许联系',
  quiet: '安静',
  daily: '日常',
  lively: '活跃',
  flush: '到点立刻唤醒',
  debounce: '搭车轻推',
  balanced: '经典与新感悟兼顾',
  importance: '重要度优先',
  recent: '最新感悟优先',
};

const SEGMENT_SPEAK_LABELS: Record<string, string> = {
  natural: '自然随心',
  chatty: '主动冒泡',
  quiet: '静默后台',
};

const TIME_KEYS = new Set(['quietStart', 'quietEnd', 'sleepStart', 'sleepEnd', 'lifePlanTime']);

function validateField(field: SettingFieldItem, value: unknown): string {
  const s = field.schema;
  if (s.type === 'integer' || s.type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) return '请输入有效数字';
    if (s.type === 'integer' && !Number.isInteger(value)) return '请输入整数';
    if (s.minimum !== undefined && value < s.minimum) return `最小值为 ${s.minimum}`;
    if (s.maximum !== undefined && value > s.maximum) return `最大值为 ${s.maximum}`;
    const step = s.multipleOf || s.step;
    if (step && Math.abs(value / step - Math.round(value / step)) > 1e-7) {
      return `步长为 ${step}`;
    }
  }
  if (TIME_KEYS.has(field.key) && !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(value ?? ''))) {
    return '请输入 HH:MM 格式时间';
  }
  return '';
}

interface SettingsViewProps {
  ctx: WebUiPanelContext;
}

const AMAP_LABEL = '高德地图 Web 服务 Key（可选，国内更稳更快）';

function AmapKeyRow({ ctx }: SettingsViewProps) {
  const [status, setStatus] = useState<OutingNearbySecretStatus>();
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    ctx.invoke<OutingNearbySecretStatus>('outing_nearby_secret_status')
      .then((value) => { if (active) setStatus(value); })
      .catch(() => { if (active) setError('暂时无法读取密钥状态。'); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [ctx]);

  async function save(value: string) {
    setBusy(true);
    setError('');
    try {
      setStatus(await ctx.invoke<OutingNearbySecretStatus>('outing_nearby_secret_set', [{ key: value }]));
      setKey('');
    } catch {
      setError('密钥更新失败，请稍后重试。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="cw-setting-row">
      <div className="cw-setting-copy">
        <label className="cw-setting-label" htmlFor="cw-amap-key">{AMAP_LABEL}</label>
        <div className="cw-setting-desc">密钥单独保存在本机。不填时自动使用免费的 OpenStreetMap 多源查询。</div>
        <div className="cw-setting-desc" role="status">
          {busy ? '同步中…' : status?.configured ? '已保存 ' + status.masked : status && '未配置'}
        </div>
        {error && <div role="alert">{error}</div>}
      </div>
      <div className="cw-setting-control" style={{ flexWrap: 'wrap' }}>
        <input id="cw-amap-key" type="password" className="cw-input" autoComplete="new-password"
          placeholder="输入 Web 服务 Key" value={key} disabled={busy} onChange={(e) => setKey(e.target.value)} />
        <button type="button" className="cw-btn is-sm is-primary" disabled={busy || !key.trim()}
          onClick={() => void save(key.trim())}>保存</button>
        <button type="button" className="cw-btn is-sm" disabled={busy || !status?.configured}
          onClick={() => void save('')}>清除</button>
      </div>
    </div>
  );
}

export function SettingsView({ ctx, initialFields, initialQuery = '', initialSection = 'quick' }: SettingsViewProps & {
  initialFields?: SettingFieldItem[];
  initialQuery?: string;
  initialSection?: string;
}) {
  const theme = useTheme(ctx.memo);
  const [fields, setFields] = useState(() => new Map(initialFields?.map(item => [item.key, item])));
  const [showNeighborhood, setShowNeighborhood] = useState(false);
  const [draft, setDraft] = useState<Map<string, unknown>>(new Map());
  const [activeSectionId, setActiveSectionId] = useState(initialSection);
  const [query, setQuery] = useState(initialQuery);
  const [loading, setLoading] = useState(!initialFields);
  const [saving, setSaving] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string>('正在读取配置…');
  const [statusBad, setStatusBad] = useState<boolean>(false);

  const autoSaveTimerRef = useRef<number | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const load = useCallback(async () => {
    setLoading(true);
    setStatusBad(false);
    setStatusMsg('正在读取配置…');
    try {
      const data = await ctx.invoke<SettingFieldItem[]>('fields');
      if (ctx.signal.aborted) return;
      const map = new Map<string, SettingFieldItem>();
      for (const item of Array.isArray(data) ? data : []) {
        map.set(item.key, item);
      }
      setFields(map);
      setStatusMsg('当前设置已同步');
    } catch (err) {
      if (!ctx.signal.aborted) {
        setStatusBad(true);
        setStatusMsg(`读取失败：${toErrorMessage(err)}`);
      }
    } finally {
      if (!ctx.signal.aborted) setLoading(false);
    }
  }, [ctx]);

  useEffect(() => {
    void load();
    return () => {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [load]);

  useEffect(() => {
    if (!ctx.guardLeave) return undefined;
    const guard = ctx.guardLeave(() => (draftRef.current.size > 0 ? '还有未保存的配置修改，确定离开吗？' : null));
    return () => guard.dispose();
  }, [ctx]);

  const persist = useCallback(
    async (isAuto: boolean, targetDraft?: Map<string, unknown>) => {
      const currentDraft = targetDraft ?? draftRef.current;
      if (saving || currentDraft.size === 0) return;

      const grouped = new Map<string, Record<string, unknown>>();
      for (const [key, value] of currentDraft.entries()) {
        const field = fields.get(key);
        if (!field) continue;
        const problem = validateField(field, value);
        if (problem) {
          setStatusBad(true);
          setStatusMsg(`${field.schema.title} · ${problem}`);
          return;
        }
        const bucket = grouped.get(field.group) ?? {};
        bucket[field.path] = value;
        grouped.set(field.group, bucket);
      }

      const payload = Array.from(grouped.entries()).map(([group, values]) => ({ group, values }));
      setSaving(true);
      setStatusBad(false);
      setStatusMsg(isAuto ? '自动保存中…' : '正在保存修改…');

      try {
        await ctx.invoke('save', [payload]);
        if (ctx.signal.aborted) return;
        setFields((prev) => {
          const next = new Map(prev);
          for (const [key, val] of currentDraft.entries()) {
            const old = next.get(key);
            if (old) next.set(key, { ...old, value: val });
          }
          return next;
        });
        setDraft(new Map());
        setStatusBad(false);
        setStatusMsg('修改已保存');
        await ctx.refresh?.();
      } catch (err) {
        if (!ctx.signal.aborted) {
          setStatusBad(true);
          setStatusMsg(`保存失败：${toErrorMessage(err)}`);
        }
      } finally {
        if (!ctx.signal.aborted) setSaving(false);
      }
    },
    [ctx, fields, saving],
  );

  const updateValue = (field: SettingFieldItem, nextValue: unknown) => {
    const nextDraft = new Map(draftRef.current);
    if (Object.is(nextValue, field.value)) {
      nextDraft.delete(field.key);
    } else {
      nextDraft.set(field.key, nextValue);
    }
    setDraft(nextDraft);

    const problem = validateField(field, nextValue);
    if (problem) {
      setStatusBad(true);
      setStatusMsg(`${field.schema.title} · ${problem}`);
    } else {
      setStatusBad(false);
      setStatusMsg(nextDraft.size > 0 ? `${nextDraft.size} 项待保存` : '当前设置已同步');
    }

    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    if (!problem && nextDraft.size > 0) {
      autoSaveTimerRef.current = window.setTimeout(() => {
        void persist(true, nextDraft);
      }, 750);
    }
  };

  const sectionGroups = useCallback(
    (section: SectionDef): SettingSubGroup[] => {
      const result: SettingSubGroup[] = [];
      for (const group of section.groups) {
        const present = group.keys.filter((k) => fields.has(k));
        if (present.length > 0) {
          result.push({ ...group, keys: present });
        }
      }
      if (section.id === 'memory') {
        const assigned = new Set(SECTIONS.flatMap((s) => s.groups.flatMap((g) => g.keys)));
        const rest: string[] = [];
        for (const key of fields.keys()) {
          if (!assigned.has(key)) rest.push(key);
        }
        if (rest.length > 0) {
          result.push({ id: 'extra-other', title: '其他设置项', keys: rest });
        }
      }
      return result;
    },
    [fields],
  );

  const activeSection = useMemo(
    () => SECTIONS.find((s) => s.id === activeSectionId) ?? SECTIONS[0],
    [activeSectionId],
  );

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    const out: Array<{ section: SectionDef; groupTitle: string; keys: string[] }> = [];
    const seenKeys = new Set<string>();
    for (const sec of SECTIONS.slice(1)) {
      for (const grp of sectionGroups(sec)) {
        const matched = grp.keys.filter((k) => {
          if (seenKeys.has(k)) return false;
          const f = fields.get(k);
          if (!f) return false;
          const text = `${sec.name} ${grp.title} ${grp.hint || ''} ${(grp.searchAliases ?? []).join(' ')} ${k} ${f.schema.title} ${f.schema.description || ''}`.toLowerCase();
          return text.includes(q) || (k === 'outingNearbyEnabled' && AMAP_LABEL.toLowerCase().includes(q));
        });
        if (matched.length > 0) {
          matched.forEach((k) => seenKeys.add(k));
          out.push({ section: sec, groupTitle: grp.title, keys: matched });
        }
      }
    }
    return out;
  }, [query, sectionGroups, fields]);

  const outingEnabled = draft.get('builtinOutingEnabled') ?? fields.get('builtinOutingEnabled')?.value;
  const diningEnabled = draft.get('builtinDiningEnabled') ?? fields.get('builtinDiningEnabled')?.value;
  const renderRow = (field: SettingFieldItem) => {
    if (field.key.startsWith('dining') && diningEnabled !== true) return null;
    if (field.key.startsWith('outingNearby') && outingEnabled !== true) return null;
    const value = draft.has(field.key) ? draft.get(field.key) : field.value;
    const s = field.schema;
    const enumLabels: Record<string, string> = field.key === 'diningCookPace' ? { light: '轻快互动', guided: '四步下厨' }
      : field.key === 'lifeSegmentSpeakMode' ? SEGMENT_SPEAK_LABELS : ENUM_LABELS;
    const inputId = `cw-set-${field.key}`;
    const isNumeric = s.type === 'number' || s.type === 'integer';
    const isDirty = draft.has(field.key);

    const row = (
      <div key={field.key} className="cw-setting-row">
        <div className="cw-setting-copy">
          <label className="cw-setting-label" htmlFor={inputId}>
            {s.title}
            {isDirty && (
              <span className="cw-pill tone-accent" style={{ marginLeft: 8 }}>
                已修改
              </span>
            )}
            {s['x-hot'] === false && (
              <span className="cw-pill" style={{ marginLeft: 8 }}>
                需重启生效
              </span>
            )}
          </label>
          {s.description && <div className="cw-setting-desc">{s.description}</div>}
          {field.key === 'builtinNeighborhoodEnabled' && <div className="cw-setting-desc">
            {value === true ? <button className="cw-btn is-sm" type="button" disabled={isDirty || saving}
              onClick={() => setShowNeighborhood(true)}>打开朝暮邻里工作台</button>
              : '默认关闭零开销；开启并重启插件后即可与本机其他实例配对串门'}
          </div>}
        </div>

        <div className="cw-setting-control">
          {s.enum ? (
            <select
              id={inputId}
              value={String(value ?? '')}
              onChange={(e) => updateValue(field, e.target.value)}
            >
              {Array.from(new Set([...s.enum, value].filter((v) => v !== null && v !== undefined))).map(
                (opt) => (
                  <option key={String(opt)} value={String(opt)}>
                    {enumLabels[String(opt)] || String(opt)}
                  </option>
                ),
              )}
            </select>
          ) : s.type === 'boolean' ? (
            <input
              id={inputId}
              type="checkbox"
              role="switch"
              className="cw-switch"
              checked={value === true}
              onChange={(e) => updateValue(field, e.target.checked)}
            />
          ) : field.key === 'styleNote' ? (
            <textarea
              id={inputId}
              value={String(value ?? '')}
              onChange={(e) => updateValue(field, e.target.value)}
            />
          ) : (
            <input
              id={inputId}
              className="cw-input"
              type={isNumeric ? 'number' : TIME_KEYS.has(field.key) ? 'time' : 'text'}
              min={isNumeric ? s.minimum : undefined}
              max={isNumeric ? s.maximum : undefined}
              step={isNumeric ? s.multipleOf || s.step || (s.type === 'integer' ? 1 : 'any') : undefined}
              value={value === null || value === undefined ? '' : String(value)}
              onChange={(e) => {
                if (isNumeric) {
                  updateValue(field, e.target.value === '' ? NaN : e.target.valueAsNumber);
                } else {
                  updateValue(field, e.target.value);
                }
              }}
            />
          )}

          {s['x-suffix'] && (
            <span style={{ fontSize: 12, color: 'var(--cw-ink-3)', whiteSpace: 'nowrap' }}>
              {s['x-suffix']}
            </span>
          )}

          {s['x-path'] && ctx.pickPath && (
            <button
              type="button"
              className="cw-btn is-sm"
              onClick={async () => {
                try {
                  const selected = await ctx.pickPath?.({
                    ...s['x-path'],
                    title: s.title,
                    currentPath: String(value || '') || undefined,
                  });
                  if (selected && !ctx.signal.aborted) {
                    updateValue(field, selected);
                  }
                } catch (err) {
                  setStatusBad(true);
                  setStatusMsg(toErrorMessage(err));
                }
              }}
            >
              <FolderOpen size={13} /> 浏览
            </button>
          )}
        </div>
      </div>
    );
    return field.key === 'outingNearbyEnabled'
      ? <Fragment key={field.key}>{row}<AmapKeyRow ctx={ctx} /></Fragment>
      : row;
  };

  const showMigration = activeSection.id === 'migration' && searchResults === null;

  if (showNeighborhood && fields.get('builtinNeighborhoodEnabled')?.value === true) {
    return <div className="cw-root" data-theme={theme.resolved} data-skin={theme.skin}>
      <div className="cw-nb-settings">
        <header className="cw-settings-head">
          <button type="button" className="cw-btn is-sm" onClick={() => setShowNeighborhood(false)}>
            <ArrowLeft size={14} />返回配置中心
          </button>
          <h2 className="cw-page-title">朝暮邻里</h2>
          <ThemePicker theme={theme} compact />
        </header>
        <div className="cw-settings-body"><NeighborhoodView ctx={ctx} /></div>
      </div>
    </div>;
  }

  return (
    <div className="cw-root" data-theme={theme.resolved} data-skin={theme.skin}>
      <div className="cw-settings-shell">
        <nav className="cw-settings-nav" aria-label="设置分组">
          {SECTIONS.map((sec) => {
            const Icon = sec.icon;
            const isActive = !query.trim() && activeSection.id === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                className={`cw-nav-item${isActive ? ' is-active' : ''}`}
                onClick={() => {
                  setActiveSectionId(sec.id);
                  setQuery('');
                }}
              >
                <span className="cw-nav-icon">
                  <Icon size={16} />
                </span>
                <span className="cw-nav-title">{sec.name}</span>
              </button>
            );
          })}
        </nav>

        <div className="cw-settings-main">
          <header className="cw-settings-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Sliders size={18} style={{ color: 'var(--cw-accent)' }} />
              <h2 className="cw-page-title">配置中心</h2>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '0 1 360px', width: '100%' }}>
              <div className="cw-search-wrap" style={{ minWidth: 160 }}>
                <span className="cw-search-icon">
                  <Search size={14} />
                </span>
                <input
                  type="search"
                  className="cw-input has-icon"
                  placeholder="搜索设置项，如「免打扰」「记忆」「天气」…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              <ThemePicker theme={theme} compact />
            </div>
          </header>

          <div className="cw-settings-body">
            {showMigration ? (
              <MigrationSection ctx={ctx} diningEnabled={fields.get('builtinDiningEnabled')?.value === true} />
            ) : loading ? (
              <div className="cw-empty">正在读取配置项…</div>
            ) : searchResults !== null ? (
              <div className="cw-stack">
                {searchResults.length === 0 ? (
                  <div className="cw-empty">没有找到与「{query.trim()}」相关的设置项。</div>
                ) : (
                  searchResults.map(({ section, groupTitle, keys }) => (
                    <section key={`${section.id}-${groupTitle}`} className="cw-stack-sm">
                      <h3 className="cw-section-title">{section.name} · {groupTitle}</h3>
                      <div className="cw-settings-list">
                        {keys.map((k) => {
                          const f = fields.get(k);
                          return f ? renderRow(f) : null;
                        })}
                      </div>
                    </section>
                  ))
                )}
              </div>
            ) : (
              <div className="cw-stack">
                {activeSection.banner && (
                  <div className="cw-banner" style={{ fontSize: 12.5, lineHeight: 1.6 }}>
                    {activeSection.banner}
                  </div>
                )}
                {sectionGroups(activeSection).map((grp) => {
                  const rows = grp.keys
                    .map((k) => {
                      const f = fields.get(k);
                      return f ? renderRow(f) : null;
                    })
                    .filter(Boolean);
                  if (rows.length === 0) return null;
                  return (
                    <section key={grp.id} className="cw-stack-sm">
                      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                        <h3 className="cw-section-title" style={{ margin: 0 }}>{grp.title}</h3>
                        {grp.hint && <span style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>{grp.hint}</span>}
                      </div>
                      <div className="cw-settings-list">
                        {rows}
                      </div>
                    </section>
                  );
                })}
              </div>
            )}
          </div>

          {!showMigration && <footer className="cw-settings-foot">
            <span
              role="status"
              style={{
                fontSize: 12.5,
                color: statusBad ? 'var(--cw-rose)' : 'var(--cw-ink-3)',
              }}
            >
              {statusMsg}
            </span>

            <div style={{ display: 'flex', gap: 8 }}>
              {draft.size > 0 && (
                <button
                  type="button"
                  className="cw-btn is-sm"
                  disabled={saving}
                  onClick={() => {
                    setDraft(new Map());
                    setStatusBad(false);
                    setStatusMsg('已撤销未保存修改');
                  }}
                >
                  <RotateCcw size={13} /> 撤销修改
                </button>
              )}
              <button
                type="button"
                className="cw-btn is-primary is-sm"
                disabled={saving || draft.size === 0}
                onClick={() => void persist(false)}
              >
                <Save size={13} /> 保存修改
              </button>
            </div>
          </footer>}
        </div>
      </div>
    </div>
  );
}
