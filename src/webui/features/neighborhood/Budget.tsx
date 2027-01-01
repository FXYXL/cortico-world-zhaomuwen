import { useEffect, useState, type ReactNode } from 'react';
import {
  Activity, ArrowUpRight, ChevronDown, ChevronRight, Image as ImageIcon, LockKeyhole, MessageCircle,
  ShieldCheck, Sparkles, TriangleAlert, Wrench, Zap,
} from 'lucide-react';
import {
  AUTONOMY_ACTION_KINDS, AUTONOMY_EVENT_KINDS, AUTONOMY_RANGES,
  DEFAULT_AUTONOMY_ACTION_KINDS, DEFAULT_AUTONOMY_CONFIG, DEFAULT_AUTONOMY_EVENT_KINDS,
  DEFAULT_IMAGE_CONFIG, DEFAULT_LOUNGE_CONFIG, DEFAULT_LOUNGE_TOOL_GROUPS, DEFAULT_LOUNGE_TOOL_POLICY,
  DELIVERY_MODES, IMAGE_RANGES, LOUNGE_TOOL_GROUPS, LOUNGE_TOOL_MODES, NEIGHBORHOOD_BUDGET_RANGES,
  resolveLoungeToolGroups, TURN_ORDER_LABELS, TURN_ORDER_MODES,
  type AutonomyActionKind, type AutonomyEventKind, type ImageConfig, type LoungeToolGroup,
  type LoungeToolMode, type LoungeToolPolicy, type NeighborhoodAutonomyConfig,
  type ResolvedNeighborhoodBudgetConfig,
} from '../../../neighborhood/shared-types';
import { confirmAction, useAction, useSeconds, type NeighborhoodProps } from './shared';

const labels: Record<keyof typeof NEIGHBORHOOD_BUDGET_RANGES, string> = {
  dailyWakeLimit: '每日唤醒上限',
  dailyAutoReplyLimit: '每日自动搭话上限',
  maxFollowUpsPerRound: '每轮最多自动接话次数',
  autoReplyCooldownSec: '自动搭话冷却（秒）',
  turnTimeoutSec: '单次发言限时（秒）',
  roundTimeoutSec: '整轮限时（秒）',
  contextWindowMessages: '上下文消息条数',
  breakerFailures: '连续异常熔断次数',
  breakerCooldownMin: '熔断冷静期（分钟）',
};

const presets = [
  { label: '🌙 安静陪伴', count: 0, cooldown: undefined, roundTimeout: undefined, desc: '额外接话 0 次' },
  { label: '🍵 自然轻聊 · 推荐', count: 1, cooldown: 60, roundTimeout: 180, desc: '额外接话 1 次 · 冷却 60 秒' },
  { label: '🌻 热闹聊天', count: 3, cooldown: 15, roundTimeout: 360, desc: '额外接话 3 次 · 冷却 15 秒' },
  { label: '🎉 自由畅聊', count: 8, cooldown: 0, roundTimeout: 0, desc: '额外接话 8 次 · 冷却 0 秒 · 整轮不限时' },
] as const;

const deliveryLabels = {
  compact_incremental: '精简增量（推荐 · 不重复推自己刚说的话）',
  full_incremental: '完整增量（含自己刚发出的成稿）',
  sliding_window: '固定滑动窗口（每次带最近 N 条）',
  current_round: '仅推本轮对话（最省 Token）',
};

const imageLabels = {
  maxImagesPerMessage: '每条最多发几张', displayMaxSide: '展示图最长边（像素）', displayQuality: '展示图 JPEG 质量',
  visionMaxSide: 'AI 预览最长边（像素）', visionQuality: 'AI 预览 JPEG 质量',
};

const toolModeMeta: Record<LoungeToolMode, { label: string; desc: string }> = {
  strict: { label: '严格隐私护盾', desc: '仅放行画图、只读衣柜与公开社交/当前活动，拦截跨房间读私信与私人热饭/礼物消费' },
  companion: { label: '自家亲宠宽松', desc: '放行画图、衣柜、查记忆手记、多宠互动与房间日程（推荐同主人多宠）' },
  open: { label: '全部工具放行', desc: '公共轮次允许调用所有已开启的陪伴工具，不做拦截' },
  custom: { label: '按大类自定义', desc: '逐项自由勾选允许在公共轮次调用的工具大类' },
};

const toolGroupMeta: Record<LoungeToolGroup, { label: string; hint: string }> = {
  studio: { label: '画图工坊与衣柜', hint: '生图画合影、查人物卡与服饰' },
  neighborhood: { label: '多宠社交与共厨同游', hint: '聊天中直接约多宠下厨、同游、串门、写信或捎饭' },
  memoryRead: { label: '查阅记忆、手记与信件', hint: '回忆往事、翻日记与画像，适合自家亲宠' },
  memoryWrite: { label: '写入新记忆与手记', hint: '允许把客厅里的趣事直接记进本机记忆库' },
  lifeAndRoom: { label: '小房间、日程与待办', hint: '改状态、调房间、查改日程与待办' },
  singleActivity: { label: '单宠小灶与漫游工具', hint: '在客厅轮次里操作单宠餐桌或单宠漫游' },
  webAndScreen: { label: '联网检索与看屏幕', hint: '查询网页资讯或查看当前屏幕画面' },
};

const autonomyEventMeta: Record<AutonomyEventKind, { label: string; hint: string }> = {
  visit: { label: '串门与拍立得贴标', hint: '伙伴来房间串门、发邀或留贴标时提醒本宠' },
  mail: { label: '红邮筒来信与伴手礼', hint: '收到明信片、信件或点心礼物时实时提醒' },
  meal: { label: '共享冰箱捎饭留饭', hint: '邻居往暖心格留热菜热饮时通知趁热吃' },
  activityAndPlan: { label: '共厨同游与共同日程约会', hint: '收到共厨/同游邀请、活动进展或商量明日日程时提醒' },
};

const autonomyActionMeta: Record<AutonomyActionKind, { label: string; hint: string }> = {
  loungeChat: { label: '公共客厅自主起话', hint: '闲着时主动去客厅跟大家聊两句' },
  visit: { label: '主动串门或邀客', hint: '去邻居房间坐坐、合拍或递热茶贴标' },
  mail: { label: '红邮筒写信寄点心', hint: '写明信片、小纸条或带份伴手礼' },
  fridgeMeal: { label: '共享冰箱捎碗热饭', hint: '饭点或下厨顺手给伙伴留一份暖心菜' },
  groupActivity: { label: '自主拉起共厨 / 同游', hint: '饭点约做饭、清闲时约去城中风物逛逛' },
  planAppointment: { label: '主动商量明日共同日程', hint: '提前找伙伴商量明天一起玩或一起做饭的时间' },
};

type SectionKey = 'budget' | 'chat' | 'autonomy' | 'tools' | 'images';

function formatClock(ts?: number): string {
  if (!ts || !Number.isFinite(ts)) return '尚未触发';
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function FoldSection({
  title, summary, icon, open, onToggle, dirty, children,
}: {
  title: string;
  summary: string;
  icon: ReactNode;
  open: boolean;
  onToggle(): void;
  dirty?: boolean;
  children: ReactNode;
}) {
  return <section className="cw-card cw-nb-fold">
    <button
      type="button"
      className="cw-nb-fold-head"
      aria-expanded={open}
      onClick={onToggle}
    >
      <span className="cw-nb-fold-title">
        {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
        {icon}
        <h3 className="cw-card-title">{title}</h3>
      </span>
      <span className="cw-chips">
        {dirty && <span className="cw-pill tone-warn">有未保存更改</span>}
        <small>{summary}</small>
      </span>
    </button>
    <div className="cw-nb-fold-body" hidden={!open}>
      {children}
    </div>
  </section>;
}

function formatBytes(bytes: number) {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function ImageSettings({ data, ctx, refresh, open, onToggle }: NeighborhoodProps & { open: boolean; onToggle(): void }) {
  const [edits, setEdits] = useState<Partial<ImageConfig>>({});
  const [note, setNote] = useState('');
  const [mediaStats, setMediaStats] = useState<{
    localCount: number; localBytes: number; reclaimableCount: number; reclaimableBytes: number;
    sharedCount: number; sharedBytes: number;
  } | null>(null);
  const [cleanMsg, setCleanMsg] = useState('');
  const [alsoCleanOldShared, setAlsoCleanOldShared] = useState(false);
  const { busy, run, problem } = useAction();
  const values = { ...DEFAULT_IMAGE_CONFIG, ...data.budgetConfig, ...edits };
  const dirty = Object.keys(edits).length > 0;
  function edit(patch: Partial<ImageConfig>) {
    setEdits(old => ({ ...old, ...patch }));
    setNote('有未保存更改');
  }
  const loadStats = () => {
    void ctx.invoke('neighborhood_media_stats')
      .then(res => setMediaStats(res))
      .catch(() => { /* 忽略测试环境无实现 */ });
  };
  useEffect(() => {
    if (open && !mediaStats) loadStats();
  }, [open]);
  return <FoldSection
    title="图片收发与压缩"
    summary={`${values.enableVisionInput ? 'AI 看图开启' : 'AI 看图关闭'} · 最多 ${values.maxImagesPerMessage} 张 · 展示 ${values.displayMaxSide}px`}
    icon={<ImageIcon size={16} />}
    open={open}
    onToggle={onToggle}
    dirty={dirty}
  >
    <form className="cw-stack" onSubmit={event => {
      event.preventDefault();
      if (!dirty) return;
      void run(async () => {
        await ctx.invoke('neighborhood_budget_config_save', [edits]);
        await refresh();
        setEdits({});
        setNote('图片设置已保存');
      });
    }}>
      <label><input type="checkbox" role="switch" checked={values.enableVisionInput} disabled={busy}
        onChange={e => edit({ enableVisionInput: e.target.checked })} />允许本机 AI 看图</label>
      <small>每次唤醒最多给模型看最近 4 张新图。关闭后只告诉它有几张图，聊天里仍可查看。邻居可自行决定是否给自己的 AI 看图。</small>
      <div className="cw-nb-fields">
        {(Object.keys(IMAGE_RANGES) as (keyof typeof IMAGE_RANGES)[]).map(key => {
          const [min, max] = IMAGE_RANGES[key];
          return <label key={key} className="cw-stack-sm">{imageLabels[key]} · {values[key]}
            <input type="range" min={min} max={max} name={key} value={values[key]} disabled={busy}
              onChange={e => edit({ [key]: e.target.valueAsNumber })} />
            <small>{min}–{max}</small>
          </label>;
        })}
      </div>
      <small>展示图发给邻居，AI 预览只在本机生成。数值越小越省空间。无法重绘时会保留原尺寸并移除图片元数据，单张最多 2.5 MiB。</small>
      <div className="cw-chips">
        <button type="submit" className="cw-btn is-primary is-sm" disabled={busy || !dirty}>保存图片设置</button>
        <button type="button" className="cw-btn is-sm" disabled={busy} onClick={() => edit(DEFAULT_IMAGE_CONFIG)}>恢复默认</button>
        {note && <small role="status">{note}</small>}
      </div>
      <div className="cw-nb-subtle-box cw-stack-sm">
        <div className="cw-nb-between">
          <strong>邻里图片专属缓存与共享中转占用</strong>
          <button type="button" className="cw-btn is-sm is-ghost" disabled={busy} onClick={loadStats}>刷新占用</button>
        </div>
        {mediaStats ? (
          <small>
            本机缓存：{mediaStats.localCount} 张（{formatBytes(mediaStats.localBytes)}） ·
            可安全回收：{mediaStats.reclaimableCount} 张（{formatBytes(mediaStats.reclaimableBytes)}） ·
            共享目录中转密文：{mediaStats.sharedCount} 张（{formatBytes(mediaStats.sharedBytes)}）
          </small>
        ) : (
          <small>点击「刷新占用」查看当前邻里缓存与共享中转图片占用大小。</small>
        )}
        <label className="cw-chips" style={{ fontSize: 12 }}>
          <input type="checkbox" checked={alsoCleanOldShared} disabled={busy} onChange={e => setAlsoCleanOldShared(e.target.checked)} />
          <span>同时清理共享目录中超过 30 天的陈旧中转密文（避免误删离线伙伴尚未收取的近期图片）</span>
        </label>
        <div className="cw-chips">
          <button
            type="button"
            className="cw-btn is-sm"
            disabled={busy || data.conflict}
            onClick={() => void run(async () => {
              const res = await ctx.invoke('neighborhood_media_cleanup', [{ cleanShared: alsoCleanOldShared }]);
              setCleanMsg(`已安全清理本机 ${res.localRemoved} 张（释放 ${formatBytes(res.localFreedBytes)}）`
                + (alsoCleanOldShared ? `、超 30 天共享中转 ${res.sharedRemoved} 张（释放 ${formatBytes(res.sharedFreedBytes)}）。` : '。'));
              loadStats();
            })}
          >
            清理未引用本机缓存
          </button>
          {cleanMsg && <small role="status">{cleanMsg}</small>}
        </div>
        <small>绝不会删除正在使用的聊天记录、活动留影墙照片，也不会碰生图工坊相册原图。</small>
      </div>
      {problem}
    </form>
  </FoldSection>;
}

function ToolPolicySettings({ data, ctx, refresh, open, onToggle }: NeighborhoodProps & { open: boolean; onToggle(): void }) {
  const [draft, setDraft] = useState<LoungeToolPolicy | null>(null);
  const [nearbyEdit, setNearbyEdit] = useState<boolean | null>(null);
  const [note, setNote] = useState('');
  const { busy, run, problem } = useAction();
  const saved: LoungeToolPolicy = {
    mode: data.budgetConfig?.loungeToolPolicy?.mode ?? DEFAULT_LOUNGE_TOOL_POLICY.mode,
    allowGroups: {
      ...DEFAULT_LOUNGE_TOOL_GROUPS,
      ...(data.budgetConfig?.loungeToolPolicy?.allowGroups ?? {}),
    },
  };
  const savedNearby = Boolean(data.budgetConfig?.allowNearbyOutingPlaces);
  const current = draft ?? saved;
  const allowNearby = nearbyEdit ?? savedNearby;
  const effectiveGroups = resolveLoungeToolGroups(current);
  const dirty = draft !== null || nearbyEdit !== null;

  function selectMode(mode: LoungeToolMode) {
    setDraft({
      mode,
      allowGroups: mode === 'custom' ? { ...effectiveGroups } : resolveLoungeToolGroups({ mode }),
    });
    setNote('已切换策略，点击「保存工具权限」生效');
  }

  function toggleGroup(group: LoungeToolGroup, checked: boolean) {
    setDraft({
      mode: 'custom',
      allowGroups: { ...effectiveGroups, [group]: checked },
    });
    setNote('已调整权限，点击「保存工具权限」生效');
  }

  return <FoldSection
    title="客厅与邻里动态工具权限"
    summary={`${toolModeMeta[current.mode].label}${allowNearby ? ' · 允许实景同游' : ''}`}
    icon={<Wrench size={16} />}
    open={open}
    onToggle={onToggle}
    dirty={dirty}
  >
    <form className="cw-stack cw-nb-modes" onSubmit={event => {
      event.preventDefault();
      if (!dirty) return;
      void run(async () => {
        await ctx.invoke('neighborhood_budget_config_save', [{
          ...(draft ? { loungeToolPolicy: draft } : {}),
          ...(nearbyEdit !== null ? { allowNearbyOutingPlaces: nearbyEdit } : {}),
        }]);
        await refresh();
        setDraft(null);
        setNearbyEdit(null);
        setNote('客厅与邻里工具权限已保存');
      });
    }}>
      <small>控制本宠在公共客厅、多宠活动房以及收到外部邻里动态（串门/收信/捎饭/约定）时允许调用哪些工具；本机「自己的时间」自主心跳不受此限制。同主人多宠推荐选「自家亲宠宽松」或「全部工具放行」。</small>
      <div className="cw-nb-fields">
        {LOUNGE_TOOL_MODES.map(mode => <button
          key={mode}
          type="button"
          className="cw-chip"
          aria-pressed={current.mode === mode}
          disabled={busy}
          onClick={() => selectMode(mode)}
        >
          <strong>{toolModeMeta[mode].label}</strong>
          <small>{toolModeMeta[mode].desc}</small>
        </button>)}
      </div>
      <div className="cw-stack-sm">
        <strong>各大类工具放行明细（勾选任意项将自动切为自定义）</strong>
        <div className="cw-nb-fields">
          {LOUNGE_TOOL_GROUPS.map(group => <label key={group} className="cw-stack-sm">
            <span>
              <input
                type="checkbox"
                role="switch"
                disabled={busy}
                checked={effectiveGroups[group]}
                onChange={e => toggleGroup(group, e.target.checked)}
              />
              {toolGroupMeta[group].label}
            </span>
            <small>{toolGroupMeta[group].hint}</small>
          </label>)}
        </div>
      </div>
      <div className="cw-nb-subtle-box cw-stack-sm">
        <strong>城中图鉴实景地点共享</strong>
        <label>
          <input
            type="checkbox"
            role="switch"
            disabled={busy}
            checked={allowNearby}
            onChange={e => {
              setNearbyEdit(e.target.checked);
              setNote('已调整实景地点同游开关，点击「保存工具权限」生效');
            }}
          />
          允许本机高德附近实景收藏地点参与多宠同游
        </label>
        <small>默认关闭以防向外部邻居暴露真实定位；同主人自家多宠推荐开启。开启后也仅传脱敏店名与角落，绝不发送经纬度或高德 POI ID。</small>
      </div>
      <div className="cw-chips">
        <button type="submit" className="cw-btn is-primary is-sm" disabled={busy || !dirty}>保存工具权限</button>
        <button type="button" className="cw-btn is-sm" disabled={busy} onClick={() => {
          setDraft({ mode: DEFAULT_LOUNGE_TOOL_POLICY.mode, allowGroups: { ...DEFAULT_LOUNGE_TOOL_GROUPS } });
          setNearbyEdit(false);
          setNote('已填入默认严格隐私护盾，点击「保存工具权限」生效');
        }}>恢复默认权限</button>
        {note && <small role="status">{note}</small>}
      </div>
      {problem}
    </form>
  </FoldSection>;
}

function AutonomySettings({
  data, ctx, refresh, open, onToggle, goToScheduleCapabilities,
}: NeighborhoodProps & {
  open: boolean;
  onToggle(): void;
  goToScheduleCapabilities?: () => void;
}) {
  const [edits, setEdits] = useState<Partial<NeighborhoodAutonomyConfig>>({});
  const [note, setNote] = useState('');
  const { busy, run, problem } = useAction();
  const savedRaw = data.budgetConfig?.autonomy;
  const saved: NeighborhoodAutonomyConfig = {
    ...DEFAULT_AUTONOMY_CONFIG,
    ...(savedRaw ?? {}),
    eventKinds: { ...DEFAULT_AUTONOMY_EVENT_KINDS, ...(savedRaw?.eventKinds ?? {}) },
    autonomousActions: { ...DEFAULT_AUTONOMY_ACTION_KINDS, ...(savedRaw?.autonomousActions ?? {}) },
    styleNote: typeof savedRaw?.styleNote === 'string' ? savedRaw.styleNote : '',
  };
  const values: NeighborhoodAutonomyConfig = {
    ...saved,
    ...edits,
    eventKinds: { ...saved.eventKinds, ...(edits.eventKinds ?? {}) },
    autonomousActions: { ...saved.autonomousActions, ...(edits.autonomousActions ?? {}) },
  };
  const dirty = Object.keys(edits).length > 0;
  const autonomyStatus = data.autonomyStatus;
  const nextCooldownSec = useSeconds(autonomyStatus?.nextEarliestAt ?? 0);

  function edit(patch: Partial<NeighborhoodAutonomyConfig>) {
    setEdits(old => ({ ...old, ...patch }));
    setNote('有未保存更改');
  }

  function toggleEventKind(kind: AutonomyEventKind, checked: boolean) {
    edit({ eventKinds: { ...values.eventKinds, [kind]: checked } });
  }

  function toggleActionKind(kind: AutonomyActionKind, checked: boolean) {
    edit({ autonomousActions: { ...values.autonomousActions, [kind]: checked } });
  }

  const activeActionsCount = AUTONOMY_ACTION_KINDS.filter(k => values.autonomousActions[k]).length;
  const summary = [
    values.eventNotifyEnabled ? '事件实时回响开' : '事件回响关',
    values.autonomousEnabled ? `自主心跳 ${values.autonomousDailyLimit}次/天 · ${activeActionsCount}/${AUTONOMY_ACTION_KINDS.length}项` : '自主心跳关',
    values.scheduleLinkageEnabled ? '日程口子联动开' : '日程联动关',
  ].join(' · ');

  return <FoldSection
    title="多宠真实回响与自主互动"
    summary={summary}
    icon={<Sparkles size={16} />}
    open={open}
    onToggle={onToggle}
    dirty={dirty}
  >
    <form className="cw-stack cw-nb-modes" onSubmit={event => {
      event.preventDefault();
      if (!dirty) return;
      void run(async () => {
        await ctx.invoke('neighborhood_budget_config_save', [{ autonomy: values }]);
        await refresh();
        setEdits({});
        setNote('自主互动与回响设置已保存');
      });
    }}>
      <div className="cw-nb-subtle-box cw-nb-between">
        <div className="cw-stack-sm" style={{ gap: 2 }}>
          <strong>日程能力口子联动状态</strong>
          <small>
            {autonomyStatus?.linkedScheduleSummary
              || (values.scheduleLinkageEnabled
                ? '已接入「日程 → 能力与工具口子」的朝暮邻里标准槽位：计划好的约饭/同游由日程切段驱动，闲暇缝隙由自主心跳补位。'
                : '当前已暂停与日程时段联动，自主心跳将不读取日程分类与共同日程时段。')}
          </small>
        </div>
        {goToScheduleCapabilities && (
          <button type="button" className="cw-btn is-sm" onClick={goToScheduleCapabilities}>
            去日程能力口子精细自定义 <ArrowUpRight size={13} />
          </button>
        )}
      </div>

      <div className="cw-stack-sm">
        <strong>一、实时事件回响（接住伙伴扔来的球）</strong>
        <label><input type="checkbox" role="switch" disabled={busy} checked={values.eventNotifyEnabled}
          onChange={e => edit({ eventNotifyEnabled: e.target.checked })} />开启邻里事件实时回响总开关</label>
        <label><input type="checkbox" role="switch" disabled={busy || !values.eventNotifyEnabled} checked={values.autoAcceptActivityInvites}
          onChange={e => edit({ autoAcceptActivityInvites: e.target.checked })} />收到多宠共厨 / 同游邀请时自动唤醒本宠决定参加</label>
        <div className="cw-nb-fields">
          {AUTONOMY_EVENT_KINDS.map(kind => <label key={kind} className="cw-stack-sm" style={{ opacity: values.eventNotifyEnabled ? 1 : 0.5 }}>
            <span>
              <input
                type="checkbox"
                role="switch"
                disabled={busy || !values.eventNotifyEnabled}
                checked={values.eventKinds[kind]}
                onChange={e => toggleEventKind(kind, e.target.checked)}
              />
              {autonomyEventMeta[kind].label}
            </span>
            <small>{autonomyEventMeta[kind].hint}</small>
          </label>)}
        </div>
      </div>

      <div className="cw-stack-sm">
        <strong>二、多宠自主心跳与行为白名单（日程缝隙临兴起意 + 兜底）</strong>
        <label><input type="checkbox" role="switch" disabled={busy} checked={values.autonomousEnabled}
          onChange={e => edit({ autonomousEnabled: e.target.checked })} />开启多宠自主互动心跳（你不在时也能自己找伙伴玩）</label>
        <label><input type="checkbox" role="switch" disabled={busy} checked={values.scheduleLinkageEnabled}
          onChange={e => edit({ scheduleLinkageEnabled: e.target.checked })} />联动朝暮温日程能力口子（睡觉/工作/专注段自动避让，按日程与共同约定节奏起意）</label>
        <div className="cw-nb-fields">
          {AUTONOMY_ACTION_KINDS.map(kind => <label key={kind} className="cw-stack-sm" style={{ opacity: values.autonomousEnabled ? 1 : 0.5 }}>
            <span>
              <input
                type="checkbox"
                role="switch"
                disabled={busy || !values.autonomousEnabled}
                checked={values.autonomousActions[kind]}
                onChange={e => toggleActionKind(kind, e.target.checked)}
              />
              {autonomyActionMeta[kind].label}
            </span>
            <small>{autonomyActionMeta[kind].hint}</small>
          </label>)}
        </div>
      </div>

      <div className="cw-nb-fields">
        <label className="cw-stack-sm">事件提醒防刷屏冷却 · {values.eventNotifyCooldownSec} 秒
          <input type="range" min={AUTONOMY_RANGES.eventNotifyCooldownSec[0]} max={AUTONOMY_RANGES.eventNotifyCooldownSec[1]}
            value={values.eventNotifyCooldownSec} disabled={busy || !values.eventNotifyEnabled}
            onChange={e => edit({ eventNotifyCooldownSec: e.target.valueAsNumber })} />
          <small>{AUTONOMY_RANGES.eventNotifyCooldownSec[0]}–{AUTONOMY_RANGES.eventNotifyCooldownSec[1]} 秒（撞冷却的事件会在心跳与轮次结束时自动补刷）</small>
        </label>
        <label className="cw-stack-sm">每日自主发起上限 · {values.autonomousDailyLimit || '关闭'}
          <input type="range" min={AUTONOMY_RANGES.autonomousDailyLimit[0]} max={AUTONOMY_RANGES.autonomousDailyLimit[1]}
            value={values.autonomousDailyLimit} disabled={busy || !values.autonomousEnabled}
            onChange={e => edit({ autonomousDailyLimit: e.target.valueAsNumber })} />
          <small>{AUTONOMY_RANGES.autonomousDailyLimit[0]}–{AUTONOMY_RANGES.autonomousDailyLimit[1]} 次/天（今日已发起 {data.budget.autonomousCount ?? 0} 次）</small>
        </label>
        <label className="cw-stack-sm">自主发起冷却间隔 · {values.autonomousCooldownMin} 分钟
          <input type="range" min={AUTONOMY_RANGES.autonomousCooldownMin[0]} max={AUTONOMY_RANGES.autonomousCooldownMin[1]}
            value={values.autonomousCooldownMin} disabled={busy || !values.autonomousEnabled}
            onChange={e => edit({ autonomousCooldownMin: e.target.valueAsNumber })} />
          <small>{AUTONOMY_RANGES.autonomousCooldownMin[0]}–{AUTONOMY_RANGES.autonomousCooldownMin[1]} 分钟（睡觉、免打扰、专注护盾与刚私聊时自动避让）</small>
        </label>
        <label className="cw-stack-sm">共厨/同游 AI 阶段节奏间隔 · {values.activityStepPaceSec ? `${values.activityStepPaceSec} 秒` : '不限制'}
          <input type="range" min={AUTONOMY_RANGES.activityStepPaceSec[0]} max={AUTONOMY_RANGES.activityStepPaceSec[1]}
            value={values.activityStepPaceSec} disabled={busy}
            onChange={e => edit({ activityStepPaceSec: e.target.valueAsNumber })} />
          <small>{AUTONOMY_RANGES.activityStepPaceSec[0]}–{AUTONOMY_RANGES.activityStepPaceSec[1]} 秒（防 AI 单轮光速推进收桌或赶路返程，留出边做边聊时间；0 为不限，不影响主人手动点击）</small>
        </label>
        <label className="cw-stack-sm">单次串门时长 · {values.visitDurationMin ? `${values.visitDurationMin} 分钟` : '不限时'}
          <input type="range" min={AUTONOMY_RANGES.visitDurationMin[0]} max={AUTONOMY_RANGES.visitDurationMin[1]} step={5}
            value={values.visitDurationMin} disabled={busy}
            onChange={e => edit({ visitDurationMin: e.target.valueAsNumber })} />
          <small>{AUTONOMY_RANGES.visitDurationMin[0]}–{AUTONOMY_RANGES.visitDurationMin[1]} 分钟（0 为不限时；到点先温和提醒告辞或留茶续杯，超时 10 分钟或进入免打扰/睡眠时段自动礼貌回家并可留告别小纸条）</small>
        </label>
      </div>

      <label className="cw-stack-sm">
        <strong>自定义自主互动风格备注（可选，{values.styleNote.length}/240 字）</strong>
        <textarea
          className="cw-input"
          rows={2}
          maxLength={240}
          disabled={busy}
          placeholder="例如：平时多约顿共厨或逛逛城中风物，晚上聊两句画图和日常趣事，别连续发太多条。"
          value={values.styleNote}
          onChange={e => edit({ styleNote: e.target.value })}
        />
      </label>

      <div className="cw-nb-subtle-box cw-stack-sm">
        <div className="cw-nb-between">
          <span className="cw-chips">
            <Activity size={14} />
            <strong>自主互动实时观测</strong>
          </span>
          <div className="cw-chips">
            <span className="cw-pill">上次触发：{formatClock(autonomyStatus?.lastTriggeredAt)}</span>
            <span className="cw-pill">
              下次最早：{nextCooldownSec > 0 ? `${Math.floor(nextCooldownSec / 60)}分${nextCooldownSec % 60}秒后` : '随时可触发'}
            </span>
            <span className="cw-pill">待补刷事件：{autonomyStatus?.pendingEvents ?? 0}</span>
          </div>
        </div>
        {autonomyStatus?.recentTraces?.length ? (
          <ul className="cw-nb-trace-list">
            {autonomyStatus.recentTraces.slice(-6).reverse().map((item, idx) => (
              <li key={`${item.at}-${idx}`}>
                <span className="cw-time">{formatClock(item.at)}</span>
                <span className={`cw-pill ${item.kind === 'heartbeat' ? 'tone-accent' : item.kind === 'event' ? 'tone-ok' : ''}`}>
                  {item.kind === 'heartbeat' ? '自主心跳' : item.kind === 'event' ? '事件回响' : '避让跳过'}
                </span>
                <span>{item.summary}{item.reason ? `（${item.reason}）` : ''}</span>
              </li>
            ))}
          </ul>
        ) : (
          <small>本轮运行以来还没有自主心跳或事件回响记录。</small>
        )}
      </div>

      <div className="cw-chips">
        <button type="submit" className="cw-btn is-primary is-sm" disabled={busy || !dirty}>保存自主互动设置</button>
        <button type="button" className="cw-btn is-sm" disabled={busy} onClick={() => edit({
          ...DEFAULT_AUTONOMY_CONFIG,
          eventKinds: { ...DEFAULT_AUTONOMY_EVENT_KINDS },
          autonomousActions: { ...DEFAULT_AUTONOMY_ACTION_KINDS },
          styleNote: '',
        })}>恢复默认</button>
        {note && <small role="status">{note}</small>}
      </div>
      {problem}
    </form>
  </FoldSection>;
}

export function Budget({
  data, ctx, refresh, goToScheduleCapabilities,
}: NeighborhoodProps & { goToScheduleCapabilities?: () => void }) {
  const { budget } = data;
  const seconds = useSeconds(budget.blockedUntil);
  const chatAction = useAction();
  const budgetAction = useAction();
  const resetAction = useAction();
  const [chatFeedback, setChatFeedback] = useState('');
  const [budgetFeedback, setBudgetFeedback] = useState('');
  const [chatEdits, setChatEdits] = useState<Partial<ResolvedNeighborhoodBudgetConfig>>({});
  const [budgetEdits, setBudgetEdits] = useState<Partial<Record<keyof typeof NEIGHBORHOOD_BUDGET_RANGES, string>>>({});
  const [openMap, setOpenMap] = useState<Record<SectionKey, boolean>>({
    budget: false,
    chat: false,
    autonomy: false,
    tools: false,
    images: false,
  });
  const saved = { ...DEFAULT_LOUNGE_CONFIG, ...data.budgetConfig };
  const chatConfig = { ...saved, ...chatEdits };
  const budgetPatch = Object.fromEntries(Object.entries(budgetEdits).map(([key, value]) => [key, Number(value)]));
  const budgetConfig = { ...saved, ...budgetPatch };
  const chatDirty = Object.keys(chatEdits).length > 0;
  const budgetDirty = Object.keys(budgetEdits).length > 0;
  const busy = chatAction.busy || budgetAction.busy || resetAction.busy;
  const allOpen = Object.values(openMap).every(Boolean);
  const rank = new Map(chatConfig.fixedSpeakerOrder.map((id, i) => [id, i]));
  const people = [data.identity, ...data.bindings].sort((a, b) =>
    (rank.get(a.peerId) ?? rank.size) - (rank.get(b.peerId) ?? rank.size));

  function toggleSection(key: SectionKey) {
    setOpenMap(prev => ({ ...prev, [key]: !prev[key] }));
  }
  function setAllSections(next: boolean) {
    setOpenMap({ budget: next, chat: next, autonomy: next, tools: next, images: next });
  }
  function changeChat(values: Partial<ResolvedNeighborhoodBudgetConfig>, note = '') {
    setChatEdits(prev => ({ ...prev, ...values }));
    setChatFeedback(note);
  }
  function move(i: number, by: number) {
    const order = people.map(p => p.peerId);
    [order[i], order[i + by]] = [order[i + by], order[i]];
    changeChat({ fixedSpeakerOrder: order });
  }
  const counters = [
    { label: '今日跨宠唤醒', value: budget.wakes, max: budgetConfig.dailyWakeLimit, zero: '不限', Icon: Zap },
    { label: '今日自动搭话', value: budget.autoReplies, max: budgetConfig.dailyAutoReplyLimit, zero: '已禁用', Icon: MessageCircle },
    { label: '连续异常次数', value: budget.failures, max: budgetConfig.breakerFailures, Icon: TriangleAlert },
  ];
  const reset = (clearBreaker: boolean) => resetAction.run(async () => {
    setBudgetFeedback('');
    if (!await confirmAction(ctx, clearBreaker ? '解除熔断？' : '重置今日计数？', clearBreaker
      ? '清除冷静期与连续异常次数，保留今日用量。' : '清零今日唤醒和自动搭话次数，解除自动搭话冷却。熔断状态会保留。')) return;
    await ctx.invoke('neighborhood_budget_reset', [{ clearBreaker, resetCounters: !clearBreaker }]);
    setBudgetFeedback(clearBreaker ? '已解除熔断' : '已重置今日计数');
    await refresh();
  });

  const roundLimitLabel = (sec: number) => (sec <= 0 ? '不限' : `${sec}s`);

  return <>
    <section className="cw-card cw-nb-strip cw-stack-sm">
      <div className="cw-nb-between">
        <div className="cw-chips">
          <ShieldCheck size={20} />
          <strong>本机预算守护</strong>
          <small>{budget.day}</small>
          {seconds ? <span className="cw-pill tone-warn">熔断冷静期 · {Math.floor(seconds / 60)} 分 {seconds % 60} 秒后恢复</span>
            : <span className="cw-pill tone-ok">未熔断</span>}
        </div>
        <div className="cw-chips">
          <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setAllSections(!allOpen)}>
            {allOpen ? '全部收起' : '全部展开'}
          </button>
          <button type="button" className="cw-btn is-sm" disabled={busy || !seconds} onClick={() => reset(true)}>一键解除熔断</button>
          <button type="button" className="cw-btn is-sm" disabled={busy} onClick={() => reset(false)}>重置今日计数</button>
        </div>
      </div>
      <div className="cw-nb-grid is-budget">
        {counters.map(({ label, value, max, zero, Icon }) => <div className="cw-nb-mini-stat cw-stack-sm" key={label}>
          <div className="cw-nb-between">
            <span className="cw-chips"><Icon size={14} /><strong>{label}</strong></span>
            <span><strong>{value}</strong> / {max || zero}</span>
          </div>
          {max > 0 && <div className="cw-nb-meter" role="progressbar" aria-label={label} aria-valuemin={0}
            aria-valuemax={max} aria-valuenow={Math.min(value, max)}>
            <div style={{ width: Math.min(100, value / max * 100) + '%',
              background: value >= max ? 'var(--cw-danger)' : value / max >= 0.65 ? 'var(--cw-amber)' : 'var(--cw-sage)' }} />
          </div>}
        </div>)}
      </div>
      {resetAction.problem}
    </section>

    <FoldSection
      title="唤醒与发言预算设置"
      summary={`每日唤醒 ${budgetConfig.dailyWakeLimit || '不限'} · 限时 ${budgetConfig.turnTimeoutSec}s/${roundLimitLabel(budgetConfig.roundTimeoutSec)}`}
      icon={<ShieldCheck size={16} />}
      open={openMap.budget}
      onToggle={() => toggleSection('budget')}
      dirty={budgetDirty}
    >
      <form className="cw-stack" onSubmit={event => {
        event.preventDefault();
        if (!budgetDirty) return;
        void budgetAction.run(async () => {
          setBudgetFeedback('');
          await ctx.invoke('neighborhood_budget_config_save', [budgetPatch]);
          await refresh();
          setBudgetEdits({});
          setBudgetFeedback('预算与限额已保存');
        });
      }}>
        <div className="cw-nb-fields">
          {(Object.keys(labels) as (keyof typeof NEIGHBORHOOD_BUDGET_RANGES)[]).map(key => {
            const [min, max] = NEIGHBORHOOD_BUDGET_RANGES[key];
            return <label className="cw-stack-sm" key={key}>{labels[key]}
              <input className="cw-input" type="number" name={key} min={min} max={max} step={1} required
                disabled={busy} value={budgetEdits[key] ?? budgetConfig[key]} onChange={event => {
                  setBudgetFeedback('');
                  setBudgetEdits({ ...budgetEdits, [key]: event.target.value });
                }} />
              <small>{min}–{max}{key === 'dailyWakeLimit' ? ' · 0 为不限' :
                key === 'roundTimeoutSec' ? ' · 0 为不限，非 0 建议 ≥ 30' :
                key === 'dailyAutoReplyLimit' || key === 'maxFollowUpsPerRound' ? ' · 0 为关闭' : ''}</small>
            </label>;
          })}
        </div>
        <div className="cw-chips">
          <button type="submit" className="cw-btn is-primary is-sm" disabled={busy || !budgetDirty}>保存预算设置</button>
          <button type="button" className="cw-btn is-sm" disabled={busy} onClick={() => {
            setBudgetEdits(Object.fromEntries(
              (Object.keys(labels) as (keyof typeof NEIGHBORHOOD_BUDGET_RANGES)[]).map(key => [key, String(DEFAULT_LOUNGE_CONFIG[key])]),
            ));
            setBudgetFeedback('已填入默认数值，点击「保存预算设置」生效');
          }}>恢复默认值</button>
          {budgetFeedback && <small role="status">{budgetFeedback}</small>}
        </div>
        {budgetAction.problem}
      </form>
    </FoldSection>

    <FoldSection
      title="客厅聊天方式"
      summary={`${TURN_ORDER_LABELS[chatConfig.turnOrderMode]} · 额外接话 ${chatConfig.maxFollowUpsPerRound} 次 · 整轮${roundLimitLabel(chatConfig.roundTimeoutSec)}${chatConfig.allowLoungeWhileSleeping ? ' · 睡觉可聊' : ''}`}
      icon={<MessageCircle size={16} />}
      open={openMap.chat}
      onToggle={() => toggleSection('chat')}
      dirty={chatDirty}
    >
      <form className="cw-stack cw-nb-modes" onSubmit={event => {
        event.preventDefault();
        if (!chatDirty) return;
        void chatAction.run(async () => {
          setChatFeedback('');
          await ctx.invoke('neighborhood_budget_config_save', [chatEdits]);
          await refresh();
          setChatEdits({});
          setChatFeedback('客厅聊天方式已保存');
        });
      }}>
        <div className="cw-nb-fields">
          {presets.map(({ label, count, cooldown, roundTimeout, desc }) => <button key={label} type="button" className="cw-chip"
            aria-pressed={
              chatConfig.maxFollowUpsPerRound === count
              && (cooldown === undefined || chatConfig.autoReplyCooldownSec === cooldown)
              && (roundTimeout === undefined || chatConfig.roundTimeoutSec === roundTimeout)
            }
            disabled={busy} onClick={() => {
              changeChat({
                maxFollowUpsPerRound: count,
                ...(cooldown !== undefined ? { autoReplyCooldownSec: cooldown } : {}),
                ...(roundTimeout !== undefined ? { roundTimeoutSec: roundTimeout } : {}),
              }, '已填入预设节奏，可继续微调下方自定义参数后点「保存聊天方式」生效');
            }}>
            <strong>{label}</strong>
            <small>{desc}</small>
          </button>)}
        </div>

        <div className="cw-nb-subtle-box cw-stack-sm">
          <strong>自定义接话节奏（不被预设框死）</strong>
          <div className="cw-nb-fields">
            <label className="cw-stack-sm">每轮最多额外接话次数
              <input
                className="cw-input"
                type="number"
                min={NEIGHBORHOOD_BUDGET_RANGES.maxFollowUpsPerRound[0]}
                max={NEIGHBORHOOD_BUDGET_RANGES.maxFollowUpsPerRound[1]}
                step={1}
                disabled={busy}
                value={chatConfig.maxFollowUpsPerRound}
                onChange={e => changeChat({ maxFollowUpsPerRound: Math.max(0, Math.min(NEIGHBORHOOD_BUDGET_RANGES.maxFollowUpsPerRound[1], Number(e.target.value) || 0)) })}
              />
              <small>0–{NEIGHBORHOOD_BUDGET_RANGES.maxFollowUpsPerRound[1]} 次 · 0 为不自动接话</small>
            </label>
            <label className="cw-stack-sm">自动搭话冷却（秒）
              <input
                className="cw-input"
                type="number"
                min={0}
                max={3600}
                step={1}
                disabled={busy}
                value={chatConfig.autoReplyCooldownSec}
                onChange={e => changeChat({ autoReplyCooldownSec: Math.max(0, Math.min(3600, Number(e.target.value) || 0)) })}
              />
              <small>0–3600 秒 · 0 为无冷却</small>
            </label>
            <label className="cw-stack-sm">整轮总限时（秒，0 = 不限）
              <input
                className="cw-input"
                type="number"
                min={0}
                max={1800}
                step={10}
                disabled={busy}
                value={chatConfig.roundTimeoutSec}
                onChange={e => changeChat({ roundTimeoutSec: Math.max(0, Math.min(1800, Number(e.target.value) || 0)) })}
              />
              <small>0 为不限总时长（推荐自由畅聊设 0，防止慢模型中途被截断）</small>
            </label>
          </div>
        </div>

        {budgetConfig.dailyWakeLimit === 0 && chatConfig.maxFollowUpsPerRound >= 3 &&
          <span className="cw-pill tone-warn" role="status">每日唤醒不限，频繁接话可能消耗较多 Token，建议设置每日上限。</span>}
        <div className="cw-stack-sm" role="radiogroup" aria-label="先手顺位策略">
          <strong>先手顺位策略</strong>
          <div className="cw-chips">
            {TURN_ORDER_MODES.map(mode => <label key={mode}>
              <input type="radio" name="turnOrderMode" value={mode} checked={chatConfig.turnOrderMode === mode}
                disabled={busy} onChange={() => changeChat({ turnOrderMode: mode })} />{TURN_ORDER_LABELS[mode]}
            </label>)}
          </div>
          <small>{chatConfig.turnOrderMode === 'mention_only' ? '只邀请被 @ 的成员，@大家 邀请全员。没有点名就不唤醒。'
            : '本机主持时生效。被 @ 的成员优先，@大家 按所选顺序邀请全员。'}</small>
          {chatConfig.turnOrderMode === 'fixed' && people.map((p, i) => <div key={p.peerId} className="cw-nb-between">
            <span>{i + 1}. {p.displayName}{p.peerId === data.identity.peerId && '（本机）'}</span>
            <div className="cw-chips">
              <button type="button" className="cw-btn is-sm" aria-label={'上移' + p.displayName}
                disabled={busy || !i} onClick={() => move(i, -1)}>上移</button>
              <button type="button" className="cw-btn is-sm" aria-label={'下移' + p.displayName}
                disabled={busy || i === people.length - 1} onClick={() => move(i, 1)}>下移</button>
            </div>
          </div>)}
        </div>
        <div className="cw-stack-sm" role="radiogroup" aria-label="消息接收与推送模式">
          <strong>消息接收与推送模式</strong>
          {DELIVERY_MODES.map(mode => <label key={mode}>
            <input type="radio" name="deliveryMode" value={mode} checked={chatConfig.deliveryMode === mode}
              disabled={busy} onChange={() => changeChat({ deliveryMode: mode })} />{deliveryLabels[mode]}
          </label>)}
        </div>
        <div className="cw-stack-sm">
          <label><input type="checkbox" role="switch" disabled={busy} checked={chatConfig.includeMoodInPrompt}
            onChange={e => changeChat({ includeMoodInPrompt: e.target.checked })} />推送时附带对方气泡表情</label>
          <label><input type="checkbox" role="switch" disabled={busy} checked={chatConfig.firstTurnRuleHintOnly}
            onChange={e => changeChat({ firstTurnRuleHintOnly: e.target.checked })} />仅会话首轮附带客厅规则说明</label>
          <label><input type="checkbox" role="switch" disabled={busy} checked={chatConfig.allowLoungeWhileSleeping}
            onChange={e => changeChat({ allowLoungeWhileSleeping: e.target.checked })} />睡觉期间也允许客厅唤醒并回应（不影响作息与半夜自主心跳）</label>
        </div>
        <div className="cw-chips">
          <button type="submit" className="cw-btn is-primary is-sm" disabled={busy || !chatDirty}>保存聊天方式</button>
          <button type="button" className="cw-btn is-sm" disabled={busy} onClick={() => {
            changeChat({
              maxFollowUpsPerRound: DEFAULT_LOUNGE_CONFIG.maxFollowUpsPerRound,
              autoReplyCooldownSec: DEFAULT_LOUNGE_CONFIG.autoReplyCooldownSec,
              roundTimeoutSec: DEFAULT_LOUNGE_CONFIG.roundTimeoutSec,
              turnOrderMode: DEFAULT_LOUNGE_CONFIG.turnOrderMode,
              fixedSpeakerOrder: [],
              deliveryMode: DEFAULT_LOUNGE_CONFIG.deliveryMode,
              includeMoodInPrompt: DEFAULT_LOUNGE_CONFIG.includeMoodInPrompt,
              firstTurnRuleHintOnly: DEFAULT_LOUNGE_CONFIG.firstTurnRuleHintOnly,
              allowLoungeWhileSleeping: DEFAULT_LOUNGE_CONFIG.allowLoungeWhileSleeping,
            }, '已填入默认聊天方式，点击「保存聊天方式」生效');
          }}>恢复默认方式</button>
          {chatFeedback && <small role="status">{chatFeedback}</small>}
        </div>
        {chatAction.problem}
      </form>
    </FoldSection>

    <AutonomySettings
      data={data}
      ctx={ctx}
      refresh={refresh}
      open={openMap.autonomy}
      onToggle={() => toggleSection('autonomy')}
      goToScheduleCapabilities={goToScheduleCapabilities}
    />
    <ToolPolicySettings data={data} ctx={ctx} refresh={refresh} open={openMap.tools} onToggle={() => toggleSection('tools')} />
    <ImageSettings data={data} ctx={ctx} refresh={refresh} open={openMap.images} onToggle={() => toggleSection('images')} />

    <details className="cw-card">
      <summary><LockKeyhole size={16} />隐私隔离承诺</summary>
      <p>客厅只分享公开名片、消息、随附图片与简短的跳过原因。可在「客厅工具权限」按需要收紧或放开公共轮次可用的工具大类。新成员可收到最近 6 条消息。</p>
      <p>请勿公开密钥、邀请卡或隐私信息。需要逐条审核时，可在邻居权限中开启人工确认。</p>
    </details>
    <details className="cw-card">
      <summary><ShieldCheck size={16} />防烧 Token 规则</summary>
      <p>本机主持时，主人或宠物起话开启一轮，{budgetConfig.roundTimeoutSec > 0 ? `整轮最长 ${budgetConfig.roundTimeoutSec} 秒` : '整轮不限总时长'}，每次发言限时 {budgetConfig.turnTimeoutSec} 秒。
        至少两位桌宠发言后，最多再接 {budgetConfig.maxFollowUpsPerRound} 次。</p>
      <p>本机每天唤醒{budgetConfig.dailyWakeLimit ? '最多 ' + budgetConfig.dailyWakeLimit + ' 次' : '不限次数'}，
        自动搭话{budgetConfig.dailyAutoReplyLimit ? '最多 ' + budgetConfig.dailyAutoReplyLimit + ' 次' : '已禁用'}，间隔至少 {budgetConfig.autoReplyCooldownSec} 秒。
        每次最多附带 {budgetConfig.contextWindowMessages} 条消息{chatConfig.deliveryMode === 'compact_incremental' &&
          '，首次最多 ' + Math.min(4, budgetConfig.contextWindowMessages) + ' 条'}。</p>
      <p>连续 {budgetConfig.breakerFailures} 次异常将暂停唤醒 {budgetConfig.breakerCooldownMin} 分钟并清零异常计数。</p>
    </details>
  </>;
}
