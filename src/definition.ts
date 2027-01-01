import type { EventDescribe, ToolDescribe } from 'cortico/core/types.ts';
import type { WorldDefinition } from 'cortico/world.ts';
import { companionDefaults, type CompanionConfig } from './config.ts';
import { TOOL_SPECS, TOOL_SUMMARIES } from './tools.ts';
import { CompanionWorld } from './world.ts';

const TOOLS: ToolDescribe[] = TOOL_SPECS.map((spec) => ({
  name: spec.name,
  description: spec.description,
  parameters: spec.parameters as Record<string, unknown>,
  tags: spec.tags,
  summary: TOOL_SUMMARIES[spec.name],
}));

const EVENTS: EventDescribe[] = [
  {
    type: 'companion.neighborhood.event',
    description: { zh: '邻里来信、串门、热饭与共同活动的新动态。', en: 'Incoming neighborhood interactions.' },
    trigger: 'flush',
  },
  {
    type: 'companion.neighborhood.autonomy',
    description: { zh: '日程或空闲时自主联系邻居的机会。', en: 'A scheduled or idle opportunity to socialize.' },
    trigger: 'flush',
  },
  {
    type: 'companion.neighborhood.turn',
    description: { zh: '公共客厅的一次性发言邀请。', en: 'Single-use speaking turn in the public lounge.' },
    trigger: 'flush',
  },
  {
    type: 'companion.neighborhood.notice',
    description: { zh: '主人按需发起的本机邻里感言或轻反应，仅本机可见。', en: 'A private, owner-requested neighborhood note or reaction.' },
    trigger: 'flush',
  },
  {
    type: 'companion.context',
    description: {
      zh: '状态、日程、关系或记忆发生有意义的变化时，更新陪伴上下文，随下一批事件投递。',
      en: 'A companion snapshot delivered with the next batch when relevant state, agenda, relationship or memory changes.',
    },
    trigger: 'piggyback',
  },
  {
    type: 'companion.proactive',
    description: {
      zh: '主动开口的由头：从生活状态里推出来的一小段理由，立即唤醒一轮，由角色决定说什么。',
      en: 'A reason to speak first, derived from the companion state; wakes a turn immediately and lets the character decide what to say.',
    },
    trigger: 'flush',
  },
  {
    type: 'companion.consolidate',
    description: {
      zh: '夜间整理：过去 24 小时的人话、未完成的话头和复习队列，唤醒一轮让角色写 0-6 条结构化记忆。',
      en: 'Nightly consolidation: last 24h human messages, open threads and the review queue; wakes a turn to write 0-6 structured memories.',
    },
    trigger: 'flush',
  },
  {
    type: 'companion.reflect',
    description: {
      zh: '周反思：一周结束时唤醒一轮，让角色写 1 条 self（topic/belief/evidenceRefs）。',
      en: 'Weekly reflection: wakes a turn at the end of the week to write one self record.',
    },
    trigger: 'flush',
  },

  {
    type: 'companion.muse',
    description: {
      zh: '空闲胡思乱想：没人说话时基于旧记忆联想 1-2 条低权重 episode，不主动发消息。',
      en: 'Idle musing: when nobody is talking, associate 1-2 low-weight episodes from old memories; never messages the user.',
    },
    trigger: 'flush',
  },
  {
    type: 'companion.life.plan',
    description: {
      zh: '记忆驱动的日程规划邀请：每晚或手动触发，汇总近期真实经历、约定、天气与外部查询工具引导，请角色提交全天 00:00–24:00 分段日程。',
      en: 'Memory-aware daily planning invitation asking the character to submit a continuous 00:00–24:00 schedule.',
    },
    trigger: 'flush',
  },
  {
    type: 'companion.life.free',
    description: {
      zh: '自由时间轻唤：在非睡眠、非占用时段按档位或由主人手动轻唤一次，给出精选活动与联动工具提示，不催促。',
      en: 'Gentle free-time cue delivered during unblocked slots or manual trigger with curated activity and tool hints.',
    },
    trigger: 'flush',
  },
  {
    type: 'companion.life.moment',
    description: {
      zh: '按时间点场景化日程切换提醒：进入新时段（含切入入睡）或主人改完当前时段并主动通知时推送，附带刚结束活动的可选实录/记忆引导及本场景专属能力口子提示；支持 flush / debounce / off 三档模式。',
      en: 'Scene-aware schedule transition cue delivered on segment transitions (including bedtime) or owner-notified edits, with previous-activity logging hints and category-matched capability prompts.',
    },
    trigger: 'flush',
  },
  {
    type: 'companion.journal.comment',
    description: { zh: '主人在生活手记下留了悄悄话。', en: 'The owner commented on a journal entry.' },
    trigger: 'flush',
  },
  {
    type: 'companion.focus.start',
    description: { zh: '主人开始专注，轻声加油后安静陪伴。', en: 'The owner started a focus session.' },
    trigger: 'flush',
  },
  {
    type: 'companion.focus.done',
    description: { zh: '主人完成专注，夸夸主人并提醒休息。', en: 'The owner finished a focus session.' },
    trigger: 'flush',
  },
  {
    type: 'companion.letter.received',
    description: { zh: '主人投递了长信或封存了时光胶囊。', en: 'The owner sent a letter or sealed a capsule.' },
    trigger: 'flush',
  },
  {
    type: 'companion.letter.capsule_due',
    description: { zh: '时光胶囊到期，邀请双方一起拆封。', en: 'A time capsule is ready to open together.' },
    trigger: 'flush',
  },
  {
    type: 'companion.letter.capsule_opened',
    description: { zh: '主人拆开了时光胶囊，邀请一起读信。', en: 'The owner opened a time capsule to read together.' },
    trigger: 'flush',
  },
  {
    type: 'companion.life.journal',
    description: {
      zh: '生活手记邀请或每日定时提醒：汇总当天实录、记忆、天气与可选主题提示，请角色自由写一篇生活手记。',
      en: 'Manual or scheduled invitation asking the character to write a journal entry using today context.',
    },
    trigger: 'flush',
  },
  {
    type: 'companion.life.milestone',
    description: {
      zh: '纪念卡片共写邀请：打包目标日期的记忆、实录、手记与主人寄语，请角色写下或补充纪念卡片寄语。',
      en: 'Invitation asking the character to create or append a note to a shared milestone card.',
    },
    trigger: 'flush',
  },
  {
    type: 'companion.life.yearbook',
    description: {
      zh: '时光年鉴共写邀请，附周期统计和主人寄语，请角色向你写下回信并更新年鉴纪念卡。',
      en: 'Invitation to write a personal yearbook letter on the shared milestone card.',
    },
    trigger: 'flush',
  },
  {
    type: 'companion.room.interact',
    description: {
      zh: '主人在小房间里摸头、递茶、招呼伴侣落位、邀请换姿势或拍照，或说一句悄悄话。',
      en: 'The owner petted the companion, offered tea, called them over, requested a pose or photo, or whispered a message.',
    },
    trigger: 'flush',
  },
  {
    type: 'companion.dining.shop',
    description: { zh: '主人选择分享本次菜场采购。', en: 'The owner shared a grocery trip.' },
    trigger: 'flush',
  },
  {
    type: 'companion.dining.meal',
    description: { zh: '一餐开始或收桌归档。', en: 'A meal started or was archived.' },
    trigger: 'flush',
  },
  {
    type: 'companion.dining.interact',
    description: { zh: '餐桌投喂或分享。', en: 'A bite or a moment shared at the table.' },
    trigger: 'flush',
  },
  {
    type: 'companion.dining.pulse',
    description: { zh: '下厨、用餐时的自动或手动轻唤，以及收桌提醒。', en: 'An automatic or manual cue to cook, enjoy a meal or clear the table.' },
    trigger: 'debounce',
  },
  {
    type: 'companion.dining.leftover',
    description: { zh: '伴侣为主人留了一份饭。', en: 'The companion saved a portion for the owner.' },
    trigger: 'flush',
  },
  {
    type: 'companion.outing.dress',
    description: { zh: '主人提醒伴侣出发前挑选外出服。', en: 'The owner asked the companion to dress for an outing.' },
    trigger: 'flush',
  },
  {
    type: 'companion.outing.go',
    description: { zh: '主人从面板发起漫游邀约。', en: 'The owner invited the companion on an outing.' },
    trigger: 'flush',
  },
  {
    type: 'companion.outing.wander',
    description: { zh: '主人从面板带伴侣走到新的角落。', en: 'The owner selected a stop on the outing.' },
    trigger: 'flush',
  },
  {
    type: 'companion.outing.home',
    description: { zh: '主人从面板结束漫游并收好手账。', en: 'The owner finished the outing and saved the journal.' },
    trigger: 'flush',
  },
  {
    type: 'companion.outing.interact',
    description: { zh: '主人中途加入同行，或在同游时说话、做动作。', en: 'The owner joined, spoke or acted during the outing.' },
    trigger: 'flush',
  },
  {
    type: 'companion.outing.pulse',
    description: { zh: '漫游途中自动或手动轻唤，或提醒离场、返程。', en: 'An automatic or manual cue to explore, leave or return home.' },
    trigger: 'debounce',
  },
  {
    type: 'companion.studio.invite_note',
    description: {
      zh: '主人从时光相册发来一张轻量缩略图，邀请伴侣写下照片感想。',
      en: 'The owner shared a thumbnail and invited a personal photo note.',
    },
    trigger: 'flush',
  },
  {
    type: 'companion.studio.draw_done',
    description: {
      zh: '本地 ComfyUI 后台生图完成或失败通知：附带成图供角色审看，满意后可自行决定发往桌面端本地聊天或 QQ。',
      en: 'Async local ComfyUI image generation completion event with optional preview blobs for self-review.',
    },
    trigger: 'flush',
  },
  {
    type: 'companion.studio.hd_asset',
    description: {
      zh: '生图工坊无损高清原图仅归档事件（不投递进模型上下文），用于让 pet_say 展示高清成图句柄。',
      en: 'Archive-only HD image asset registration event (not delivered to model context).',
    },
    trigger: 'piggyback',
  },
];

export const COMPANION_WORLD: WorldDefinition<CompanionConfig> = {
  id: 'chaomuwen-xishuwen',
  label: '朝暮温-夕拾温',
  defaults: () => companionDefaults(),
  create: (ctx) => new CompanionWorld(ctx),
  describe: { tools: TOOLS, events: EVENTS },
};
