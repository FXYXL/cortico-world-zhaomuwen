/**
 * 工具声明（只给模型看的 schema）。handler 在 world.ts 里按 name 分发。
 * 单独放一个文件，是为了让 describe（扩展自描述）和运行时工具表共用同一份定义，不会漂。
 */
import type { ToolSpec } from 'cortico/core/types.ts';

const obj = (properties: Record<string, unknown>, required: string[]): Record<string, unknown> => ({
  type: 'object',
  additionalProperties: false,
  properties,
  required,
});

export const TOOL_SPECS: ToolSpec[] = [
  {
    name: 'companion_state',
    description:
      '查看或修改你自己此刻的状态：精力、心情、正在做什么、在哪。'
      + 'action=get 只读；action=update 只改传入的字段。状态是你自己的，不要把清单念给对方听。',
    parameters: obj(
      {
        action: { type: 'string', enum: ['get', 'update'], description: 'get=读取，update=修改' },
        energy: { type: 'number', minimum: 0, maximum: 100, description: '精力 0-100' },
        mood: { type: 'number', minimum: 0, maximum: 100, description: '心情 0-100' },
        activity: { type: 'string', description: '正在做的事，例如「看窗外」' },
        location: { type: 'string', description: '所在位置，例如「窗台」' },
      },
      ['action'],
    ),
    tags: ['read', 'write'],
    usage: '对方问「你在干嘛」时可以直接用状态回答；一天结束时可以把精力改低一点，让它像个会累的人。',
  },
  {
    name: 'companion_agenda',
    description:
      '查看或安排你今天的节目单。action=get 读取；action=set 整体替换；action=add 追加；action=clear 清空。'
      + '时间是 24 小时制 HH:MM。日程会影响你的状态，也会成为主动开口的由头。',
    parameters: obj(
      {
        action: { type: 'string', enum: ['get', 'set', 'add', 'clear'] },
        items: {
          type: 'array',
          description: '日程项；set 用整表，add 用第一项',
          items: {
            type: 'object',
            properties: {
              time: { type: 'string', description: 'HH:MM' },
              title: { type: 'string', description: '做什么' },
              place: { type: 'string', description: '在哪，可省略' },
            },
            required: ['time', 'title'],
          },
        },
      },
      ['action'],
    ),
    tags: ['read', 'write'],
    usage: '早上可以自己排一份；对方约了具体时间也记进来。不用每天排满，留白才像日子。',
  },
  {
    name: 'companion_profile',
    description:
      '读或写「关系卡」：你怎么称呼对方、是什么关系、生日、要记住的偏好。'
      + 'action=get 读取；action=set 更新传入字段（notes 会合并去重）。key 缺省 main。',
    parameters: obj(
      {
        action: { type: 'string', enum: ['get', 'set', 'list'] },
        key: { type: 'string', description: '关系卡键，缺省 main；action=list 时忽略' },
        name: { type: 'string', description: '称呼' },
        relation: { type: 'string', description: '关系，例如 主人/搭档' },
        birthday: { type: 'string', description: 'MM-DD 或 YYYY-MM-DD' },
        notes: {
          type: 'array',
          items: { type: 'string' },
          description: '要记住的偏好或事实，逐条',
        },
      },
      ['action'],
    ),
    tags: ['read', 'write'],
    usage: '对方说「我叫……」「以后叫我……」时写进去；不要每次都问一遍同样的信息。',
  },
  {
    name: 'companion_journal',
    description:
      '写或读你的日记。action=write 记一条（默认 kind=日记）；action=read 读最近几条。'
      + '日记会在下次对话的陪伴上下文里出现一条，别写成汇报。',
    parameters: obj(
      {
        action: { type: 'string', enum: ['write', 'read'] },
        text: { type: 'string', description: '正文' },
        kind: { type: 'string', description: '日记 / 梦 / 事件，缺省 日记' },
        limit: { type: 'number', minimum: 1, maximum: 20, description: 'read 时读几条，缺省 3' },
      },
      ['action'],
    ),
    tags: ['read', 'write'],
    usage: '一天结束、或白天发生了值得记住的小事时写一条；不必每轮都写。',
  },
  {
    name: 'companion_proactive',
    description:
      '主动开口的开关与自检。action=status 看现在会不会开口、被什么拦着；'
      + 'action=trigger 立刻按当前状态开口一次（测试用，会跳过免打扰与间隔）。',
    parameters: obj(
      { action: { type: 'string', enum: ['status', 'trigger'] } },
      ['action'],
    ),
    tags: ['read', 'flow'],
    usage: '只在对方明确让你试试主动消息时用 trigger；日常不要自己触发。',
  },
  {
    name: 'companion_recall',
    description:
      '在你自己的记忆库里检索（经历/事实/人物/约定/自我/规则 + 最近捕获的对话）。 '
      + '想不起对方说过的某件事、某个约定或某个人的偏好时用它，不要凭空编回忆；查不到就直说想不起来。'
      + '默认不含已归档的合并原文；需要翻旧账时 includeArchived=true。',
    parameters: obj(
      {
        query: { type: 'string', description: '关键词，中文直接写，例如「生日」「水群」' },
        limit: { type: 'number', minimum: 1, maximum: 10, description: '最多几条，缺省 5' },
        includeArchived: { type: 'boolean', description: '是否连已归档的原文一起查' },
        scope: { type: 'string', description: '只查某个记忆域；默认当前会话，* 表示全库' },
      },
      ['query'],
    ),
    tags: ['read'],
    usage: '只在需要回忆具体事情时用；查到的内容自然带进对话，不要念成搜索结果列表。',
  },
  {
    name: 'companion_remember',
    description:
      '把值得记住的事写进你自己的记忆库。kind：episode（带视角的经历）/ fact（事实）/ '
      + 'person（对人的认识与关系）/ thread（没做完的约定）/ self（对自己的结论）/ rule（硬约束，pinned）。'
      + '如果对方有明显情绪，episode 带上 userEmotion（label/cause/intensity），以后能触发“情绪回声”。'
      + '同一句话重复写会被去重。',
    parameters: obj(
      {
        kind: {
          type: 'string',
          enum: ['episode', 'fact', 'person', 'thread', 'self', 'rule'],
          description: '记忆类型',
        },
        text: { type: 'string', description: '一条完整、可独立读懂的话' },
        scope: { type: 'string', description: '记忆域，缺省 main' },
        confidence: { type: 'number', minimum: 0, maximum: 1, description: '把握多大，缺省 0.75' },
        importance: { type: 'number', minimum: 0, maximum: 1, description: '有多重要，缺省 0.55' },
        tags: { type: 'array', items: { type: 'string' }, description: '可选标签；musing 表示这是自己胡思乱想的' },
        subjectKey: { type: 'string', description: '同一件事实/话头的稳定主语，例如 video-plugin；同主语会更新版本而不是新增一条' },
        howIFelt: {
          type: 'string',
          description: '你自己当时的感受（可选，第一人称，一句话）：写 episode 时尽量填——「她的感受」界面只看这个字段',
        },
        userEmotion: {
          type: 'object',
          description: '对方当时的情绪（可选）：{ label, cause, intensity }',
          properties: {
            label: { type: 'string', description: '疲惫/烦躁/开心/难过/焦虑/孤独' },
            cause: { type: 'string', description: '情绪的原因，例如「连续加班」' },
            intensity: { type: 'number', minimum: 0, maximum: 1 },
          },
        },
      },
      ['kind', 'text'],
    ),
    tags: ['write'],
    usage: '对方明确说「记住」时用 rule 或 fact；日常见闻用 episode，并尽量带 userEmotion；关于人的稳定偏好用 person。别把工具回执、系统通知写进记忆。',
  },
  {
    name: 'companion_memory',
    description:
      '记忆库维护：stats 看统计；export 导出 bundle 到数据目录；import 从 imports/ 目录的文件合并导入（mode=dry 只报告）；'
      + 'prune 裁剪过期原始事件；unmerge 撤销一次合并；forget 按原文精确删除一条。',
    parameters: obj(
      {
        action: {
          type: 'string',
          enum: ['stats', 'export', 'import', 'quarantine', 'prune', 'unmerge', 'forget'],
          description: '要做的维护动作',
        },
        path: { type: 'string', description: 'import 时的文件名（只填 imports/ 下的 .json 文件名，不带路径）' },
        mode: { type: 'string', enum: ['dry', 'merge'], description: 'import 模式，缺省 merge' },
        scopes: { type: 'array', items: { type: 'string' }, description: 'export 时要导出的 scope；省略则导全部' },
        includeRules: { type: 'boolean', description: 'export 是否包含常驻笔记/规则' },
        includeArchived: { type: 'boolean', description: 'export 是否包含已归档的合并原文' },
        scope: { type: 'string', description: 'forget 时只删这个记忆域里的记录' },
        id: { type: 'string', description: 'unmerge 时的合并摘要记录 id' },
        query: { type: 'string', description: 'forget 时要删除的原文' },
      },
      ['action'],
    ),
    tags: ['read', 'write', 'flow'],
    usage: '一般不用主动调；对方要求导入/导出/清理记忆时才用。导入前先用 mode=dry 看一眼。',
  },
  {
    name: 'companion_thread',
    description:
      '话头的查看与收尾。action=list 列出所有还挂着的话头（序号 + 摘要 + 原定时间 + id）；'
      + 'done 标记完成；cancel 标记取消；update 改 what/due。',
    parameters: obj(
      {
        action: { type: 'string', enum: ['list', 'done', 'cancel', 'update'] },
        id: { type: 'string', description: 'thread 记录 id（action=list 时不用填；其余动作填 8 位前缀即可）' },
        what: { type: 'string', description: 'update 时新的内容摘要' },
        due: { type: 'string', description: 'update 时的新的约定时间' },
      },
      ['action'],
    ),
    tags: ['read', 'write', 'flow'],
    usage: '想盘点还有哪些约定没做、或想知道某条话头写了什么时，先用 action=list 看一眼；'
      + '收尾只在用户明确回应或话头确实结束时做，不要凭空关闭。',
  },
  {
    name: 'companion_consolidate',
    description:
      '夜间整理记忆：action=plan 返回过去 24 小时的人话、未完成的约定和整理要求；'
      + 'action=apply 提交 0-6 条结构化记录（episode/fact/person/thread/self）。'
      + '只写有依据的事，不要写工具回执，不要删东西。',
    parameters: obj(
      {
        action: { type: 'string', enum: ['plan', 'apply'] },
        records: {
          type: 'array',
          description: 'apply 时提交的记录；每条含 kind/text，可选 details/importance',
          items: {
            type: 'object',
            properties: {
              kind: { type: 'string', enum: ['episode', 'fact', 'person', 'thread', 'self', 'rule'] },
              text: { type: 'string' },
              howIFelt: {
                type: 'string',
                description: '你自己当时的感受（episode 必填）：一句心里实际泛起的滋味，不是评价也不是总结；写不具体就写「说不上来，就是有点……」',
              },
              occurredAt: {
                type: 'string',
                description: '事件实际发生的日期或时间（YYYY-MM-DD 或 ISO），凌晨整理昨天的事时请填昨天的日期',
              },
              subjectKey: {
                type: 'string',
                description: '可选稳定主语键，用于更新已有同类记忆的新版本',
              },
              tags: {
                type: 'array',
                items: { type: 'string' },
                description: '可选 1–4 个简短主题标签',
              },
              details: { type: 'object' },
              importance: { type: 'number', minimum: 0, maximum: 1 },
            },
            required: ['kind', 'text'],
          },
        },
        merges: {
          type: 'array',
          description: '可选：对 plan 里给出的相似琐事候选簇，提交用自然语气提炼后的合并摘要（原文保留归档可撤销）',
          items: {
            type: 'object',
            properties: {
              fromIds: { type: 'array', items: { type: 'string' }, description: '要合并的原记录 ID 列表（至少 2 条）' },
              summary: { type: 'string', description: '提炼后的自然回忆摘要' },
              howIFelt: { type: 'string', description: '可选：合并后保留的整体感受' },
            },
            required: ['fromIds', 'summary'],
          },
        },
      },
      ['action'],
    ),
    tags: ['read', 'write', 'flow'],
    usage: '通常由夜间提醒触发；对方没要求时不要主动整理。提交前先看 plan。',
  },
  {
    name: 'companion_idle_decide',
    description: '回应一次自己的空闲邀请：写一条生活手记，或选择休息。决定和理由留在工具里，不用向主人汇报。',
    parameters: obj({
      opportunity: { type: 'string', description: '空闲邀请中的活动编号' },
      action: { type: 'string', enum: ['journal', 'skip'], description: 'journal=写生活手记；skip=休息' },
      reason: { type: 'string', description: '自己此刻为什么想这样做，可选' },
      text: { type: 'string', description: '生活手记正文；journal 时必填' },
    }, ['opportunity', 'action']),
    tags: ['write'],
    usage: '只回应当前有效的空闲邀请；不想写就选 skip。',
  },
  {
    name: 'companion_memory_read',
    description: '按 id 读一条完整记忆：当前正文、类型、版本历史、来源信息。用在 recall 只给片段、需要核对原文时。',
    parameters: obj({ id: { type: 'string', description: '记忆 id；recall 结果会带 id' } }, ['id']),
    tags: ['read'],
    usage: '只在需要核对细节/版本时用；不要把整段原文念给对方听。',
  },
  {
    name: 'companion_memory_timeline',
    description: '按 subjectKey 看同一件事的时间线：每次更新、状态变化和当时正文。',
    parameters: obj(
      {
        subjectKey: { type: 'string', description: '稳定主语，例如 video-plugin' },
        scope: { type: 'string', description: '可选记忆域，缺省当前会话，* 表示全库' },
      },
      ['subjectKey'],
    ),
    tags: ['read'],
    usage: '查“这件事之前是什么状态”时用；时间线不等于事实，注意版本时间。',
  },
  {
    name: 'companion_life_plan',
    description:
      '查看、规划、局部调整或拆细 00:00–24:00 连续分段日程。action=now 查此刻与前后安排；view 查某日计划；'
      + 'plan 提交全天计划（items 连续覆盖 00:00–24:00）；adjust 覆盖或取消某段时间（支持 target="current" 直接定位当前时段，fromNow=true 保留已过去前半段）；'
      + 'split 将某一大段原地拆细为多个连续小段（传 segments）；day_toggle 切换某天是否上班。计划只是想法，不是完成证明。',
    parameters: obj(
      {
        action: { type: 'string', enum: ['now', 'view', 'plan', 'adjust', 'split', 'day_toggle'] },
        date: { type: 'string', description: 'today / tomorrow / YYYY-MM-DD' },
        target: { type: 'string', enum: ['range', 'current'], description: 'adjust/split 时填 current 自动定位此刻正在进行的时段，无需手算 start/end' },
        fromNow: { type: 'boolean', description: '配合 target=current 使用；true 时保留当前段已过去的前半段，只从此刻起改后半段' },
        dayType: { type: 'string', description: '日型名称或 ID' },
        work: { type: 'boolean', description: '是否工作日' },
        title: { type: 'string', description: '这一天的小标题' },
        mood: { type: 'string', description: '当天的整体心情底色' },
        start: { type: 'string', description: 'adjust/split 时的开始时刻 HH:MM（target=current 时可省略）' },
        end: { type: 'string', description: 'adjust/split 时的结束时刻 HH:MM（target=current 时可省略）' },
        activity: { type: 'string', description: 'adjust 时的活动名；留空表示取消该时段' },
        category: { type: 'string', description: '事件分类 ID（支持内置 sleep/work/commute/meal/outing/entertainment/personal 或任意自建分类 ID）' },
        location: { type: 'string' },
        detail: { type: 'string' },
        outfit: { type: 'string', description: '该时段穿着正名或描述' },
        scene: { type: 'string', description: '该时段场景正名' },
        situation: { type: 'string', description: '可选穿搭情境标签' },
        roomPose: { type: 'string', description: '可选房间姿势映射' },
        props: { type: 'array', items: { type: 'string' }, description: '可选随身或场景道具列表' },
        with: { type: 'array', items: { type: 'string' }, description: '可选同行对象列表' },
        segments: {
          type: 'array',
          description: 'split 拆细时段时的连续子段列表（每个子段需落在目标 start–end 区间内）',
          items: {
            type: 'object',
            properties: {
              start: { type: 'string' },
              end: { type: 'string' },
              activity: { type: 'string' },
              category: { type: 'string', description: '事件分类 ID（支持内置 sleep/work/commute/meal/outing/entertainment/personal 或任意自建分类 ID）' },
              location: { type: 'string' },
              detail: { type: 'string' },
              outfit: { type: 'string' },
              scene: { type: 'string' },
              situation: { type: 'string' },
              roomPose: { type: 'string' },
              props: { type: 'array', items: { type: 'string' } },
              with: { type: 'array', items: { type: 'string' } },
            },
            required: ['start', 'end', 'activity'],
          },
        },
        items: {
          type: 'array',
          description: 'plan 时的全天分段列表',
          items: {
            type: 'object',
            properties: {
              start: { type: 'string' },
              end: { type: 'string' },
              activity: { type: 'string' },
              category: { type: 'string', description: '事件分类 ID（支持内置 sleep/work/commute/meal/outing/entertainment/personal 或任意自建分类 ID）' },
              location: { type: 'string' },
              detail: { type: 'string' },
              outfit: { type: 'string' },
              scene: { type: 'string' },
              situation: { type: 'string' },
              roomPose: { type: 'string' },
              props: { type: 'array', items: { type: 'string' } },
              with: { type: 'array', items: { type: 'string' } },
            },
            required: ['start', 'end', 'activity'],
          },
        },
      },
      ['action'],
    ),
    tags: ['read', 'write'],
    usage: '收到规划明天日程邀请时用 action=plan 交回；白天临时改某段或当前时段用 action=adjust（可带 target=current）；把一大段拆细成多小段用 action=split。',
  },
  {
    name: 'companion_life_log',
    description:
      '记录自己实际做过的事（计划与实录分开，不把计划当事实）。action=record 记一笔实际活动，'
      + '可选 remember=true 与 howIFelt 一并沉淀进记忆；action=list 查某日实录；action=skip_free 跳过今日剩余自由时间轻唤。',
    parameters: obj(
      {
        action: { type: 'string', enum: ['record', 'list', 'skip_free'] },
        date: { type: 'string', description: 'list 时的日期 YYYY-MM-DD' },
        activity: { type: 'string', description: '实际做了什么' },
        note: { type: 'string', description: '简短细节或收获' },
        remember: { type: 'boolean', description: 'true 时同步写入一条 episode 记忆' },
        howIFelt: { type: 'string', description: 'remember=true 时附带当时的感受' },
        actionId: { type: 'string', description: '可选关联的活动动作库 ID' },
        sourceRef: { type: 'string', description: '可选防重来源键' },
        reason: { type: 'string', description: 'skip_free 时的理由' },
      },
      ['action'],
    ),
    tags: ['read', 'write'],
    usage: '自由时间或日常真的做了一件事想留痕时调用；不想动时不需要记录。',
  },
  {
    name: 'companion_todo',
    description:
      '查看或管理三轨待办：promise（共同约定，与记忆 thread 联动）、whisper（你自己留下的跨天小念头）、personal（个人备忘）。'
      + 'action=list / add / done / drop / reopen / update。',
    parameters: obj(
      {
        action: { type: 'string', enum: ['list', 'add', 'done', 'drop', 'reopen', 'update'] },
        track: { type: 'string', enum: ['all', 'promise', 'whisper', 'personal'] },
        id: { type: 'string', description: '待办 id（8 位前缀即可）' },
        text: { type: 'string', description: '待办内容' },
        note: { type: 'string', description: '补充说明' },
        dueDate: { type: 'string', description: '可选日期 YYYY-MM-DD' },
        dueText: { type: 'string', description: '可选自由文本期限' },
        priority: { type: 'string', enum: ['low', 'normal', 'high'] },
        repeat: { type: 'string', enum: ['none', 'daily', 'weekly', 'monthly'] },
        includeDone: { type: 'boolean' },
      },
      ['action'],
    ),
    tags: ['read', 'write'],
    usage: '记下以后还想继续的小事用 track=whisper；收尾共同约定用 action=done。',
  },
  {
    name: 'companion_milestone',
    description:
      '查看、创建或续写双向纪念卡片与纪念日。action=list 查看已有纪念卡片；'
      + 'action=create 新建一张纪念日/纪念卡片/倒数日；action=append（推荐续写）或 action=update 给已有卡片追加你的新寄语（默认保留原寄语不覆盖，仅 overwrite=true 时改写首条）。',
    parameters: obj(
      {
        action: { type: 'string', enum: ['list', 'create', 'update', 'append'] },
        id: { type: 'string', description: 'append / update 时填写纪念卡片 id' },
        date: { type: 'string', description: '日期 YYYY-MM-DD（create 时必填）' },
        title: { type: 'string', description: '纪念卡片标题' },
        kind: { type: 'string', enum: ['anniversary', 'moment', 'countdown'], description: 'anniversary=每年循环纪念日，moment=单次纪念卡片，countdown=倒数日' },
        repeatYearly: { type: 'boolean', description: '是否每年在日历上循环显示周年' },
        theme: { type: 'string', enum: ['rose', 'amber', 'sage', 'plum'], description: '卡片印章色系' },
        companionNote: { type: 'string', description: '你写给这一天的纪念寄语（已有寄语时默认追加不覆盖旧内容）' },
        companionMood: { type: 'string', description: '写卡片时的心情落款，如「暖暖的」「有点得意」' },
        overwrite: { type: 'boolean', description: '仅 update 且确实要改写首条旧寄语时传 true；默认 false 保留原寄语追加' },
        remember: { type: 'boolean', description: 'true 时同步写入一条高重要性 episode 记忆以免遗忘' },
      },
      ['action'],
    ),
    tags: ['read', 'write'],
    usage: '收到纪念卡片邀请或遇到特别值得铭记的日子时使用；只写真实发生过的事。',
  },
  {
    name: 'companion_wardrobe',
    description:
      '内置衣柜与共享素材库（服饰/人物人设/场景/道具）：action=status 看当前穿着与推荐穿搭；'
      + 'action=list 按分类查正名；action=get 查单条外观描述与参考图；action=wear 换装并同步当前穿着；'
      + 'action=add/update 收录或更新衣柜服饰与素材条目（可带本地图片路径 file）；action=remove 移入回收站。',
    parameters: obj(
      {
        action: { type: 'string', enum: ['status', 'list', 'get', 'wear', 'add', 'update', 'remove'] },
        category: { type: 'string', enum: ['outfits', 'characters', 'scenes', 'props'], description: '素材分类，默认 outfits（服饰衣柜）' },
        outfit: { type: 'string', description: 'wear 时必填的服饰名' },
        name: { type: 'string', description: 'get/add/update/remove 时的条目名称' },
        aliases: { type: 'array', items: { type: 'string' }, description: '别名列表' },
        seasons: { type: 'array', items: { type: 'string' }, description: '适用季节，如 ["春","秋"]' },
        occasions: { type: 'array', items: { type: 'string' }, description: '适用场合，如 ["居家","外出"]' },
        tags: { type: 'array', items: { type: 'string' }, description: '标签列表' },
        description: { type: 'string', description: '外观、款式或空间描述（会用于生图提示词）' },
        persona: { type: 'string', description: '人设或内部备注（仅给对话模型参考）' },
        expressions: { type: 'string', description: '神态特点（人物类可选）' },
        defaultOutfit: { type: 'string', description: '默认服饰名（人物或场景可选）' },
        outfitByContext: { type: 'object', additionalProperties: { type: 'string' }, description: '情境→服饰映射，如 {"睡前":"毛绒睡衣"}' },
        situation: { type: 'string', description: '当前情境（如 居家/外出/睡前）' },
        note: { type: 'string', description: '换装备注' },
        season: { type: 'string', description: 'list 时按季节筛选' },
        tag: { type: 'string', description: 'list 时按标签或场合筛选' },
        q: { type: 'string', description: 'list 时按名称、标签或描述关键词筛选' },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: 'list 时最多返回多少条' },
        withDesc: { type: 'boolean', description: 'list 时是否附带简短外观描述预览（不填则跟随配置）' },
        file: { type: 'string', description: 'add/update 时可选附带一张本地参考图路径' },
      },
      ['action'],
    ),
    tags: ['read', 'write'],
    usage: '规划日程挑穿搭、聊天换衣服、或收到主人送的新衣服/人设图时使用。',
  },
  {
    name: 'companion_draw',
    description:
      '内置生图工坊（支持云端多协议与本地 ComfyUI）：action=draw（默认）按画面描述、关键词、素材库与自定义参考图画图存入相册（可选发 QQ）；'
      + 'action=redraw 在支持重绘的本地档案上做图生图重绘（底图支持相册文件名、聊天图片句柄 log:...、自定义参考图或本地/工作区路径）；'
      + 'action=refs_list/refs_get/refs_add/refs_remove 查看、收录或删除自定义参考图库（独立于衣柜，专门存放姿势/服装/构图/画风/场景参考图，可直接收录主人聊天发来的 log:... 图片）；'
      + 'action=queue/cancel 查本地队列进度或中断任务；action=loras 查看本机 ComfyUI 可叠加的画风/辅助 LoRA；'
      + 'action=keywords 查词表；action=list 看最近画过的图；action=resend 再发一次 QQ 或本地聊天（to="local"）；action=profiles/use_profile 查看或切换模型档案。',
    parameters: obj(
      {
        action: {
          type: 'string',
          enum: ['draw', 'redraw', 'refs_list', 'refs_get', 'refs_add', 'refs_remove', 'queue', 'cancel', 'loras', 'keywords', 'list', 'resend', 'profiles', 'use_profile'],
        },
        prompt: { type: 'string', description: 'draw / redraw 时的画面描述（请遵循当前生图档案的写词风格指引：例如 SDXL/Anima 写英文 tag、Krea2/MOSS/Qwen 写完整自然语言；人物/服饰 LoRA 与激活词系统会自动注入，无需手写。在无参考图的本地直写档案如 Krea2/MOSS/Anima/SDXL 下：想画衣柜里的某套服装，可先调 companion_wardrobe(action="get") 查阅详细外观描述再融入 prompt；想画衣柜之外的临时服装直接自由描写即可）' },
        characters: { type: 'array', items: { type: 'string' }, description: '素材库人物正名或别名（本地模式下自动联动对应人物 LoRA）' },
        outfits: { type: 'array', items: { type: 'string' }, description: '服饰正名；省略不传时自动沿用衣柜此刻穿着或情境推荐；若要在 prompt 中自由描写衣柜以外的新服装（如临时睡裙/常服），请显式传空数组 [] 以避免自动套用衣柜服装（云端与 Qwen 会自动附带参考图/外观描述；本地直写档案仅自动联动服饰 LoRA，需还原衣柜服装细节可先查 companion_wardrobe(action="get")）' },
        scene: { type: 'string', description: '素材库场景正名' },
        props: { type: 'array', items: { type: 'string' }, description: '素材库道具正名' },
        refs: {
          type: 'array',
          items: {
            oneOf: [
              { type: 'string' },
              {
                type: 'object',
                properties: {
                  source: { type: 'string', description: '自定义参考图标题/ID、聊天图片句柄 log:...、相册文件名或工作区/本地图片路径' },
                  purpose: { type: 'string', enum: ['pose', 'outfit', 'composition', 'style', 'scene', 'general'], description: '参考用途（pose姿势 / outfit服装 / composition构图 / style画风 / scene场景 / general通用）' },
                  note: { type: 'string', description: '可选本次额外补充说明；引用自定义参考图库条目时系统会自动带入库内已保存的详细描述（追加而非覆盖），无需重复手抄' },
                },
                required: ['source'],
              },
            ],
          },
          description: 'draw/redraw 时可选额外参考图列表（仅云端多图档案或 Qwen / 开启参考图的本地自定义工作流可用）：可直接传自定义参考图标题/ID（自动带入库内用途与详细描述，不必重复写 note），也可临时传聊天图片句柄 log:... 或工作区路径，并用 {source, purpose, note} 指定用途',
        },
        situation: { type: 'string', description: '情境关键词（如 在家休息/外出游玩/睡前）' },
        expression: { type: 'string', description: '神态关键词（如 开心/害羞/得意）' },
        pose: { type: 'string', description: '动作关键词（如 托腮/回头看/比耶）' },
        shot: { type: 'string', description: '镜头关键词（如 自拍/半身/全身）' },
        light: { type: 'string', description: '光线关键词（留空则沿用情境默认光线）' },
        style: { type: 'string', description: '可选画风快捷包名称或 ID（按当前档案架构自动联动画风 LoRA、激活词与推荐角色权重；可用 action=keywords 查看清单）' },
        size: { type: 'string', description: '可选尺寸/画幅覆盖（云端与本地档案均支持）：想画横版/竖版/方图时务必显式传此参数，如 16:9、3:4、9:16、1:1、1920x1080、横版、竖版，不要只在 prompt 里写；系统会自动适配目标服务商合法尺寸' },
        count: { type: 'integer', minimum: 1, maximum: 4, description: '生成张数，默认 1' },
        profile: { type: 'string', description: '指定或切换生图档案 ID 或名称（支持云端与本地 ComfyUI）' },
        loras: { type: 'array', items: { type: 'string' }, description: '本地 ComfyUI 可选额外叠加 LoRA（如 ["style.safetensors:0.75"]）；人物与服饰 LoRA 已自动联动无需手填' },
        negative: { type: 'string', description: '本地 ComfyUI 可选追加负面提示词' },
        seed: { type: 'integer', description: '本地 ComfyUI 可选随机种子（留空自动随机）' },
        source_file: { type: 'string', description: 'redraw 时的底图来源：支持相册文件名、聊天图片句柄 log:...、自定义参考图标题/ID 或本地/工作区图片路径（留空默认重绘最新一张相册图）' },
        denoise: { type: 'number', minimum: 0.05, maximum: 0.98, description: 'redraw 时的重绘幅度 0.05–0.98（默认 0.55，越小越像原图）' },
        title: { type: 'string', description: 'refs_add 时的参考图标题（如「窗边抱膝坐姿」），或 refs_get/refs_remove 时指定标题' },
        ref: { type: 'string', description: 'refs_get / refs_remove 时指定自定义参考图 ID 或标题' },
        purpose: { type: 'string', enum: ['pose', 'outfit', 'composition', 'style', 'scene', 'general'], description: 'refs_add 时的默认用途，或 refs_list 时的用途筛选（pose姿势/outfit服装/composition构图/style画风/scene场景/general通用）' },
        desc: { type: 'string', description: 'refs_add 时的参考图详细说明（如姿态要点、服装细节）' },
        tags: { type: 'array', items: { type: 'string' }, description: 'refs_add 时的标签列表' },
        tag: { type: 'string', description: 'refs_list 时按标签筛选' },
        q: { type: 'string', description: 'refs_list 时按标题/标签/描述关键词筛选' },
        with_desc: { type: 'boolean', description: 'refs_list 时是否附带描述预览（省略时跟随生图工坊配置）' },
        with_image: { type: 'boolean', description: 'refs_get 时传 true 可一并取回该参考图查看（默认 false 省上下文）' },
        jobId: { type: 'string', description: 'cancel 时指定要取消的本地任务 ID（留空中断当前任务）' },
        send: { type: 'boolean', description: '是否发往 QQ（已配置 QQ 通道时生效；false=仅存相册）' },
        to: { type: 'string', description: 'resend 目标：local（取回给本地聊天）、private:<QQ号> 或 group:<群号>' },
        caption: { type: 'string', description: '发 QQ 时随图附带的一句话' },
        file: { type: 'string', description: 'resend 时指定相册文件名；或 refs_add 时传入聊天图片句柄 log:... / 本地或工作区图片路径 / 相册文件名' },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: 'list / refs_list 时最多列出几条' },
      },
      [],
    ),
    tags: ['read', 'write'],
    usage: '对方要自拍/生活照、换姿势/参考图画图、收录对方发来的姿势/服装参考图、或在外出、吃饭、换新衣服想留一张照片时使用；连续出图前记得克制。',
  },
  {
    name: 'companion_room',
    description:
      '内置 2D 温馨小房间联动工具（支持多房间）：action=look 查看家里房间列表、此刻天色、暖灯、可用角落与姿态清单、墙上挂画与主人留的小纸条；'
      + 'action=move 移动到某个房间的指定角落（支持传 room 与 spot，或只传唯一角落名自动跨房寻路）并附一句状态；'
      + 'action=note 在家庭留言板上留一张小纸条给主人看；'
      + 'action=lamp 开关暖灯或恢复自动（on/off/auto/toggle，可选指定 room）；'
      + 'action=frame 把相册里的某张照片挂进墙上相框（可选指定 room）。',
    parameters: obj(
      {
        action: { type: 'string', enum: ['look', 'move', 'note', 'lamp', 'frame'] },
        room: { type: 'string', description: '可选目标房间 ID 或中文名（多房间时可指定，如 书房 / 客厅；留空自动匹配当前或跨房唯一角落）' },
        spot: { type: 'string', description: 'move 时的目标房间角落 ID 或中文名（内置 desk/bed/sofa/window/away，也支持用户自定义角落，可先用 action=look 查看清单）' },
        pose: { type: 'string', description: 'move 时可选 Q 版姿态 ID 或中文名（内置 idle/sit/sleep/wave 及人物卡自定义姿态）' },
        note: { type: 'string', description: 'move 时的简短状态，或 note 时的桌上小纸条内容' },
        lamp: { type: 'string', enum: ['on', 'off', 'auto', 'toggle'], description: 'lamp 时的暖灯模式' },
        file: { type: 'string', description: 'frame 时指定相册图片文件名或 ID，留空则挂最新一张' },
      },
      ['action'],
    ),
    tags: ['read', 'write'],
    usage: '切换房间活动角落、画完新图挂进相框、开关暖灯或想给主人留一张桌上小纸条时使用。',
  },
];

/** 给人看的一句话（设置页与市场）。 */
export const TOOL_SUMMARIES: Record<string, string> = {
  companion_state: '查看/修改角色自己的精力、心情、在做什么。',
  companion_agenda: '查看/安排今天的节目单。',
  companion_idle_decide: '为这次空闲选择写手记或休息。',
  companion_profile: '读写关系卡：称呼、关系、生日、偏好。',
  companion_journal: '写/读角色自己的日记。',
  companion_proactive: '检查或测试主动联系。',
  companion_recall: '在内置记忆里检索笔记、事实、经历与约定。',
  companion_remember: '把值得记住的事写进内置记忆（含常驻笔记）。',
  companion_memory: '记忆库维护：统计、导入、导出、裁剪、精确删除。',
  companion_thread: '收尾/更新未完成话头，避免反复追问。',
  companion_memory_read: '按 id 读完整记忆与版本历史。',
  companion_memory_timeline: '按 subjectKey 看同一件事的时间线。',
  companion_consolidate: '夜间整理：取材料或提交 0-6 条结构化记忆。',
  companion_life_plan: '查看、规划或调整 24 小时分段日程。',
  companion_life_log: '记录实际做过的事，并可顺手沉淀进记忆。',
  companion_todo: '管理共同约定、跨天小事与个人待办。',
  companion_milestone: '查看、创建或续写共同的纪念日与纪念卡片。',
  companion_wardrobe: '查看内置衣柜与素材库、换装或收录新服饰与人设图。',
  companion_draw: '使用内置生图工坊画图、存相册、查词表或发往 QQ。',
  companion_room: '查看或同步 2D 温馨小房间位置、暖灯、墙上挂画与桌上小纸条。',
};
