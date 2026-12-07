/**
 * 轻量实体别名、同义词扩展与话题短句过滤模块（零外部依赖）：
 * 帮助 BM25 检索跨近义词互通，同时过滤掉“嗯 / 好 / 晚安”等纯寒暄，避免自动联想噪声。
 */

/** 常见日常与陪伴场景同义/实体互通词簇。 */
const ALIAS_GROUPS: readonly (readonly string[])[] = [
  ['朝暮温', '夕拾温', '朝夕温', '陪伴插件', '记忆插件'],
  ['摸头', '摸摸', '戳耳朵', '猫耳', '部位识别', '触碰识别', '部位触碰', 'parts'],
  ['lora', '炼丹', '练图', '训练集', '生图', '画图', 'comfyui', '出图'],
  ['桌宠', '身体', '形象', '皮肤', '立绘', '动作', '骨骼'],
  ['日程', '安排', '计划', '日历', '实录'],
  ['手记', '日记', '随笔'],
  ['纪念日', '纪念卡', '周年', '倒数日', '生日'],
  ['待办', '约定', '话头', '承诺'],
  ['睡觉', '晚安', '打盹', '失眠', '熬夜', '通宵'],
  ['吃饭', '午饭', '晚饭', '早饭', '干饭', '夜宵', '奶茶', '小鱼干'],
  ['显存', 'gpu', '显卡', '卡顿', '内存', '优化'],
];

/** 纯寒暄/短应答正则：命中后不触发自动话题联想（支持多个寒暄词连写，如「嗯嗯好的」）。 */
const SMALLTALK_ONLY = /^(?:嗯|哦|好|好的|好呀|好滴|行|可以|收到|谢谢|晚安|早安|午安|拜拜|再见|哈哈|嘻嘻|呜|喵|在吗|在不在|收到了吗|ok|okay|yes|no|\.|。|~|!|！|\?|？)+$/i;

/** 判断一条输入是否有足够的信息量作为话题自动联想查询。 */
export function isMeaningfulTopicQuery(text: string): boolean {
  const cleaned = String(text ?? '')
    .replace(/[\s，。！？、,.!?;；:~～（）()【】\[\]"'“”‘’]/g, '')
    .trim();
  if (cleaned.length < 4) return false;
  if (SMALLTALK_ONLY.test(cleaned)) return false;
  return true;
}

/**
 * 为查询词补充命中词簇里的轻量别名扩展词（仅用于检索加权，不改变原始 query）。
 * 返回去重后的扩展词数组，上限 12 个以防过度发散。
 */
export function expandQueryAliases(query: string): string[] {
  const lower = String(query ?? '').toLowerCase();
  if (!lower.trim()) return [];
  const out = new Set<string>();
  for (const group of ALIAS_GROUPS) {
    const matched = group.some((term) => lower.includes(term));
    if (!matched) continue;
    for (const term of group) {
      if (!lower.includes(term)) out.add(term);
      if (out.size >= 12) return [...out];
    }
  }
  return [...out];
}
