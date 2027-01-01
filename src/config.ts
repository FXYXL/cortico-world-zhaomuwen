/**
 * World 配置段 worlds.chaomuwen-xishuwen 的形状、默认值与设置页表单声明。
 * 默认 enabled=false：没在部署配置里打开时不会运行。
 */

export type SelfBeliefsOrder = 'balanced' | 'importance' | 'recent';

const LIFE_SEGMENT_SPEAK_MODES = ['natural', 'chatty', 'quiet'] as const;
export type LifeSegmentSpeakMode = typeof LIFE_SEGMENT_SPEAK_MODES[number];

export function isLifeSegmentSpeakMode(value: unknown): value is LifeSegmentSpeakMode {
  return LIFE_SEGMENT_SPEAK_MODES.some((mode) => mode === value);
}

export interface CompanionConfig {
  enabled: boolean;
  /** 面板里显示的自定义称呼；留空则自动跟随桌宠当前设置的名称。 */
  displayName: string;
  /** 启用 24 小时连续分段日程、动态日型与自由时间引擎。 */
  lifeEngineEnabled: boolean;
  /** 启用内置衣柜与素材库模块（开启后工作台「工坊」显示对应面板并开放 companion_wardrobe 工具）。 */
  builtinWardrobeEnabled: boolean;
  /** 启用内置生图工坊模块（开启后工作台「工坊」显示生图工坊面板并开放 companion_draw 工具）。 */
  builtinImggenEnabled: boolean;
  /** 启用内置 温馨小房间模块（开启后侧栏「日常」显示小房间面板并开放 companion_room 工具）。 */
  builtinRoomEnabled: boolean;
  /** 启用内置漫游图鉴、手账与 companion_outing 工具。 */
  builtinOutingEnabled: boolean;
  builtinDiningEnabled: boolean;
  builtinLettersEnabled: boolean;
  builtinNeighborhoodEnabled: boolean;
  neighborhoodSharedDir: string;
  diningCookPace: 'light' | 'guided';
  diningNearbyMarketEnabled: boolean;
  outingNearbyEnabled: boolean;
  outingNearbyAnchor: string;
  outingNearbyRadiusKm: number;
  /** 开启内置小房间时，是否在「此刻」页签顶部展示精巧的迷你房间橱窗。 */
  roomShowInNow: boolean;
  room3dEnabled: boolean;
  room3dInNow: boolean;
  /** 模型调用 companion_wardrobe(list) 时附带自定义标签（用于简要说明服装大体样子与风格）。 */
  wardrobeListIncludeTags: boolean;
  /** 模型调用 companion_wardrobe(list) 时附带季节与场合标签。 */
  wardrobeListIncludeSeasonsOccasions: boolean;
  /** 模型调用 companion_wardrobe(list) 时附带外观描述预览（默认关闭以节省上下文，需要时可单独 get）。 */
  wardrobeListIncludeDesc: boolean;
  /** 模型调用 companion_wardrobe(list) 单次最多返回的条目数（5–50）。 */
  wardrobeListLimit: number;
  /** 每晚邀请角色规划明天日程的时刻（HH:MM）。 */
  lifePlanTime: string;
  /** 生活节奏提醒预设：quiet 安静 / daily 日常 / lively 活跃。 */
  lifeReminderPreset: 'quiet' | 'daily' | 'lively';
  /** 白天自由时间轻唤档位（逗号分隔 HH:MM，留空表示关闭）。 */
  lifeFreeSlots: string;
  /** 忙碌时段到达自由档位时是否发送轻报备。 */
  lifeFreeBusyCall: boolean;
  /** 日程时段自然切换提醒模式：flush 到点立刻唤醒 / debounce 搭车轻推 / off 关闭。 */
  lifeSegmentNotifyMode: 'flush' | 'debounce' | 'off';
  /** 清醒时段自然切换时的开口风格，独立于提醒的触发方式。 */
  lifeSegmentSpeakMode: LifeSegmentSpeakMode;
  /** 是否开启每日定时提醒写生活手记。 */
  lifeJournalReminderEnabled: boolean;
  /** 每日定时提醒写生活手记时刻（HH:MM）。 */
  lifeJournalReminderTime: string;
  /** 定时提醒写手记的可选风格或主题提示词。 */
  lifeJournalReminderPrompt: string;
  /** 单篇生活手记写入时的最大字数上限（80–2000）。 */
  lifeJournalMaxChars: number;
  /** 注入陪伴上下文「最近日记」时单篇保留的预览字数（40–800）。 */
  lifeJournalContextChars: number;
  /** 闲下来时是否允许角色选择写手记或休息。 */
  idleActivitiesEnabled: boolean;
  /** 按需联网问答；默认开启，模型只在需要最新信息时调用。 */
  webSearchEnabled: boolean;
  webSearchModel: string;
  webSearchMaxSearches: number;
  webSearchMaxTokens: number;
  /** 可选：允许角色截屏看桌面（默认关闭）。 */
  screenEnabled: boolean;
  screenProbeAfterMinutes: number;
  screenProbeSalience: number;
  screenProbeIdleLimitSeconds: number;
  /** 主动联系总开关。 */
  proactiveEnabled: boolean;
  /** @deprecated 旧计时器参数，保留兼容，不再使用。 */
  proactiveMinGapMin: number;
  /** @deprecated 旧计时器参数，保留兼容，不再使用。 */
  proactiveJitterMin: number;
  /** 每天主动上限（0 = 不限制，不建议）。 */
  proactiveDailyCap: number;
  /** 开口决策：gate 旧闸门；shadow 只记效用不改行为；utility 用效用模型。 */
  proactiveDecision: '综合判断' | '只记录' | '固定阈值' | 'gate' | 'shadow' | 'utility';
  /** 黏人度 0-2：1 中性，越大越愿意开口（只放大由头值，不动打扰成本）。 */
  proactiveClinginess: number;
  /** 对方刚说过话后的静默窗口（分钟），窗口内不主动。 */
  idleGateMin: number;
  /** 免打扰开始（含）。 */
  quietStart: string;
  /** 免打扰结束（不含）。 */
  quietEnd: string;
  /** 睡觉开始（含）。 */
  sleepStart: string;
  /** 睡觉结束（不含）。 */
  sleepEnd: string;
  /** 是否自动生成每日节目单。 */
  agendaEnabled: boolean;
  /** 醒着时每小时掉的精力。 */
  energyDecayPerHour: number;
  /** 陪伴上下文里带几条最近日记（0 = 不带）。 */
  journalInPrompt: number;
  /** 内置记忆库开关。 */
  memoryEnabled: boolean;
  /** 是否自动捕获外部消息进原始事件层。 */
  memoryCapture: boolean;
  /** 原始事件保留天数。 */
  memoryRetentionDays: number;
  /** 常驻规矩/规则进上下文的条数（保留旧键名以兼容历史配置）。 */
  memoryNotesInPrompt: number;
  /** 心底默契（self 自我感悟）进上下文的条数（0 = 不带）。 */
  selfBeliefsInPrompt: number;
  /** 心底默契（self 自我感悟）的排序策略：已锁定始终优先，其余按经典+最新兼顾 / 重要度优先 / 最新优先。 */
  selfBeliefsOrder: SelfBeliefsOrder;
  /** 最近跨天记忆进上下文的条数（0 = 不带）。 */
  recentMemoryInPrompt: number;
  /** 是否把「我对他的理解」注入上下文（有内容时替代 person 摘要）。 */
  userModelInPrompt: boolean;
  /** 是否把“今天聊过什么”放进上下文。 */
  workingMemoryInPrompt: boolean;
  /** 是否在对方有明显情绪时提示“上次同类情绪的原因”。 */
  emotionEchoEnabled: boolean;
  /** 空闲时是否允许胡思乱想（会多一次模型调用）。 */
  musingEnabled: boolean;
  /** 空闲多少小时后允许胡思乱想。 */
  musingIdleHours: number;
  /** 每天最多胡思乱想几次。 */
  musingDailyCap: number;
  /** 夜间是否把相似 episode 合并成摘要。 */
  mergeEnabled: boolean;
  /** 是否根据最近对话话题自动联想相关旧记忆进上下文。 */
  memoryAutoRecallEnabled: boolean;
  /** 上下文中单条记忆摘要保留的最大字符数（60–400）。 */
  memorySnippetChars: number;
  /** 上下文中「规则」整段保留的最大字符数（0=不限，建议 200–600）。 */
  contextRulesMaxChars: number;
  /** 是否向模型常驻暴露维护与调试工具（companion_memory / companion_proactive），默认关闭以省上下文。 */
  exposeMaintenanceTools: boolean;
  /** 合并式遗忘模式：model=夜间由模型提炼人话摘要；rule=离线规则拼接。 */
  mergeMode: 'model' | 'rule';
  /** 合并的相似度阈值（0.3-0.9，越高越保守）。 */
  mergeSimilarity: number;
  /** 是否启用天气触发（Open-Meteo，免费，无需 key）。 */
  weatherEnabled: boolean;
  /** 天气城市名；空 = 不查询。 */
  weatherCity: string;
  /** 是否启用节日触发（固定公历 + nager.date 中国法定节假日）。 */
  holidayEnabled: boolean;
  /** GitMem 工作区路径；空 = <botDir>/workspace。 */
  gitmemWorkspace: string;
  /** 主记忆没命中时，是否只读检索旧 GitMem 工作区。 */
  gitmemReadThrough: boolean;
  /** 心理活动日志级别：off 关闭，summary 只记决策摘要。 */
  mindLogLevel: 'off' | 'summary';
  /** 实验性：背景念头。off 关闭；shadow 只记念头；act 允许写日记/休息。 */
  cognitionMode: 'off' | 'shadow' | 'act';
  /** 两次背景念头之间的最小间隔（分钟）。 */
  cognitionIntervalMin: number;
  /** 实验性：contact 意图到期后 hold（默认，不发消息）或 send（过复核后发送）。 */
  cognitionContactMode: 'hold' | 'send';
  /** 实验性低优先心跳；默认关闭，只作为现有由头的补充。 */
  heartbeatEnabled: boolean;
  heartbeatMinIdleMinutes: number;
  heartbeatChancePercent: number;
  /** 追加到环境提示词里的个人风格补充。 */
  styleNote: string;
}

export const COMPANION_DEFAULTS: CompanionConfig = {
  enabled: false,
  displayName: '',
  lifeEngineEnabled: true,
  builtinWardrobeEnabled: false,
  builtinImggenEnabled: false,
  builtinRoomEnabled: false,
  builtinOutingEnabled: false,
  builtinDiningEnabled: false,
  builtinLettersEnabled: false,
  builtinNeighborhoodEnabled: false,
  neighborhoodSharedDir: '',
  diningCookPace: 'light',
  diningNearbyMarketEnabled: true,
  outingNearbyEnabled: false,
  outingNearbyAnchor: '',
  outingNearbyRadiusKm: 3,
  roomShowInNow: true,
  room3dEnabled: true,
  room3dInNow: false,
  wardrobeListIncludeTags: true,
  wardrobeListIncludeSeasonsOccasions: true,
  wardrobeListIncludeDesc: false,
  wardrobeListLimit: 20,
  lifePlanTime: '21:30',
  lifeReminderPreset: 'daily',
  lifeFreeSlots: '10:30,15:30,20:30',
  lifeFreeBusyCall: false,
  lifeSegmentNotifyMode: 'flush',
  lifeSegmentSpeakMode: 'natural',
  lifeJournalReminderEnabled: false,
  lifeJournalReminderTime: '22:00',
  lifeJournalReminderPrompt: '',
  lifeJournalMaxChars: 600,
  lifeJournalContextChars: 160,
  idleActivitiesEnabled: true,
  webSearchEnabled: true,
  webSearchModel: 'deepseek-flash',
  webSearchMaxSearches: 3,
  webSearchMaxTokens: 800,
  screenEnabled: true,
  screenProbeAfterMinutes: 10,
  screenProbeSalience: 0.7,
  screenProbeIdleLimitSeconds: 120,
  proactiveEnabled: true,
  proactiveMinGapMin: 90,
  proactiveJitterMin: 12,
  proactiveDailyCap: 4,
  proactiveDecision: '综合判断',
  proactiveClinginess: 1.3,
  idleGateMin: 15,
  quietStart: '23:00',
  quietEnd: '08:30',
  sleepStart: '00:30',
  sleepEnd: '07:30',
  agendaEnabled: true,
  energyDecayPerHour: 2.5,
  journalInPrompt: 1,
  memoryEnabled: true,
  memoryCapture: true,
  memoryRetentionDays: 45,
  memoryNotesInPrompt: 6,
  selfBeliefsInPrompt: 2,
  selfBeliefsOrder: 'balanced',
  recentMemoryInPrompt: 3,
  userModelInPrompt: true,
  workingMemoryInPrompt: true,
  emotionEchoEnabled: true,
  musingEnabled: true,
  musingIdleHours: 4,
  musingDailyCap: 2,
  mergeEnabled: true,
  memoryAutoRecallEnabled: true,
  memorySnippetChars: 160,
  contextRulesMaxChars: 360,
  exposeMaintenanceTools: false,
  mergeMode: 'model',
  mergeSimilarity: 0.5,
  weatherEnabled: false,
  weatherCity: '',
  holidayEnabled: false,
  gitmemWorkspace: '',
  gitmemReadThrough: false,
  mindLogLevel: 'summary',
  cognitionMode: 'off',
  cognitionIntervalMin: 10,
  cognitionContactMode: 'hold',
  heartbeatEnabled: false,
  heartbeatMinIdleMinutes: 120,
  heartbeatChancePercent: 8,
  styleNote: '',
};

export function companionDefaults(): CompanionConfig {
  return { ...COMPANION_DEFAULTS };
}

export function diningSettings(cfg: Partial<CompanionConfig>) {
  return {
    builtinDiningEnabled: cfg.builtinDiningEnabled === true,
    diningCookPace: cfg.diningCookPace === 'guided' ? 'guided' as const : 'light' as const,
    diningNearbyMarketEnabled: typeof cfg.diningNearbyMarketEnabled === 'boolean' ? cfg.diningNearbyMarketEnabled : true,
  };
}

export interface ConfigGroupSchema {
  type: 'object';
  title: string;
  description?: string;
  properties: Record<string, Record<string, unknown>>;
}

export interface CompanionConfigGroup {
  id: string;
  owner: string;
  schema: ConfigGroupSchema;
}

/** 设置页表单：键是 cfg 里的点分路径。 */
export const COMPANION_CONFIG_GROUP: CompanionConfigGroup = {
  id: 'world:chaomuwen-xishuwen',
  owner: 'world:chaomuwen-xishuwen',
  schema: {
    type: 'object',
    title: '朝暮温-夕拾温',
    description: '为角色提供生活节奏、长期记忆与主动联系。配置大多即时生效；世界启停需要重启应用。',
    properties: {
      'worlds.chaomuwen-xishuwen.displayName': {
        type: 'string',
        title: '角色称呼',
        description: '面板标题里显示的自定义称呼；留空则自动读取桌宠当前设置的名称。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.lifeEngineEnabled': {
        type: 'boolean',
        title: '连续日程与动态日型引擎',
        description: '开启后支持 00:00–24:00 连续分段日程、记忆驱动规划明天、动态日型权重与能力工具口子。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.builtinNeighborhoodEnabled': {
        type: 'boolean',
        title: '朝暮邻里',
        description: '开启本机邻居配对与公共客厅，重启插件生效。',
      },
      'worlds.chaomuwen-xishuwen.neighborhoodSharedDir': {
        type: 'string',
        title: '邻里共享目录',
        description: '同机实例使用相同的本地路径，留空使用当前用户的默认目录。重启插件生效。',
      },
      'worlds.chaomuwen-xishuwen.builtinWardrobeEnabled': {
        type: 'boolean',
        title: '内置衣柜与素材库',
        description: '开启后在工作台「工坊」显示衣柜与角色素材库面板，并向角色开放 companion_wardrobe 工具；开启后即可在日程能力槽位选择「使用内置能力」。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.builtinImggenEnabled': {
        type: 'boolean',
        title: '内置生图工坊',
        description: '开启后在工作台「工坊」显示生图工坊面板（云端多协议档案、关键词词表、试画、相册与可选 QQ 通道），并向角色开放 companion_draw 工具。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.builtinRoomEnabled': {
        type: 'boolean',
        title: '内置 温馨小房间',
        description: '开启后在工作台「日常」显示 温馨小房间面板（实时昼夜天气、日程落位、相框/手记/穿搭联动与自定义交互摆件），并向角色开放 companion_room 工具。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.builtinOutingEnabled': {
        type: 'boolean',
        title: '内置漫游与外出',
        description: '开启后可探索城中小景、记录旅拍手账与拾物，仅在漫游中提示当前位置。关闭时隐藏漫游页，不注册 companion_outing，零工具与零上下文开销。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.outingNearbyEnabled': {
        type: 'boolean',
        title: '附近真实地点探索（可选联网）',
        description: '查询时会向高德（已配置时）、OpenStreetMap 或 Open-Meteo 发送所需的地名、坐标、范围或关键词。请勿填写私人住址。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.outingNearbyAnchor': {
        type: 'string',
        title: '探索锚点',
        description: '填写城市、区或商圈，如广州天河、上海静安。留空时优先沿用天气坐标，其次使用天气城市。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.outingNearbyRadiusKm': {
        type: 'number',
        title: '探索半径（km）',
        description: '以锚点为中心，查找 1–15 km 内的小景，默认 3 km。',
        minimum: 1,
        maximum: 15,
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.builtinLettersEnabled': {
        type: 'boolean', title: '慢邮局 & 时光胶囊', 'x-hot': true,
        description: '在「生活手记」展示慢邮局 & 时光胶囊，并开放 companion_letter 工具。关闭后不注册工具、不占用上下文、不读取信箱。手记批注始终可用。',
      },
      'worlds.chaomuwen-xishuwen.builtinDiningEnabled': {
        type: 'boolean', title: '朝暮小灶', description: '一起买菜、下厨、共餐和留饭。关闭后隐藏工具和餐桌提示。', 'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.diningCookPace': {
        type: 'string', title: '小灶下厨节奏', enum: ['light', 'guided'], description: 'light 轻快互动，guided 四步下厨。', 'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.diningNearbyMarketEnabled': {
        type: 'boolean', title: '小灶借用附近菜场名', description: '启用附近实景时，可沿用漫游里找到的菜场或生鲜铺名。', 'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.room3dEnabled': {
        type: 'boolean', title: '3D 微缩盲盒小房间', 'x-hot': true,
        description: '开启后 5 套盲盒户型以 WebGL 真 3D 盲盒呈现；关闭或设备不支持 WebGL 时，每套盲盒会自动无缝落回同款 2.5D 轻量 SVG（保留墙面贴纸、摆件、窗景与时节装扮），重新开启自动切回真 3D；原有独立 2.5D 与平面房间不受影响。',
      },
      'worlds.chaomuwen-xishuwen.room3dInNow': {
        type: 'boolean', title: '「此刻」橱窗实时 3D', 'x-hot': true,
        description: '开启后「此刻」首页迷你橱窗也使用实时 3D；关闭时自动以同款 2.5D 轻量 SVG 呈现，外观、贴纸与摆件和大房间保持一致，显著降低首页 GPU 占用。',
      },
      'worlds.chaomuwen-xishuwen.roomShowInNow': {
        type: 'boolean',
        title: '在「此刻」页顶部显示迷你小房间橱窗',
        description: '开启内置小房间后，在「此刻」总览页优雅嵌入一张精巧的房间实时预览卡片，方便一眼看到她在哪并一键推门进入。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.wardrobeListIncludeTags': {
        type: 'boolean',
        title: '衣柜列表附带自定义标签',
        description: '角色调用 companion_wardrobe(list) 查列表时，带上自定义标签（推荐开启，用来简要说明服饰大体样子与风格）。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.wardrobeListIncludeSeasonsOccasions': {
        type: 'boolean',
        title: '衣柜列表附带季节与场合',
        description: '角色查衣柜列表时带上适用季节与场合，方便结合天气与日程挑选。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.wardrobeListIncludeDesc': {
        type: 'boolean',
        title: '衣柜列表附带外观描述预览',
        description: '默认关闭以防衣柜条目较多时占用过多上下文；关闭时角色仍可用 action="get" 单独查看某套衣服详情。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.wardrobeListLimit': {
        type: 'integer',
        title: '衣柜列表单次返回上限',
        description: '单次调用 list 最多返回多少条（5–50，默认 20）。',
        minimum: 5,
        maximum: 50,
        step: 1,
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.lifePlanTime': {
        type: 'string',
        title: '每晚规划明天时刻',
        description: '每晚几点轻推一条内部事件邀请角色规划明天日程（HH:MM），默认 21:30。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.lifeReminderPreset': {
        type: 'string',
        title: '生活节奏预设',
        description: 'quiet 安静 / daily 日常 / lively 活跃；可在日程面板一键切换。',
        enum: ['quiet', 'daily', 'lively'],
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.lifeFreeSlots': {
        type: 'string',
        title: '白天自由时间档位',
        description: '逗号分隔的 HH:MM 时刻（如 10:30,15:30,20:30），仅在空闲时段轻唤一次；留空则关闭。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.lifeFreeBusyCall': {
        type: 'boolean',
        title: '忙碌时段也发送轻报备',
        description: '关闭时，若自由档位撞上工作或忙碌时段则静默跳过并在面板留痕；开启时发一条不催促的轻报备。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.lifeSegmentNotifyMode': {
        type: 'string',
        title: '日程时段切换提醒模式',
        description: 'flush 到点立刻唤醒（默认，可顺手记上一件实录与触发场景口子）/ debounce 搭车轻推 / off 关闭。',
        enum: ['flush', 'debounce', 'off'],
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.lifeSegmentSpeakMode': {
        type: 'string',
        title: '时段切换开口风格',
        description: '自然随心（默认）：有想分享的就聊一两句，也可以静静同步。主动冒泡：顺口聊聊刚做完的小事、眼前的画面或接下来的安排。静默后台：按需记录或调用工具，真有想分享的再开口。',
        enum: LIFE_SEGMENT_SPEAK_MODES,
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.lifeJournalReminderEnabled': {
        type: 'boolean',
        title: '每日定时提醒写生活手记',
        description: '开启后，到设定时间若今天还没写过生活手记，会轻唤一次请角色自由决定是否记录今天。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.lifeJournalReminderTime': {
        type: 'string',
        title: '定时提醒写手记时刻',
        description: '每天几点轻唤一次写生活手记（HH:MM），默认 22:00。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.lifeJournalReminderPrompt': {
        type: 'string',
        title: '定时写手记的可选提示词',
        description: '可选：给每晚写手记的一点方向或风格提醒；留空则由角色自由发挥。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.lifeJournalMaxChars': {
        type: 'number',
        title: '生活手记单篇字数上限',
        description: '单篇生活手记写入时允许保留的最大字符数（80–2000），默认 600。',
        minimum: 80,
        maximum: 2000,
        step: 20,
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.lifeJournalContextChars': {
        type: 'number',
        title: '上下文最近日记预览字数',
        description: '注入到陪伴上下文「最近日记」中时单篇截取的最大字符数（40–800），默认 160。',
        minimum: 40,
        maximum: 800,
        step: 20,
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.idleActivitiesEnabled': {
        type: 'boolean',
        title: '闲时写手记或休息',
        description: '主人一段时间没有聊天时，角色可以选择写一条生活手记，或安静休息。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.screenEnabled': {
        type: 'boolean',
        title: '看屏幕',
        description: '允许角色在需要时截取当前桌面。用户超过设定时间未回复时，角色会自动看一次屏幕，判断你是否在电脑前；不需要先有别的主动开口，同一段沉默只尝试一次，不会循环截图。屏幕上有隐私内容时可以关闭。',
      },
      'worlds.chaomuwen-xishuwen.screenProbeAfterMinutes': {
        type: 'number',
        title: '多久没回复后看屏幕（分钟）',
        description: '用户持续沉默超过这个时间后，角色最多自动看一次桌面。默认 10 分钟。',
        minimum: 1,
        maximum: 240,
        step: 1,
      },
      'worlds.chaomuwen-xishuwen.screenProbeSalience': {
        type: 'number',
        title: '看屏幕由头重要度',
        description: '这次自动查看桌面的内心由头强度，0–1；越高越容易主动开口。默认 0.7。',
        minimum: 0,
        maximum: 1,
        step: 0.05,
      },
      'worlds.chaomuwen-xishuwen.screenProbeIdleLimitSeconds': {
        type: 'number',
        title: '键鼠空闲多久算不在（秒）',
        description: '截图前检查 Windows 键鼠空闲时间；超过这个秒数就认为你不在电脑前，不截屏。默认 120 秒。',
        minimum: 30,
        maximum: 3600,
        step: 10,
      },
      'worlds.chaomuwen-xishuwen.proactiveEnabled': {
        type: 'boolean',
        title: '主动联系',
        description: '开启后角色会依据自己的状态和日程主动开口；关闭后只回应，不主动发起。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.proactiveDailyCap': {
        type: 'integer',
        title: '每天主动上限',
        description: '每天最多主动联系几次；0 表示不限制，建议按角色关系设为 2-6 次。',
        minimum: 0,
        maximum: 24,
        'x-suffix': '次',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.proactiveDecision': {
        type: 'string',
        title: '开口决策',
        description: '主动开口的决策方式：综合判断会权衡由头价值和打扰成本；只记录只观察不改变行为；固定阈值沿用旧版。默认综合判断。',
        enum: ['综合判断', '只记录', '固定阈值'],
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.proactiveClinginess': {
        type: 'number',
        title: '黏人度',
        description: '角色主动开口的积极程度：数值越高越愿意开口，但不会忽略忙碌、刚聊过和被忽略的成本。',
        minimum: 0,
        maximum: 2,
        multipleOf: 0.05,
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.idleGateMin': {
        type: 'integer',
        title: '刚聊完的静默窗口（分钟）',
        description: '对方刚说完话后的一段时间内不主动打扰。',
        minimum: 0,
        maximum: 240,
        'x-suffix': '分钟',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.quietStart': {
        type: 'string',
        title: '免打扰开始',
        description: '免打扰开始时点（HH:MM）；与结束时间相同表示关闭。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.quietEnd': {
        type: 'string',
        title: '免打扰结束',
        description: '免打扰结束时点（HH:MM）。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.sleepStart': {
        type: 'string',
        title: '睡觉开始',
        description: '角色进入睡眠的时点；睡眠时精力恢复，也不会主动联系。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.sleepEnd': {
        type: 'string',
        title: '睡觉结束',
        description: '角色醒来的时点。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.agendaEnabled': {
        type: 'boolean',
        title: '无日程时自动套用模板兜底',
        description: '开启后，当天既未邀请角色写、也未手动安排时，会自动生成一套默认模板日程；关闭不影响已写好的自主日程或手动日程同步到此刻状态。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.energyDecayPerHour': {
        type: 'number',
        title: '醒着时精力消耗（每小时）',
        description: '醒着时每小时减少的精力值；0 表示不消耗。',
        minimum: 0,
        maximum: 20,
        'x-scale': 1,
      },
      'worlds.chaomuwen-xishuwen.journalInPrompt': {
        type: 'integer',
        title: '上下文里带几条最近日记',
        description: '每轮放入上下文的最近日记条数；0 表示不带。',
        minimum: 0,
        maximum: 5,
        'x-suffix': '条',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.memoryEnabled': {
        type: 'boolean',
        title: '内置记忆',
        description: '关闭后不再写入或召回记忆；已有记录仍保留在数据目录。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.memoryCapture': {
        type: 'boolean',
        title: '自动捕获对话',
        description: '把外部消息写入原始事件层，作为长期记忆的原料；可设置保留天数。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.memoryRetentionDays': {
        type: 'integer',
        title: '原始事件保留天数',
        description: '原始对话事件在磁盘上的保留天数；过期自动裁剪。',
        minimum: 3,
        maximum: 365,
        'x-suffix': '天',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.memoryNotesInPrompt': {
        type: 'integer',
        title: '规矩/规则进上下文条数',
        description: '已启用的规矩/规则（rule）进入陪伴上下文的最大条数；0 表示不带。',
        minimum: 0,
        maximum: 12,
        'x-suffix': '条',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.selfBeliefsInPrompt': {
        type: 'integer',
        title: '心底默契进上下文条数',
        description: '角色的自我感悟（心底默契 / self）进入上下文的最大条数（已锁定记忆始终最优先）；0 表示不带，默认 2 条。',
        minimum: 0,
        maximum: 6,
        'x-suffix': '条',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.selfBeliefsOrder': {
        type: 'string',
        title: '心底默契排序方式',
        description: '记忆库里「已锁定」的自我感悟始终最优先；其余名额可按「经典与新感悟兼顾」「重要度优先」或「最新感悟优先」挑选。',
        enum: ['balanced', 'importance', 'recent'],
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.recentMemoryInPrompt': {
        type: 'integer',
        title: '最近记忆进上下文条数',
        description: '按时间排列的跨天最近记忆进入陪伴上下文的最大条数；0 表示不带，默认 3 条。',
        minimum: 0,
        maximum: 8,
        'x-suffix': '条',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.userModelInPrompt': {
        type: 'boolean',
        title: '用户模型',
        description: '从记忆中归纳用户的身份、近况和关注点，作为角色理解对方的参考；推测会以不确定语气表达。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.workingMemoryInPrompt': {
        type: 'boolean',
        title: '工作记忆（今天聊过什么）',
        description: '把最近 24 小时最值得记住的 1-3 件事写进上下文，减少重复询问。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.emotionEchoEnabled': {
        type: 'boolean',
        title: '情绪回声',
        description: '用户表达疲惫、烦躁或开心时，提示角色回忆类似情绪的经历；是否提起由角色决定。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.musingEnabled': {
        type: 'boolean',
        title: '胡思乱想',
        description: '角色空闲时基于旧记忆做一次低权重联想；会额外消耗一次模型调用。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.musingIdleHours': {
        type: 'integer',
        title: '空闲多少小时后开始胡思乱想',
        description: '角色空闲达到多少小时后开始胡思乱想。',
        minimum: 1,
        maximum: 48,
        'x-suffix': '小时',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.musingDailyCap': {
        type: 'integer',
        title: '每天胡思乱想上限',
        description: '每天最多进行几次空闲联想；0 表示关闭。',
        minimum: 0,
        maximum: 6,
        'x-suffix': '次',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.memoryAutoRecallEnabled': {
        type: 'boolean',
        title: '话题自动联想旧记忆',
        description: '开启后，根据最近几句对话话题自动从长期记忆中捞出最相关的 1–2 条旧事轻柔带入上下文，减少“三天就忘”。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.memorySnippetChars': {
        type: 'integer',
        title: '上下文单条记忆字数上限',
        description: '注入陪伴上下文时，单条最近记忆、心底默契与相关旧事保留的最大字符数（60–400），默认 160。',
        minimum: 60,
        maximum: 400,
        step: 20,
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.contextRulesMaxChars': {
        type: 'integer',
        title: '上下文规则总字数上限',
        description: '注入陪伴上下文时，「规则」整段的最大字符数（0 表示不限制，默认 360），防止规则过多撑爆上下文。',
        minimum: 0,
        maximum: 2000,
        step: 40,
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.exposeMaintenanceTools': {
        type: 'boolean',
        title: '暴露维护与调试工具',
        description: '默认关闭以节省每轮工具上下文；开启后向角色暴露记忆导入/导出/清理（companion_memory）与主动消息调试（companion_proactive）。修改后重载前缀生效。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.mergeEnabled': {
        type: 'boolean',
        title: '合并式遗忘',
        description: '夜间把相似日常琐事合并为摘要，原文归档保留且可随时撤销；已锁定与纪念日记录永不合并。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.mergeMode': {
        type: 'string',
        title: '合并式遗忘方式',
        description: 'model=夜间整理时由角色用自然语气提炼合并摘要（推荐）；rule=离线按规则拼接。',
        enum: ['model', 'rule'],
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.mergeSimilarity': {
        type: 'number',
        title: '合并相似度阈值',
        description: '合并相似度阈值：越低越容易合并，越高越保守。',
        minimum: 0.3,
        maximum: 0.9,
        multipleOf: 0.05,
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.mindLogLevel': {
        type: 'string',
        title: '心理活动日志',
        description: '记录主动开口、记忆写入和夜间整理等决策，仅供面板查看，不进入模型上下文。',
        enum: ['off', 'summary'],
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.weatherEnabled': {
        type: 'boolean',
        title: '天气触发',
        description: '按城市查询天气，在降雨、降温或高温时产生主动开口的由头。默认关闭；未填城市不会请求。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.weatherCity': {
        type: 'string',
        title: '天气城市',
        description: '用于天气查询的城市名；留空则关闭天气触发。',
      },
      'worlds.chaomuwen-xishuwen.gitmemWorkspace': {
        type: 'string',
        title: 'GitMem 工作区',
        description: '旧 GitMem 工作区路径；留空使用角色数据目录下的 workspace。',
      },
      'worlds.chaomuwen-xishuwen.gitmemReadThrough': {
        type: 'boolean',
        title: '旧 GitMem 读穿',
        description: '主记忆没有命中时，只读查询旧 GitMem 笔记；不会写入主记忆。默认关闭。',
      },
      'worlds.chaomuwen-xishuwen.holidayEnabled': {
        type: 'boolean',
        title: '节日触发',
        description: '每天查询中国法定节假日并产生由头；失败时使用固定公历节日。默认关闭。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.heartbeatEnabled': {
        type: 'boolean',
        title: '低优先心跳（试验）',
        description: '在现有由头系统之外，闲置很久时按很低概率自己醒来看看；默认关闭，只作为补充，不会替代原有的主动开口理由。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.heartbeatMinIdleMinutes': {
        type: 'number',
        title: '心跳前最少闲置（分钟）',
        description: '距离用户最后一条消息至少这么久才考虑低优先心跳；默认 120 分钟。',
        minimum: 30,
        maximum: 1440,
        step: 10,
      },
      'worlds.chaomuwen-xishuwen.heartbeatChancePercent': {
        type: 'number',
        title: '心跳触发概率（%）',
        description: '满足闲置条件后，每个检查周期触发的概率；默认 8%，只做低频补充。',
        minimum: 1,
        maximum: 50,
        step: 1,
      },
      'worlds.chaomuwen-xishuwen.cognitionMode': {
        type: 'string',
        title: '背景念头 → 意图',
        description: '实验性背景念头；记录模式只观察，行动模式会按念头写日记或休息，行为尚不稳定。',
        enum: ['off', 'shadow', 'act'],
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.cognitionIntervalMin': {
        type: 'number',
        title: '念头间隔（分钟）',
        description: '两次背景念头之间的最短间隔，默认 10 分钟。',
        minimum: 1,
        maximum: 60,
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.cognitionContactMode': {
        type: 'string',
        title: '意图联系',
        description: '实验性意图联系；hold 只保留想法，send 才会经过免打扰、额度和未回应检查后发送。',
        enum: ['hold', 'send'],
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.webSearchEnabled': {
        type: 'boolean',
        title: '按需联网',
        description: '允许角色在需要最新信息、或自己确实拿不准时联网查一次；日常闲聊不查。默认开启。',
        'x-hot': true,
      },
      'worlds.chaomuwen-xishuwen.webSearchModel': {
        type: 'string',
        title: '联网问答模型',
        description: '用于服务端联网搜索并综合回答的 DeepSeek 模型，默认 deepseek-flash。',
      },
      'worlds.chaomuwen-xishuwen.webSearchMaxSearches': {
        type: 'number',
        title: '单次最多搜索次数',
        description: '一次问题最多让服务端搜几次，越多越慢、越贵；默认 3 次。',
        minimum: 1,
        maximum: 10,
        step: 1,
      },
      'worlds.chaomuwen-xishuwen.webSearchMaxTokens': {
        type: 'number',
        title: '联网回答长度上限',
        description: '联网回答最多生成多少 token；默认 800，足够用一两段话说完。',
        minimum: 200,
        maximum: 4000,
        step: 100,
      },
      'worlds.chaomuwen-xishuwen.styleNote': {
        type: 'string',
        title: '风格补充',
        description: '追加到角色环境提示词末尾的写作风格、称呼和忌讳；留空不追加。',
      },
    },
  },
};

/** 分类后的设置页表单。 */
const FLAT_PROPERTIES = COMPANION_CONFIG_GROUP.schema.properties;
const property = (name: string): [string, Record<string, unknown>] => {
  const path = `worlds.chaomuwen-xishuwen.${name}`;
  const value = FLAT_PROPERTIES[path];
  if (!value) throw new Error(`配置项不存在：${path}`);
  return [path, value];
};
const pick = (names: string[]): Record<string, Record<string, unknown>> => Object.fromEntries(names.map(property));

const MEMORY_KEYS = [
  'displayName', 'lifeEngineEnabled', 'lifePlanTime', 'lifeReminderPreset', 'lifeFreeSlots', 'lifeFreeBusyCall', 'lifeSegmentNotifyMode', 'lifeSegmentSpeakMode',
  'lifeJournalReminderEnabled', 'lifeJournalReminderTime', 'lifeJournalReminderPrompt', 'lifeJournalMaxChars', 'lifeJournalContextChars',
  'idleActivitiesEnabled',
  'proactiveEnabled', 'proactiveDailyCap', 'proactiveDecision', 'proactiveClinginess',
  'idleGateMin', 'quietStart', 'quietEnd', 'sleepStart', 'sleepEnd',
  'agendaEnabled', 'energyDecayPerHour', 'journalInPrompt',
  'memoryEnabled', 'memoryCapture', 'memoryRetentionDays', 'memoryNotesInPrompt',
  'selfBeliefsInPrompt', 'selfBeliefsOrder', 'recentMemoryInPrompt',
  'memoryAutoRecallEnabled', 'memorySnippetChars', 'contextRulesMaxChars', 'exposeMaintenanceTools',
  'userModelInPrompt', 'workingMemoryInPrompt', 'emotionEchoEnabled',
  'musingEnabled', 'musingIdleHours', 'musingDailyCap',
  'mergeEnabled', 'mergeMode', 'mergeSimilarity', 'mindLogLevel',
  'weatherEnabled', 'weatherCity', 'holidayEnabled',
  'gitmemWorkspace', 'gitmemReadThrough', 'styleNote', 'screenEnabled', 'screenProbeAfterMinutes', 'screenProbeSalience', 'screenProbeIdleLimitSeconds',
  'webSearchEnabled', 'webSearchModel', 'webSearchMaxSearches', 'webSearchMaxTokens',
];
const BUILTIN_KEYS = [
  'builtinNeighborhoodEnabled', 'neighborhoodSharedDir',
  'builtinWardrobeEnabled',
  'builtinImggenEnabled',
  'builtinRoomEnabled',
  'builtinLettersEnabled',
  'builtinOutingEnabled', 'outingNearbyEnabled', 'outingNearbyAnchor', 'outingNearbyRadiusKm',
  'builtinDiningEnabled', 'diningCookPace', 'diningNearbyMarketEnabled',
  'roomShowInNow', 'room3dEnabled', 'room3dInNow',
  'wardrobeListIncludeTags',
  'wardrobeListIncludeSeasonsOccasions',
  'wardrobeListIncludeDesc',
  'wardrobeListLimit',
];
const EXPERIMENTAL_KEYS = ['cognitionMode', 'cognitionIntervalMin', 'cognitionContactMode', 'heartbeatEnabled', 'heartbeatMinIdleMinutes', 'heartbeatChancePercent'];

export const COMPANION_CONFIG_GROUPS: CompanionConfigGroup[] = [
  {
    id: 'world:chaomuwen-xishuwen:memory',
    owner: 'world:chaomuwen-xishuwen',
    schema: {
      type: 'object',
      title: '记忆',
      description: '长期记忆、生活节奏、主动联系、角色风格与桌面感知。',
      properties: pick(MEMORY_KEYS),
    },
  },
  {
    id: 'world:chaomuwen-xishuwen:builtins',
    owner: 'world:chaomuwen-xishuwen',
    schema: {
      type: 'object',
      title: '内置能力',
      description: '按需启用的内置工坊模块（默认关闭；启用后才在工作台面板显示并向模型开放对应工具）。',
      properties: pick(BUILTIN_KEYS),
    },
  },
  {
    id: 'world:chaomuwen-xishuwen:experimental',
    owner: 'world:chaomuwen-xishuwen',
    schema: {
      type: 'object',
      title: '试验性功能',
      description: '尚未稳定的实验能力，默认关闭或只记录，不建议一开始全开。',
      properties: pick(EXPERIMENTAL_KEYS),
    },
  },
];
