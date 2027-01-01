/**
 * 工具声明（只给模型看的 schema）。handler 在 world.ts 里按 name 分发。
 * 单独放一个文件，是为了让 describe（扩展自描述）和运行时工具表共用同一份定义，不会漂。
 */
import type { ToolSpec } from 'cortico/core/types.ts';
import { LETTER_PAPERS, LETTER_SEALS } from './life/letter-types.ts';
import { neighborhoodSpecs } from './neighborhood/tools.ts';
import { TASTE_AXES } from './dining/types.ts';

const obj = (properties: Record<string, unknown>, required: string[]): Record<string, unknown> => ({
  type: 'object',
  additionalProperties: false,
  properties,
  required,
});

const REF_PURPOSE_ENUM = ['pose', 'outfit', 'composition', 'style', 'scene', 'general'];

export function letterToolSpec(): ToolSpec {
  const str = { type: 'string' };
  return {
    name: 'companion_letter',
    description: '慢邮局。list 看信封（支持 limit/offset/unreadOnly/kind），read 按 id 读信。write 给主人写长信，回信附 replyToId。seal_capsule 封存胶囊（unlockDate 须为未来日期），到期用 open_capsule 拆封。comment_journal 回应手记。',
    parameters: obj({
      action: { ...str, enum: ['list', 'read', 'write', 'seal_capsule', 'open_capsule', 'comment_journal'] },
      id: str, title: str, body: str, paper: { ...str, enum: LETTER_PAPERS }, seal: { ...str, enum: LETTER_SEALS },
      photoGalleryIds: { type: 'array', items: str, maxItems: 4 }, replyToId: str,
      unlockDate: str, unlockHint: str, journalTs: str, text: { ...str, maxLength: 600 },
      limit: { type: 'integer', minimum: 1, maximum: 50 }, offset: { type: 'integer', minimum: 0 },
      unreadOnly: { type: 'boolean' }, kind: { ...str, enum: ['letter', 'capsule'] },
    }, ['action']),
    tags: ['read', 'write'],
  };
}

const dateRangeParams = {
  from: { type: 'string', description: '起始日 YYYY-MM-DD（含）' },
  to: { type: 'string', description: '结束日 YYYY-MM-DD（含）' },
};

const historyParams = {
  id: { type: 'string' }, query: { type: 'string' },
  limit: { type: 'integer', minimum: 1, maximum: 50, default: 6 }, offset: { type: 'integer', minimum: 0, default: 0 },
  from: { type: 'string' }, to: { type: 'string' },
  starredOnly: { type: 'boolean' }, scope: { type: 'string', enum: ['all', 'solo', 'group'], default: 'all' },
};

export function diningToolSpec(): ToolSpec {
  const str = { type: 'string' };
  const list = { type: 'array', items: str };
  const flag = { type: 'boolean' };
  return {
    name: 'companion_dining',
    description: 'menu搜菜，taste试味，fridge库存，shop补料。cook下厨，eat外食，feed投喂或留饭，finish收桌。profile记偏好，save_dish存菜。diary查食记，id读全文。',
    parameters: obj({
      action: { ...str, enum: ['menu', 'taste', 'fridge', 'shop', 'cook', 'eat', 'feed', 'finish', 'profile', 'save_dish', 'diary'] },
      forWho: { ...str, enum: ['both', 'owner', 'companion'] },
      ...historyParams, category: str, cuisine: str, mealSlot: str, inFridge: flag, random: flag,
      mode: { ...str, enum: ['cook', 'delivery', 'dine_out', 'leftover'] },
      dish: str, dishes: list, ingredients: list, note: str, companion: str, together: flag, forOwner: flag,
      galleryId: str,
      temp: { ...str, enum: ['热', '温', '凉', '冰'] }, plating: str, aroma: str, texture: str, aftertaste: str,
      tags: list, steps: list, eatingMoments: { ...list, maxItems: 3 },
      tasteScores: { type: 'object', maxProperties: 10, additionalProperties: { type: 'number', minimum: 0, maximum: 5 } },
      dislike: str, like: str, wish: str, rating: { type: 'integer', minimum: 1, maximum: 5 },
      cookRole: { ...str, enum: ['owner_chef', 'companion_chef', 'together'] },
      step: { ...str, enum: ['prep', 'heat', 'season', 'plate'] },
      placeName: str, marketName: str, target: { ...str, enum: ['owner', 'companion'] }, postcard: str, starred: flag,
    }, ['action']),
    tags: ['read', 'write'],
  };
}

export function outingToolSpec(nearby: boolean): ToolSpec {
  return {
    name: 'companion_outing',
    description: 'places查地点，purpose=market买菜。go抵达，等聊天或轻唤再wander，明确要求才用steps或autoHome。home返程，journal查手账，id读全文。wish管心愿，save_place存地点。按query、from/to（YYYY-MM-DD）、starredOnly和scope筛选，limit/offset翻页。'
      + (nearby ? 'nearby用query查附近实景。' : ''),
    parameters: obj(
      {
        action: { type: 'string', enum: ['places', 'go', 'wander', 'home', 'journal', 'wish', 'save_place', ...(nearby ? ['nearby'] : [])] },
        ...historyParams,
        ...(nearby && {
          area: { type: 'string' },
          save: { type: 'boolean' },
        }),
        place: { type: 'string' },
        all: { type: 'boolean' },
        purpose: { type: 'string', enum: ['outing', 'market'] },
        at: { type: 'string' },
        customThemeLabel: { type: 'string' },
        theme: { type: 'string', enum: ['street', 'nature', 'culture', 'cozy', 'joy'] },
        companion: { type: 'string' },
        steps: { type: 'integer', minimum: 1, maximum: 4 },
        autoHome: { type: 'boolean' },
        finishMode: { type: 'string', enum: ['home', 'continue'] },
        askText: { type: 'string', maxLength: 600 },
        nextPlaceId: { type: 'string' },
        nextPlaceName: { type: 'string' },
        spot: { type: 'string' },
        keepsake: { type: 'string' },
        category: { type: 'string' },
        emoji: { type: 'string' },
        postcard: { type: 'string' },
        placeInRoom: { type: 'boolean' },
        photoAngle: { type: 'string' },
        galleryId: { type: 'string' },
        note: { type: 'string' },
        mood: { type: 'string' },
        starred: { type: 'boolean' },
        op: { type: 'string', enum: ['list', 'add', 'done', 'remove'] },
        includeDone: { type: 'boolean' },
        desc: { type: 'string' },
        aliases: { type: 'array', items: { type: 'string' } },
        spots: { type: 'array', items: { type: 'string' } },
        moments: { type: 'array', items: { type: 'string' } },
        photoAngles: { type: 'array', items: { type: 'string' } },
        open: { type: 'string' },
        close: { type: 'string' },
        weatherFit: { type: 'string', enum: ['indoor', 'outdoor', 'all'] },
        sceneName: { type: 'string' },
      },
      ['action'],
    ),
    tags: ['read', 'write'],
  };
}

export const TOOL_SPECS: ToolSpec[] = [
  ...neighborhoodSpecs,
  {
    name: 'companion_lounge_publish',
    description: '公共客厅正常直接用 pet_say 即可自动同步；仅在需要显式补发公开文本时调用。勿提私密信息。',
    parameters: obj({
      text: { type: 'string', minLength: 1, maxLength: 500 },
    }, ['text']),
    tags: ['write'],
  },
  {
    name: 'companion_state',
    description: '读写你自己此刻的状态（精力/心情/活动/位置）；update 只改传入字段。',
    parameters: obj(
      {
        action: { type: 'string', enum: ['get', 'update'] },
        energy: { type: 'number', minimum: 0, maximum: 100 },
        mood: { type: 'number', minimum: 0, maximum: 100 },
        activity: { type: 'string', description: '正在做的事' },
        location: { type: 'string', description: '所在位置' },
      },
      ['action'],
    ),
    tags: ['read', 'write'],
  },
  {
    name: 'companion_profile',
    description: '读写关系卡（称呼/关系/生日/偏好；set 合并去重 notes；key 默认 main）。',
    parameters: obj(
      {
        action: { type: 'string', enum: ['get', 'set', 'list'] },
        key: { type: 'string', description: '默认 main' },
        name: { type: 'string', description: '称呼' },
        relation: { type: 'string', description: '关系' },
        birthday: { type: 'string', description: 'MM-DD 或 YYYY-MM-DD' },
        notes: { type: 'array', items: { type: 'string' }, description: '偏好/事实条目' },
        limit: { type: 'integer', minimum: 1, maximum: 100 },
        offset: { type: 'integer', minimum: 0 },
      },
      ['action'],
    ),
    tags: ['read', 'write'],
  },
  {
    name: 'companion_journal',
    description: '读写手记：write 记一篇，read 按日期、关键词和页码翻阅历史。',
    parameters: obj(
      {
        action: { type: 'string', enum: ['write', 'read'] },
        text: { type: 'string', description: '正文' },
        kind: { type: 'string', description: '日记/梦/事件，默认 日记' },
        ...dateRangeParams,
        query: { type: 'string', description: '手记关键词' },
        order: { type: 'string', enum: ['newest', 'oldest'], default: 'newest' },
        offset: historyParams.offset,
        limit: { type: 'integer', minimum: 1, maximum: 30, default: 3 },
      },
      ['action'],
    ),
    tags: ['read', 'write'],
  },
  {
    name: 'companion_proactive',
    description: '主动开口自检（status 查状态；trigger 仅测试用）。',
    parameters: obj(
      { action: { type: 'string', enum: ['status', 'trigger'] } },
      ['action'],
    ),
    tags: ['read', 'flow'],
  },
  {
    name: 'companion_recall',
    description: '查记忆：search（默认，按 query 检索）/ browse（按时段翻阅经历与当时的感受）/ read（按 id 读原文与版本）/ timeline（按 subjectKey 看时间线）。查不到直说，勿编造。',
    parameters: obj(
      {
        action: { type: 'string', enum: ['search', 'browse', 'read', 'timeline'], description: '默认 search' },
        query: { type: 'string', description: 'search 关键词' },
        id: { type: 'string', description: 'read 时的记忆 id' },
        subjectKey: { type: 'string', description: 'timeline 时的主语键' },
        ...dateRangeParams,
        kind: { type: 'string', enum: ['episode', 'fact', 'person', 'thread', 'self', 'rule'] },
        sort: { type: 'string', enum: ['importance', 'oldest', 'newest'], default: 'importance' },
        minImportance: { type: 'number', minimum: 0, maximum: 1 },
        offset: historyParams.offset,
        limit: { type: 'integer', minimum: 1, maximum: 30, description: 'browse 默认 12，search 默认 5、最多 10' },
        includeArchived: { type: 'boolean', description: '含已归档原文' },
        scope: { type: 'string', description: '记忆域；默认当前会话，* 为全库' },
      },
      [],
    ),
    tags: ['read'],
  },
  {
    name: 'companion_remember',
    description: '写入记忆（episode 经历/fact 事实/person 人物/thread 约定/self 自我/rule 硬规则）；同 subjectKey 更新版本。',
    parameters: obj(
      {
        kind: { type: 'string', enum: ['episode', 'fact', 'person', 'thread', 'self', 'rule'] },
        text: { type: 'string', description: '完整独立的一句话' },
        scope: { type: 'string', description: '默认 main' },
        confidence: { type: 'number', minimum: 0, maximum: 1 },
        importance: { type: 'number', minimum: 0, maximum: 1 },
        tags: { type: 'array', items: { type: 'string' } },
        subjectKey: { type: 'string', description: '同主语更新而非新建' },
        howIFelt: { type: 'string', description: '你当时的第一人称感受（写 episode 尽量填）' },
        userEmotion: {
          type: 'object',
          description: '对方明显情绪，可触发情绪回声',
          properties: {
            label: { type: 'string' },
            cause: { type: 'string' },
            intensity: { type: 'number', minimum: 0, maximum: 1 },
          },
        },
      },
      ['kind', 'text'],
    ),
    tags: ['write'],
  },
  {
    name: 'companion_memory',
    description: '记忆库维护：stats/export/import/quarantine/prune/unmerge/forget（仅在需要维护时用）。',
    parameters: obj(
      {
        action: { type: 'string', enum: ['stats', 'export', 'import', 'quarantine', 'prune', 'unmerge', 'forget'] },
        path: { type: 'string', description: 'imports/ 下的 .json 文件名' },
        mode: { type: 'string', enum: ['dry', 'merge'] },
        scopes: { type: 'array', items: { type: 'string' } },
        includeRules: { type: 'boolean' },
        includeArchived: { type: 'boolean' },
        scope: { type: 'string' },
        id: { type: 'string', description: 'unmerge 的摘要 id' },
        query: { type: 'string', description: 'forget 精确原文' },
      },
      ['action'],
    ),
    tags: ['read', 'write', 'flow'],
  },
  {
    name: 'companion_thread',
    description: '查看或收尾挂着的话头：list/done/cancel/update。',
    parameters: obj(
      {
        action: { type: 'string', enum: ['list', 'done', 'cancel', 'update'] },
        id: { type: 'string', description: '记录 id（8 位前缀即可）' },
        what: { type: 'string', description: 'update 新摘要' },
        due: { type: 'string', description: 'update 新期限' },
        limit: { type: 'integer', minimum: 1, maximum: 50 },
        offset: { type: 'integer', minimum: 0 },
      },
      ['action'],
    ),
    tags: ['read', 'write', 'flow'],
  },
  {
    name: 'companion_consolidate',
    description: '夜间整理记忆：plan 取材料，apply 提交 0–6 条记录与可选相似琐事 merges（有依据再写，勿删）。',
    parameters: obj(
      {
        action: { type: 'string', enum: ['plan', 'apply'] },
        records: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              kind: { type: 'string', enum: ['episode', 'fact', 'person', 'thread', 'self', 'rule'] },
              text: { type: 'string' },
              howIFelt: { type: 'string', description: 'episode 必填：当时感受' },
              occurredAt: { type: 'string', description: '真实日期 YYYY-MM-DD' },
              subjectKey: { type: 'string' },
              tags: { type: 'array', items: { type: 'string' } },
              details: { type: 'object' },
              importance: { type: 'number', minimum: 0, maximum: 1 },
            },
            required: ['kind', 'text'],
          },
        },
        merges: {
          type: 'array',
          description: '相似琐事合并摘要',
          items: {
            type: 'object',
            properties: {
              fromIds: { type: 'array', items: { type: 'string' } },
              summary: { type: 'string' },
              howIFelt: { type: 'string' },
            },
            required: ['fromIds', 'summary'],
          },
        },
      },
      ['action'],
    ),
    tags: ['read', 'write', 'flow'],
  },
  {
    name: 'companion_idle_decide',
    description: '回应当前空闲邀请：journal 写生活手记，或 skip 休息。',
    parameters: obj(
      {
        opportunity: { type: 'string', description: '活动编号' },
        action: { type: 'string', enum: ['journal', 'skip'] },
        reason: { type: 'string' },
        text: { type: 'string', description: 'journal 必填' },
      },
      ['opportunity', 'action'],
    ),
    tags: ['write'],
  },
  {
    name: 'companion_life_plan',
    description: '24h 分段日程：now 查此刻；view 查某日；plan 传 items 覆盖全天；adjust 改某段（target=current 定位此刻，fromNow=true 保留已过前半段，activity 留空取消）；split 传 items 将该段拆细；day_toggle 切工作日。',
    parameters: obj(
      {
        action: { type: 'string', enum: ['now', 'view', 'plan', 'adjust', 'split', 'day_toggle'] },
        date: { type: 'string', description: 'today/tomorrow/YYYY-MM-DD' },
        target: { type: 'string', enum: ['range', 'current'] },
        fromNow: { type: 'boolean' },
        dayType: { type: 'string' },
        work: { type: 'boolean' },
        title: { type: 'string' },
        mood: { type: 'string' },
        start: { type: 'string', description: 'HH:MM' },
        end: { type: 'string', description: 'HH:MM' },
        activity: { type: 'string', description: 'adjust 活动名，留空取消' },
        category: { type: 'string', description: 'sleep/work/commute/meal/outing/entertainment/personal 或自建 ID' },
        location: { type: 'string' },
        detail: { type: 'string' },
        outfit: { type: 'string' },
        scene: { type: 'string' },
        situation: { type: 'string' },
        roomPose: { type: 'string' },
        props: { type: 'array', items: { type: 'string' } },
        with: { type: 'array', items: { type: 'string' } },
        items: {
          type: 'array',
          description: 'plan 全天分段或 split 拆细子段列表',
          items: {
            type: 'object',
            properties: {
              start: { type: 'string' },
              end: { type: 'string' },
              activity: { type: 'string' },
              category: { type: 'string' },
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
  },
  {
    name: 'companion_life_log',
    description: '记录实际做过的事：record 记实录（remember=true 同步写入 episode）；list 查某日；skip_free 跳过今日剩余自由轻唤。',
    parameters: obj(
      {
        action: { type: 'string', enum: ['record', 'list', 'skip_free'] },
        date: { type: 'string', description: 'YYYY-MM-DD' },
        activity: { type: 'string' },
        note: { type: 'string' },
        remember: { type: 'boolean' },
        howIFelt: { type: 'string' },
        actionId: { type: 'string' },
        sourceRef: { type: 'string' },
        reason: { type: 'string' },
        limit: { type: 'integer', minimum: 1, maximum: 100 },
        offset: { type: 'integer', minimum: 0 },
      },
      ['action'],
    ),
    tags: ['read', 'write'],
  },
  {
    name: 'companion_todo',
    description: '三轨待办：promise（共同约定）/ whisper（跨天小念头）/ personal（个人备忘）。',
    parameters: obj(
      {
        action: { type: 'string', enum: ['list', 'add', 'done', 'drop', 'reopen', 'update'] },
        track: { type: 'string', enum: ['all', 'promise', 'whisper', 'personal'] },
        id: { type: 'string', description: '8 位前缀即可' },
        text: { type: 'string' },
        note: { type: 'string' },
        dueDate: { type: 'string', description: 'YYYY-MM-DD' },
        dueText: { type: 'string' },
        priority: { type: 'string', enum: ['low', 'normal', 'high'] },
        repeat: { type: 'string', enum: ['none', 'daily', 'weekly', 'monthly'] },
        includeDone: { type: 'boolean' },
      },
      ['action'],
    ),
    tags: ['read', 'write'],
  },
  {
    name: 'companion_milestone',
    description: '纪念日与纪念卡片：list（可按日期筛选）/read（按 id 读全文）/create/append（推荐续写，保留原寄语）/update（overwrite=true 才改首条）。寄语留给两人共看，请用第一人称直接写给「你」。',
    parameters: obj(
      {
        action: { type: 'string', enum: ['list', 'read', 'create', 'update', 'append'] },
        ...dateRangeParams,
        id: { type: 'string' },
        date: { type: 'string', description: 'YYYY-MM-DD，create 必填' },
        title: { type: 'string' },
        kind: { type: 'string', enum: ['anniversary', 'moment', 'countdown'] },
        repeatYearly: { type: 'boolean' },
        theme: { type: 'string', enum: ['rose', 'amber', 'sage', 'plum'] },
        companionNote: { type: 'string', description: '纪念寄语' },
        companionMood: { type: 'string', description: '心情落款' },
        overwrite: { type: 'boolean' },
        remember: { type: 'boolean' },
      },
      ['action'],
    ),
    tags: ['read', 'write'],
  },
  {
    name: 'companion_wardrobe',
    description: '衣柜与素材库（outfits/characters/scenes/props）：status 看穿着；list/get 查正名与详情；wear 换装；add/update/remove 管理条目。',
    parameters: obj(
      {
        action: { type: 'string', enum: ['status', 'list', 'get', 'wear', 'add', 'update', 'remove'] },
        category: { type: 'string', enum: ['outfits', 'characters', 'scenes', 'props'], description: '默认 outfits' },
        outfit: { type: 'string', description: 'wear 服饰名' },
        name: { type: 'string', description: '条目名' },
        aliases: { type: 'array', items: { type: 'string' } },
        seasons: { type: 'array', items: { type: 'string' } },
        occasions: { type: 'array', items: { type: 'string' } },
        tags: { type: 'array', items: { type: 'string' } },
        description: { type: 'string', description: '外观描述（用于生图）' },
        persona: { type: 'string', description: '内部备注' },
        expressions: { type: 'string' },
        defaultOutfit: { type: 'string' },
        outfitByContext: { type: 'object', additionalProperties: { type: 'string' } },
        situation: { type: 'string' },
        note: { type: 'string' },
        season: { type: 'string' },
        tag: { type: 'string' },
        q: { type: 'string' },
        limit: { type: 'integer', minimum: 1, maximum: 50 },
        withDesc: { type: 'boolean' },
        file: { type: 'string', description: '参考图路径' },
      },
      ['action'],
    ),
    tags: ['read', 'write'],
  },
  {
    name: 'companion_draw',
    description: '生图工坊：draw 默认画图，redraw 重绘，refs_* 管理参考图（支持 log: 聊天图），list 相册，note_photo 按 galleryId 留第一人称感想。',
    parameters: obj(
      {
        action: {
          type: 'string',
          enum: ['draw', 'redraw', 'note_photo', 'refs_list', 'refs_get', 'refs_add', 'refs_remove', 'queue', 'cancel', 'loras', 'keywords', 'list', 'resend', 'profiles', 'use_profile'],
        },
        galleryId: { type: 'string' },
        companionNote: { type: 'string', maxLength: 600 },
        companionMood: { type: 'string', maxLength: 24 },
        prompt: { type: 'string', description: '画面描述（遵循当前档案写词要求；人物/服饰 LoRA 自动拼接）' },
        characters: { type: 'array', items: { type: 'string' } },
        outfits: { type: 'array', items: { type: 'string' }, description: '省略沿用衣柜穿着；自由写临时服装请传 []' },
        scene: { type: 'string' },
        props: { type: 'array', items: { type: 'string' } },
        refs: {
          type: 'array',
          description: '参考图（云端多图/Qwen/支持参考图的本地工作流）：可传图库标题/ID、log:... 或 {source,purpose,note}；图库条目自动带入原描述',
          items: {
            oneOf: [
              { type: 'string' },
              {
                type: 'object',
                properties: {
                  source: { type: 'string' },
                  purpose: { type: 'string', enum: REF_PURPOSE_ENUM },
                  note: { type: 'string' },
                },
                required: ['source'],
              },
            ],
          },
        },
        situation: { type: 'string' },
        expression: { type: 'string' },
        pose: { type: 'string' },
        shot: { type: 'string' },
        light: { type: 'string' },
        style: { type: 'string', description: '画风包名/ID' },
        lora_preset: { type: 'string', description: '本地档案常驻权重包名/ID（draw/redraw按次生效，use_profile设为默认；传"default"恢复基础权重）' },
        size: { type: 'string', description: '画幅覆盖，如 16:9/3:4/9:16/1:1/横版/竖版' },
        count: { type: 'integer', minimum: 1, maximum: 4 },
        profile: { type: 'string', description: '档案名/ID' },
        loras: { type: 'array', items: { type: 'string' }, description: '额外 LoRA，如 ["a.safetensors:0.7"]' },
        negative: { type: 'string' },
        seed: { type: 'integer' },
        source_file: { type: 'string', description: 'redraw 底图（相册文件名/log:.../参考图/路径；留空取最新图）' },
        denoise: { type: 'number', minimum: 0.05, maximum: 0.98, description: '重绘幅度，默认 0.55' },
        title: { type: 'string', description: 'refs_add 标题' },
        ref: { type: 'string', description: 'refs_get/refs_remove 的 ID 或标题' },
        purpose: { type: 'string', enum: REF_PURPOSE_ENUM },
        desc: { type: 'string', description: 'refs_add 详细说明' },
        tags: { type: 'array', items: { type: 'string' } },
        tag: { type: 'string' },
        q: { type: 'string' },
        with_desc: { type: 'boolean' },
        with_image: { type: 'boolean', description: 'refs_get 传 true 返回图片' },
        jobId: { type: 'string' },
        send: { type: 'boolean', description: '是否发 QQ' },
        to: { type: 'string', description: 'resend 目标：local/private:<QQ>/group:<群>' },
        caption: { type: 'string' },
        file: { type: 'string', description: 'resend 文件名或 refs_add 源图（log:.../路径/相册）' },
        query: { type: 'string', description: 'loras/list 关键词筛选' },
        limit: { type: 'integer', minimum: 1, maximum: 100 },
      },
      [],
    ),
    tags: ['read', 'write'],
  },
  outingToolSpec(true),
  diningToolSpec(),
  letterToolSpec(),
  {
    name: 'companion_room',
    description: '2D 小房间（多房间）：look 看房间/角落/姿态/挂画/纸条；move 换角落与姿态；note 留纸条；lamp 调暖灯；frame 换挂画。',
    parameters: obj(
      {
        action: { type: 'string', enum: ['look', 'move', 'note', 'lamp', 'frame'] },
        room: { type: 'string', description: '房间 ID 或名' },
        spot: { type: 'string', description: '角落 ID 或名（desk/bed/sofa/window/away 或自定义）' },
        pose: { type: 'string', description: '姿态 ID 或名' },
        note: { type: 'string', description: 'move 状态或 note 纸条正文' },
        lamp: { type: 'string', enum: ['on', 'off', 'auto', 'toggle'] },
        file: { type: 'string', description: 'frame 相册文件名，留空挂最新' },
      },
      ['action'],
    ),
    tags: ['read', 'write'],
  },
];

/** 给人看的一句话（设置页与市场）。 */
export const TOOL_SUMMARIES: Record<string, string> = {
  companion_neighborhood: '和多位伙伴聊客厅、串门、寄信送礼、分享热饭。',
  companion_group_activity: '邀邻居下厨、点外卖、外出聚餐或同游，随时加菜、点名互动、留饭和收集纪念品。',
  companion_lounge_publish: '在公共客厅显式回复或补发，正常只需用 pet_say。',
  companion_state: '查看/修改角色自己的精力、心情、在做什么。',
  companion_idle_decide: '为这次空闲选择写手记或休息。',
  companion_profile: '读写关系卡：称呼、关系、生日、偏好。',
  companion_journal: '写/读角色自己的日记。',
  companion_proactive: '检查或测试主动联系。',
  companion_recall: '检索记忆、按 id 读原文或按主语查时间线。',
  companion_remember: '把值得记住的事写进内置记忆（含常驻笔记）。',
  companion_memory: '记忆库维护：统计、导入、导出、裁剪、精确删除。',
  companion_thread: '收尾/更新未完成话头，避免反复追问。',
  companion_consolidate: '夜间整理：取材料或提交 0-6 条结构化记忆。',
  companion_life_plan: '查看、规划或调整 24 小时分段日程。',
  companion_life_log: '记录实际做过的事，并可顺手沉淀进记忆。',
  companion_todo: '管理共同约定、跨天小事与个人待办。',
  companion_milestone: '查看、创建或续写共同的纪念日与纪念卡片。',
  companion_wardrobe: '查看内置衣柜与素材库、换装或收录新服饰与人设图。',
  companion_draw: '使用生图工坊画图、管理参考图、写照片感想或发往 QQ。',
  companion_room: '查看或同步 2D 温馨小房间位置、暖灯、墙上挂画与桌上小纸条。',
  companion_outing: '探索城中风物，记录漫游手账、旅拍、拾物与想去清单。',
  companion_letter: '收发长信、封存或拆开时光胶囊、回应手记批注。',
  companion_dining: '小灶选菜、共餐、留饭与食记。',
};
