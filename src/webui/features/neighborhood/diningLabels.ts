import type { SharedDiningActionKind, SharedDiningActionRecord, SharedDiningMode, SharedDiningSession } from '../../../neighborhood/shared-types';

export const diningModeLabels: Record<SharedDiningMode, string> = {
  cook: '自己下厨',
  delivery: '叫外卖',
  dine_out: '外面吃一顿',
};

export const actionLabels: Record<SharedDiningActionKind, string> = {
  prep_help: '🥬 帮忙备菜',
  stir: '🍳 翻锅炒菜',
  season: '🧂 调味加料',
  taste: '🥄 试吃尝味',
  pass_dish: '🍽️ 递菜上桌',
  toast: '🥂 碰杯干杯',
  praise: '🌟 夸夸手艺',
  wash_cut: '🥬 洗菜切菜',
  stir_fry: '🍳 翻锅',
  watch_fire: '🔥 看火',
  taste_season: '🥄 尝口调味',
  plate_dish: '🍽️ 摆盘',
  set_table: '🥢 摆桌拿筷',
  serve_food: '🍚 夹菜',
  clink_glasses: '🥂 碰杯',
  share_bite: '🥟 分享一口',
  custom: '✨ 自定义互动',
};

export function actionText(table: SharedDiningSession, row: SharedDiningActionRecord) {
  const who = row.actorName
    || (row.actorRole === 'owner' ? '主人' : table.participants.find(p => p.peerId === row.peerId)?.displayName)
    || '伙伴';
  const target = row.targetName && row.targetPeerId !== 'all' ? `→ ${row.targetName}` : '';
  const verb = row.action === 'custom' && row.customLabel
    ? `✨ ${row.customLabel}`
    : actionLabels[row.action] || row.action;
  const dish = row.dishName ? `「${row.dishName}」` : '';
  return [[who, target].filter(Boolean).join(' '), verb + dish, row.note].filter(Boolean).join(' · ');
}
