/**
 * 云端提示词拼接与参考图纪律规划：
 * - 自动联动共享素材库（人物 / 服饰 / 场景 / 道具）与内置衣柜「此刻穿着」；
 * - 按 人物 > 服饰 > 场景 > 道具 顺序分配参考图编号，并明确每张图只取哪部分特征，防姿势复读。
 */
import { findStudioEntry, resolveStudioImagePath } from './library.ts';
import { findPresetItem } from './presets.ts';
import { COMFY_ARCH_PRESETS, comfyLoraKey, mergeComfyLoras, mergeTriggerWords, normalizeComfyArch } from './comfy-workflow.ts';
import type {
  ComfyArchKind,
  ComfyLoraItem,
  ComfyLoraLayer,
  ComfyLoraWeightPreset,
  ComfyPromptMode,
  ComfyPromptOrder,
  StudioPresets,
  StudioProfile,
  StudioRefPurpose,
  StudioStylePreset,
} from './imggen-types.ts';
import {
  normalizeStudioLoraBindings,
  type StudioLibraryCategory,
  type StudioLibraryEntry,
  type StudioLibrarySnapshot,
  type StudioLoraArchBinding,
} from './types.ts';

const CATEGORY_ROLE: Record<StudioLibraryCategory, string> = {
  characters: '只用来确定人物长相：脸型五官、发型发色、瞳色、体型比例与标志性特征；参考图里的姿势、表情、视角和背景都不要照搬。',
  outfits: '只参考服装款式设计（剪裁、配色、材质、配饰细节），穿在人物身上并随动作自然起褶变形。',
  scenes: '只参考空间布局、陈设风格与主色调；镜头角度和取景按文字描述重新安排。',
  props: '只参考道具造型、材质与配色，大小和摆放按画面需要自然调整。',
};

const CATEGORY_NOTE_LABEL: Record<StudioLibraryCategory, string> = {
  characters: '人物',
  outfits: '服饰',
  scenes: '场景',
  props: '道具',
};

const REF_PRIORITY: Record<StudioLibraryCategory, number> = {
  characters: 0,
  outfits: 1,
  scenes: 2,
  props: 3,
};

export type StudioRefSourceKind = StudioLibraryCategory | 'ref_library' | 'gallery' | 'upload' | 'temp';

export interface ComposeExtraRef {
  /** 磁盘绝对路径（仅用于免费预览未落盘上传图时可留空） */
  path: string;
  sourceKind: 'ref_library' | 'gallery' | 'upload' | 'temp';
  entryId: string;
  label: string;
  purpose: StudioRefPurpose;
  note?: string;
}

export interface StudioRefPlan {
  path: string;
  category: StudioRefSourceKind;
  entryId: string;
  name: string;
  note: string;
  purpose?: StudioRefPurpose;
  userDesc?: string;
}

const EXTRA_REF_PURPOSE_CLOUD_ROLE: Record<StudioRefPurpose, { title: string; rule: string }> = {
  pose: {
    title: '姿势参考',
    rule: '严格参照此图的身体姿势、肢体动作与体态重心（不要照搬此图原人物的长相与服装）',
  },
  outfit: {
    title: '服装参考',
    rule: '严格参照此图的服装款式、剪裁、配色与配饰细节，穿在画面人物身上（不要照搬此图原人物的长相）',
  },
  composition: {
    title: '构图视角参考',
    rule: '严格参照此图的构图、机位、镜头角度与景别比例（人物长相与服装按人物/服饰图为准）',
  },
  style: {
    title: '画风光影参考',
    rule: '参照此图的画风笔触、色调与光影氛围（不要照搬原图人物长相与动作）',
  },
  scene: {
    title: '场景参考',
    rule: '参照此图的环境空间、背景陈设与氛围（不要照搬原图人物）',
  },
  general: {
    title: '自定义参考',
    rule: '按画面文字描述合理参考此图元素',
  },
};

const QWEN_REF_TITLE: Record<StudioRefPurpose, string> = {
  pose: 'pose reference',
  outfit: 'outfit reference',
  composition: 'composition reference',
  style: 'style reference',
  scene: 'scene reference',
  general: 'extra reference',
};

const QWEN_CATEGORY_TITLE: Record<StudioLibraryCategory, string> = {
  characters: 'character',
  outfits: 'outfit reference',
  scenes: 'scene reference',
  props: 'prop reference',
};

function formatCloudExtraRefNote(index: number, item: ComposeExtraRef): string {
  const meta = EXTRA_REF_PURPOSE_CLOUD_ROLE[item.purpose] ?? EXTRA_REF_PURPOSE_CLOUD_ROLE.general;
  const noteText = item.note?.trim();
  if (item.purpose === 'general' && noteText) {
    return `图${index}：${meta.title}「${item.label}」——${noteText}`;
  }
  return `图${index}：${meta.title}「${item.label}」——${meta.rule}${noteText ? `；具体要求：${noteText}` : ''}`;
}

function hasCjk(text: string): boolean {
  return /[\u4e00-\u9fff]/.test(text);
}

function qwenRefLabel(name: string): string {
  const label = name.trim().replace(/\.(?:png|jpe?g|webp|avif|gif|bmp)$/i, '');
  if (!label || /^(?:(?:img|image)[-_][\da-f_-]+|[\da-f]{8,}(?:[-_][\da-f]+)*)$/i.test(label)) return '';
  if (/^本地上传参考图\s*#\d+$/.test(label)) return '';
  return `「${label}」`;
}

/** 根据已编入的附加参考图用途动态构造云端参考图纪律句，避免“姿势参考图”与“不要照搬站姿”互相打架。 */
function buildCloudDisciplineLine(refs: StudioRefPlan[], redrawDiscipline: boolean): string {
  const byPurpose: Record<StudioRefPurpose, number[]> = {
    pose: [],
    outfit: [],
    composition: [],
    style: [],
    scene: [],
    general: [],
  };
  refs.forEach((r, idx) => {
    if (r.purpose) byPurpose[r.purpose].push(idx + 1);
  });
  const hasSpecific = byPurpose.pose.length > 0
    || byPurpose.outfit.length > 0
    || byPurpose.composition.length > 0
    || byPurpose.style.length > 0
    || byPurpose.scene.length > 0;

  if (!hasSpecific) {
    return redrawDiscipline
      ? '要求：画一张全新的画面。人物的长相、服装设计、场景风格严格参照参考图，但构图、视角、景别、姿势、动作与表情一律按上面的文字重新安排，不要照搬参考图里的站姿、表情或取景。'
      : '要求：尽量贴近参考图的长相、服装与氛围，同时按上面的文字描述组织画面。';
  }

  const locked: string[] = [];
  if (byPurpose.pose.length > 0) {
    locked.push(`身体姿势与动作严格参照姿势参考图（${byPurpose.pose.map((n) => `图${n}`).join('、')}），不要照搬姿势图原人物的脸和服装`);
  }
  if (byPurpose.outfit.length > 0) {
    locked.push(`服装穿搭严格参照服装参考图（${byPurpose.outfit.map((n) => `图${n}`).join('、')}），不要照搬服装图原人物的长相`);
  }
  if (byPurpose.composition.length > 0) {
    locked.push(`构图、视角与景别严格参照构图参考图（${byPurpose.composition.map((n) => `图${n}`).join('、')}）`);
  }
  if (byPurpose.style.length > 0) {
    locked.push(`画风与光影氛围参照画风参考图（${byPurpose.style.map((n) => `图${n}`).join('、')}）`);
  }
  if (byPurpose.scene.length > 0) {
    locked.push(`背景与空间环境参照场景参考图（${byPurpose.scene.map((n) => `图${n}`).join('、')}）`);
  }

  if (!redrawDiscipline) {
    return `要求：自然融合各张参考图：人物长相以人物参考图为准；${locked.join('；')}；其余细节按上方文字描述组织画面。`;
  }

  const freeDims: string[] = [];
  if (byPurpose.composition.length === 0 && byPurpose.pose.length === 0) freeDims.push('构图、视角与景别');
  if (byPurpose.pose.length === 0) freeDims.push('姿势与动作');
  freeDims.push('表情神态');
  return `要求：画一张融合参考图的新画面。人物长相严格参照人物参考图；${locked.join('；')}；其余${freeDims.join('、')}一律按上方文字描述重新安排，不要照搬人物参考图里的原有站姿或取景。`;
}

/** 构造本地 Qwen-Image 2.1 动态参考图映射句（支持重绘底图偏移与按用途分权，不与姿势/构图参考冲突）。 */
function buildQwenReferenceMappingLine(refs: StudioRefPlan[], hasInitImage: boolean, userPrompt: string): string {
  const chinese = hasCjk(userPrompt);
  const directives: string[] = [];
  const characterTags: string[] = [];
  if (hasInitImage) directives.push(chinese ? '基于<image1>重绘修改' : 'redraw <image1> as described');

  refs.forEach((ref, index) => {
    const tag = `<image${index + (hasInitImage ? 2 : 1)}>`;
    const label = qwenRefLabel(ref.name);
    const detail = [label, ref.userDesc].filter(Boolean).join('，');
    const extra = detail ? `（${detail}）` : '';
    const instruction = detail ? `${detail}，` : '';
    switch (ref.purpose ?? ref.category) {
      case 'characters':
        characterTags.push(tag);
        directives.push(chinese
          ? `参考${tag}中人物${label}的脸部、发色与形象特征`
          : `preserve the character's identity from ${tag}`);
        break;
      case 'outfits':
      case 'outfit': {
        const ignore = characterTags.length ? `忽略${characterTags.join('、')}原本的衣服，` : '';
        const ignoreEn = characterTags.length ? 'ignore the original clothing in the character reference, ' : '';
        directives.push(chinese
          ? `完全换穿${tag}中的服装与配饰（${instruction}${ignore}不要复制${tag}的脸）`
          : `wear the outfit and accessories from ${tag} (${ignoreEn}do not copy the face from ${tag})`);
        break;
      }
      case 'pose':
        directives.push(chinese
          ? `严格采用${tag}的身体姿势与动作（${instruction}不要复制${tag}的脸和服装）`
          : `strictly match the body pose and posture from ${tag} without copying its face or outfit`);
        break;
      case 'composition':
        directives.push(chinese ? `沿用${tag}的构图与机位${extra}` : `match the framing and camera angle from ${tag}`);
        break;
      case 'style':
        directives.push(chinese ? `采用${tag}的画风与光影${extra}` : `adopt the art style and lighting from ${tag}`);
        break;
      case 'scenes':
      case 'scene':
        directives.push(chinese ? `参考${tag}的背景环境${extra}` : `use the background from ${tag}`);
        break;
      case 'props':
        directives.push(chinese ? `参考${tag}中道具${label}的造型与材质` : `match the prop design from ${tag}`);
        break;
      default:
        directives.push(chinese ? `按描述参考${tag}${extra}` : `use ${tag} as described`);
    }
  });

  const hasPose = refs.some((r) => r.purpose === 'pose');
  const hasComposition = refs.some((r) => r.purpose === 'composition');
  if (chinese) {
    if (hasPose) directives.push('表情按上述描述呈现');
    else if (hasComposition || hasInitImage) directives.push('动作与神态按上述描述呈现');
    else directives.push('按上述描述重新安排构图、动作与神态');
    return directives.join('；') + '。';
  }
  if (!hasInitImage) {
    const free = hasPose ? 'expression' : hasComposition ? 'pose and expression' : 'framing, pose and expression';
    directives.push(`follow the prompt for ${free}`);
  }
  const hints = refs.map((r) => r.note);
  if (hasInitImage) hints.unshift('<image1>: base image to redraw');
  return `Reference mapping (${hints.join('; ')}): ${directives.join('; ')}.`;
}

export interface ComposeDrawInput {
  dataDir: string;
  library: StudioLibrarySnapshot;
  presets: StudioPresets;
  prompt: string;
  negative?: string;
  characters?: string[];
  outfits?: string[];
  scene?: string;
  props?: string[];
  situation?: string;
  expression?: string;
  pose?: string;
  shot?: string;
  light?: string;
  /** 内置衣柜此刻正穿的服饰名（当未显式指定 outfits 且未禁用自动穿搭时优先沿用）。 */
  currentWardrobeOutfit?: string;
  /** 是否禁用未显式指定 outfits 时的自动沿用穿搭（如画 Q 版贴纸、摆件或房间底图时不自动塞服装）。 */
  disableAutoOutfit?: boolean;
  /** 可选：启用的画风快捷包（本地自动匹配对应架构画风 LoRA 并可选调整角色 LoRA 权重；云端或无 LoRA 时降级走风格短语）。 */
  stylePreset?: StudioStylePreset | null;
  /** 可选：统一附加参考图（来自自定义参考图库、相册、本地上传或临时聊天图），会自动编号并生成动态用途说明与纪律词。 */
  extraRefs?: ComposeExtraRef[];
  maxRefs: number;
  redrawDiscipline?: boolean;
}

export interface ComposeDrawResult {
  prompt: string;
  refs: StudioRefPlan[];
  usedCharacters: string[];
  usedOutfits: string[];
  usedScene: string;
  usedProps: string[];
  keywords: Record<string, string>;
  outfitNote: string;
  missing: string[];
  noImage: string[];
}

function resolveEntries(
  lib: StudioLibrarySnapshot,
  names: readonly string[] | undefined,
  category: StudioLibraryCategory,
  missing: string[],
): StudioLibraryEntry[] {
  const out: StudioLibraryEntry[] = [];
  const seen = new Set<string>();
  for (const raw of names ?? []) {
    const q = String(raw ?? '').trim();
    if (!q) continue;
    const hit = findStudioEntry(lib, q, category);
    if (!hit) {
      missing.push(`${CATEGORY_NOTE_LABEL[category]}「${q}」`);
      continue;
    }
    if (seen.has(hit.id)) continue;
    seen.add(hit.id);
    out.push(hit);
  }
  return out;
}

/** 为多人/合影人物卡解析成员单人卡（只展开一层，防自引用或循环）。 */
function resolveMemberCharacterEntries(
  lib: StudioLibrarySnapshot,
  entry: StudioLibraryEntry,
): StudioLibraryEntry[] {
  if (entry.category !== 'characters' || !entry.memberCharacters?.length) return [];
  const out: StudioLibraryEntry[] = [];
  const seen = new Set<string>([entry.id]);
  for (const ref of entry.memberCharacters) {
    const hit = findStudioEntry(lib, ref, 'characters');
    if (!hit || seen.has(hit.id)) continue;
    seen.add(hit.id);
    out.push(hit);
  }
  return out;
}

/** 参考图与外观描写阶段：多人卡若本身无参考图，则自动补入成员角色单人卡。 */
function expandVisualEntries(
  entries: StudioLibraryEntry[],
  lib: StudioLibrarySnapshot,
): StudioLibraryEntry[] {
  const out: StudioLibraryEntry[] = [];
  const seen = new Set<string>();
  const push = (e: StudioLibraryEntry) => {
    const key = `${e.category}:${e.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(e);
  };
  for (const entry of entries) {
    push(entry);
    if (entry.category === 'characters' && entry.memberCharacters?.length && entry.images.length === 0) {
      for (const member of resolveMemberCharacterEntries(lib, entry)) {
        push(member);
      }
    }
  }
  return out;
}

export function composeCloudDrawPrompt(input: ComposeDrawInput): ComposeDrawResult {
  const { library, presets } = input;
  const missing: string[] = [];
  const keywords: Record<string, string> = {};

  const sitRaw = String(input.situation ?? '').trim();
  const sitPreset = findPresetItem(presets.situations, sitRaw);
  const exprRaw = String(input.expression ?? '').trim();
  const exprPreset = findPresetItem(presets.expressions, exprRaw);
  const poseRaw = String(input.pose ?? '').trim();
  const posePreset = findPresetItem(presets.poses, poseRaw);
  const shotRaw = String(input.shot ?? '').trim();
  const shotPreset = findPresetItem(presets.shots, shotRaw);
  const lightRaw = String(input.light ?? '').trim();
  const lightPreset = findPresetItem(presets.lights, lightRaw)
    ?? (sitPreset?.light ? findPresetItem(presets.lights, sitPreset.light) : null);

  // 1. 解析人物、场景、道具条目
  const charEntries = resolveEntries(library, input.characters, 'characters', missing);
  const explicitScene = String(input.scene ?? '').trim();
  const sceneEntries = explicitScene
    ? resolveEntries(library, [explicitScene], 'scenes', missing)
    : sitPreset?.scene
      ? resolveEntries(library, [sitPreset.scene], 'scenes', [])
      : [];
  const propEntries = resolveEntries(library, input.props, 'props', missing);

  // 2. 解析服饰：显式指定 > 衣柜此刻穿着 > 人物情境穿搭 > 情境默认 > 场景默认 > 人物默认
  let outfitEntries = resolveEntries(library, input.outfits, 'outfits', missing);
  let outfitNote = '';

  const tryPickOutfit = (name: string | undefined, reason: string): boolean => {
    const q = String(name ?? '').trim();
    if (!q) return false;
    const hit = findStudioEntry(library, q, 'outfits');
    if (hit) {
      outfitEntries = [hit];
      outfitNote = `按${reason}自动选用「${hit.name}」`;
      return true;
    }
    outfitNote = `按${reason}参考文字穿搭「${q}」`;
    return true;
  };

  const hasExtraOutfitRef = (input.extraRefs ?? []).some((r) => r.purpose === 'outfit');
  if (outfitEntries.length === 0 && !input.disableAutoOutfit && !hasExtraOutfitRef) {
    const mainChar = charEntries[0];
    const mainScene = sceneEntries[0];
    const picked =
      tryPickOutfit(input.currentWardrobeOutfit, '衣柜此刻穿着')
      || (mainChar && sitPreset
        ? tryPickOutfit(
            mainChar.outfitByContext[sitPreset.name] ?? mainChar.outfitByContext[sitPreset.id],
            '人物情境穿搭',
          )
        : false)
      || (mainChar && sitRaw ? tryPickOutfit(mainChar.outfitByContext[sitRaw], '人物情境穿搭') : false)
      || tryPickOutfit(sitPreset?.outfit, '情境默认')
      || tryPickOutfit(mainScene?.defaultOutfit, '场景默认')
      || tryPickOutfit(mainChar?.defaultOutfit, '人物默认');
    void picked;
  }

  // 3. 排序收集参考图封面（人物 > 服饰 > 场景 > 道具；多人卡若无自带合影图则自动兜底成员参考图）
  const baseEntries: StudioLibraryEntry[] = [
    ...charEntries,
    ...outfitEntries,
    ...sceneEntries,
    ...propEntries,
  ].sort((a, b) => REF_PRIORITY[a.category] - REF_PRIORITY[b.category]);
  const allEntries = expandVisualEntries(baseEntries, library);

  const noImage = allEntries
    .filter((e) => e.images.length === 0 && !(e.category === 'characters' && e.memberCharacters?.length))
    .map((e) => e.name);
  const cap = Math.max(0, Math.min(12, Math.round(input.maxRefs)));
  const refs: StudioRefPlan[] = [];

  const seenRefPaths = new Set<string>();
  for (const entry of allEntries) {
    if (refs.length >= cap) break;
    if (entry.images.length === 0) continue;
    const fullPath = resolveStudioImagePath(input.dataDir, entry.category, entry.id);
    if (!fullPath) continue;
    seenRefPaths.add(fullPath);
    refs.push({
      path: fullPath,
      category: entry.category,
      entryId: entry.id,
      name: entry.name,
      note: `图${refs.length + 1}：${CATEGORY_NOTE_LABEL[entry.category]}「${entry.name}」——${CATEGORY_ROLE[entry.category]}`,
    });
  }
  for (const ex of input.extraRefs ?? []) {
    if (refs.length >= cap) break;
    if (ex.path && seenRefPaths.has(ex.path)) continue;
    if (ex.path) seenRefPaths.add(ex.path);
    refs.push({
      path: ex.path,
      category: ex.sourceKind,
      entryId: ex.entryId,
      name: ex.label,
      purpose: ex.purpose,
      note: formatCloudExtraRefNote(refs.length + 1, ex),
    });
  }

  // 4. 组装结构化提示词
  const lines: string[] = [];
  lines.push(`【画面】${input.prompt.trim()}`);

  if (sitPreset) {
    keywords.situation = sitPreset.name;
    lines.push(`【情境】${sitPreset.name}${sitPreset.desc ? `：${sitPreset.desc}` : ''}`);
  } else if (sitRaw) {
    keywords.situation = sitRaw;
    lines.push(`【情境】${sitRaw}`);
  }

  if (exprPreset) {
    keywords.expression = exprPreset.name;
    lines.push(`【神态】${exprPreset.text || exprPreset.name}`);
  } else if (exprRaw) {
    keywords.expression = exprRaw;
    lines.push(`【神态】${exprRaw}`);
  }

  if (posePreset) {
    keywords.pose = posePreset.name;
    lines.push(`【动作】${posePreset.text || posePreset.name}`);
  } else if (poseRaw) {
    keywords.pose = poseRaw;
    lines.push(`【动作】${poseRaw}`);
  }

  if (shotPreset) {
    keywords.shot = shotPreset.name;
    lines.push(`【镜头】${shotPreset.text || shotPreset.name}`);
  } else if (shotRaw) {
    keywords.shot = shotRaw;
    lines.push(`【镜头】${shotRaw}`);
  }

  if (lightPreset) {
    keywords.light = lightPreset.name;
    lines.push(`【光线氛围】${lightPreset.text || lightPreset.name}`);
  } else if (lightRaw) {
    keywords.light = lightRaw;
    lines.push(`【光线氛围】${lightRaw}`);
  }

  if (input.stylePreset) {
    keywords.style = input.stylePreset.name;
    const hint = (input.stylePreset.promptHint || input.stylePreset.note || '').trim();
    lines.push(`【画风风格】${input.stylePreset.name}${hint ? `：${hint}` : ''}`);
  }

  const visualChars = allEntries.filter((e) => e.category === 'characters');
  const traits = visualChars.filter((c) => c.expressions).map((c) => `${c.name}：${c.expressions}`);
  if (traits.length) lines.push(`【人物神态特点】${traits.join('；')}`);

  const lookLines = [
    ...visualChars.filter((c) => c.desc).map((c) => `${c.name}——${c.desc}`),
    ...outfitEntries.filter((o) => o.desc).map((o) => `${o.name}——${o.desc}`),
    ...sceneEntries.filter((s) => s.desc).map((s) => `${s.name}——${s.desc}`),
    ...propEntries.filter((p) => p.desc).map((p) => `${p.name}——${p.desc}`),
  ];
  if (lookLines.length) lines.push(`【外观与细节设定】${lookLines.join('；')}`);

  if (outfitEntries.length > 0) {
    lines.push(`【搭配服饰】${outfitEntries.map((o) => o.name).join('、')}`);
  } else if (outfitNote) {
    lines.push(`【搭配服饰】${outfitNote}`);
  }

  if (refs.length > 0) {
    lines.push('');
    lines.push('【参考图说明（按上传顺序编号）】');
    for (const r of refs) lines.push(r.note);
    lines.push('');
    lines.push(buildCloudDisciplineLine(refs, input.redrawDiscipline !== false));
  }

  // 云端各协议共用一段提示词，用单独的段落标明负向要求。
  if (input.negative?.trim()) lines.push(`【避免出现】${input.negative.trim()}`);

  return {
    prompt: lines.join('\n'),
    refs,
    usedCharacters: charEntries.map((c) => c.name),
    usedOutfits: outfitEntries.map((o) => o.name),
    usedScene: sceneEntries[0]?.name ?? explicitScene,
    usedProps: propEntries.map((p) => p.name),
    keywords,
    outfitNote,
    missing,
    noImage,
  };
}

export interface ComposeLocalDrawInput extends ComposeDrawInput {
  profile: StudioProfile;
  /** 可选：生效的本档案常驻 LoRA 权重快捷包（只覆盖 comfyDefaultLoras 权重；0 表示本包跳过挂载与触发词）。 */
  loraWeightPreset?: ComfyLoraWeightPreset | null;
  /** 单次自由追加的 LoRA（画风/光影等），会与素材库绑定及档案默认 LoRA 自动合并。 */
  extraLoras?: ComfyLoraItem[];
  /** 本地 Qwen 图生图重绘时为 true：<image1> 留给重绘底图，参考图编号自动从 <image2> 顺延。 */
  hasInitImage?: boolean;
}

export interface ComposeLocalDrawResult extends ComposeDrawResult {
  arch: ComfyArchKind;
  promptMode: ComfyPromptMode;
  promptGuide: string;
  triggers: string[];
  negative: string;
  loras: Array<{ file: string; strength: number; trigger: string }>;
  loraNotes: string[];
  loraWeightPreset?: string;
  skippedLoraKeys: string[];
}

const DEFAULT_WEIGHT_PRESET_TOKENS = new Set(['default', 'none', 'base', 'reset', '基础默认', '默认', '恢复默认', '无']);

/** 判断传入字符串是否表示显式回退档案基础默认权重。 */
export function isDefaultLoraWeightPresetToken(raw?: string): boolean {
  const q = String(raw ?? '').trim().toLowerCase();
  return Boolean(q && DEFAULT_WEIGHT_PRESET_TOKENS.has(q));
}

/** 按单次指定名/ID 或档案默认激活项解析当前应生效的常驻权重包。 */
export function resolveComfyLoraWeightPreset(
  profile: StudioProfile,
  query?: string,
): { preset: ComfyLoraWeightPreset | null; explicitDefault: boolean; missingName?: string } {
  const list = profile.comfyLoraWeightPresets ?? [];
  const q = String(query ?? '').trim();
  if (!q) {
    if (profile.comfyActiveLoraWeightPresetId) {
      const active = list.find((p) => p.id === profile.comfyActiveLoraWeightPresetId) ?? null;
      return { preset: active, explicitDefault: false };
    }
    return { preset: null, explicitDefault: false };
  }
  if (isDefaultLoraWeightPresetToken(q)) {
    return { preset: null, explicitDefault: true };
  }
  const lower = q.toLowerCase();
  const hit = list.find((p) => p.id.toLowerCase() === lower || p.name.toLowerCase() === lower)
    ?? list.find((p) => p.name.toLowerCase().includes(lower));
  if (hit) return { preset: hit, explicitDefault: false };
  return { preset: null, explicitDefault: false, missingName: q };
}

/** 将常驻权重包应用到档案常驻 LoRA 列表：未登记的新增 LoRA 自动沿用基础默认权重，覆盖为 0 则跳过挂载与触发词。 */
export function applyComfyLoraWeightPreset(
  defaultLoras: ReadonlyArray<ComfyLoraItem> | undefined,
  preset: ComfyLoraWeightPreset | null | undefined,
  notesOut?: string[],
): { loras: ComfyLoraItem[]; skippedKeys: string[] } {
  const base = [...(defaultLoras ?? [])];
  if (!preset) return { loras: base, skippedKeys: [] };
  const weightsByKey = new Map<string, number>();
  for (const [rawKey, rawVal] of Object.entries(preset.weights ?? {})) {
    const key = comfyLoraKey(rawKey);
    if (key && typeof rawVal === 'number' && Number.isFinite(rawVal)) {
      weightsByKey.set(key, Math.max(-2, Math.min(3, Math.round(rawVal * 100) / 100)));
    }
  }
  const loras: ComfyLoraItem[] = [];
  const skippedKeys: string[] = [];
  const skippedNames: string[] = [];
  let changedCount = 0;
  for (const item of base) {
    const file = String(item?.file ?? '').trim();
    if (!file) continue;
    const key = comfyLoraKey(file);
    if (!weightsByKey.has(key)) {
      // 新增但尚未在该权重包单独配置的常驻 LoRA，自动沿用其在常驻列表里的基础权重。
      loras.push(item);
      continue;
    }
    const nextStrength = weightsByKey.get(key)!;
    const baseStrength = typeof item.strength === 'number' && Number.isFinite(item.strength) ? item.strength : 0.9;
    if (nextStrength === 0) {
      skippedKeys.push(key);
      skippedNames.push(file);
      changedCount += 1;
      continue;
    }
    if (nextStrength !== baseStrength) changedCount += 1;
    loras.push({ ...item, strength: nextStrength });
  }
  if (notesOut) {
    const detailParts: string[] = [];
    if (changedCount > 0) detailParts.push(`覆盖 ${changedCount} 项权重`);
    if (skippedNames.length > 0) detailParts.push(`权重为 0 已跳过挂载与触发词：${skippedNames.join('、')}`);
    notesOut.push(
      `已启用常驻权重包「${preset.name}」${detailParts.length ? `（${detailParts.join('；')}）` : '（与基础默认权重一致）'}`,
    );
  }
  return { loras, skippedKeys };
}

/** 本地 LoRA 默认四层挂载顺序：档案常驻打底 -> 画风快捷包 -> 素材库（人物/服饰/场景/道具） -> 单次额外叠加。 */
export const DEFAULT_COMFY_LORA_ORDER: readonly ComfyLoraLayer[] = ['profile', 'style', 'library', 'extra'];

/** 规范化 LoRA 分层顺序：去重并补齐缺失层级，缺省返回默认顺序。 */
export function normalizeComfyLoraOrder(raw?: ReadonlyArray<ComfyLoraLayer>): ComfyLoraLayer[] {
  const out: ComfyLoraLayer[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (DEFAULT_COMFY_LORA_ORDER.includes(item) && !out.includes(item)) {
        out.push(item);
      }
    }
  }
  for (const layer of DEFAULT_COMFY_LORA_ORDER) {
    if (!out.includes(layer)) out.push(layer);
  }
  return out;
}

/** 按目标架构（含 all 通配）从架构映射中收集所有匹配的 LoRA 与纯触发词条目（兼容单条对象与同架构多条 LoRA 串数组）。 */
function pickLoraBindingsForArch(
  lorasMap: Record<string, ComfyLoraItem | ComfyLoraItem[] | StudioLoraArchBinding> | undefined,
  arch: ComfyArchKind,
): ComfyLoraItem[] {
  if (!lorasMap || typeof lorasMap !== 'object') return [];
  const aliases: Record<ComfyArchKind, string[]> = {
    illustrious: ['illustrious', 'wai_illustrious', 'wai', 'sdxl'],
    anima: ['anima'],
    krea2: ['krea2', 'krea'],
    moss: ['moss', 'moss_image', 'moss-image'],
    qwen: ['qwen', 'qwen_image', 'qwen-image', 'qwen21'],
    custom: ['custom'],
  };
  const candidates = new Set([...(aliases[arch] ?? [arch]), 'all', '*']);
  const out: ComfyLoraItem[] = [];
  for (const [k, rawHit] of Object.entries(lorasMap)) {
    if (!candidates.has(k.trim().toLowerCase()) || !rawHit) continue;
    const list = normalizeStudioLoraBindings(rawHit as StudioLoraArchBinding);
    for (const hit of list) {
      if (!hit) continue;
      const file = String(hit.file ?? '').trim();
      const trigger = String(hit.trigger ?? '').trim();
      if (!file && !trigger) continue;
      out.push({ file, strength: hit.strength, trigger: trigger || undefined });
    }
  }
  return out;
}

/** 从素材库条目中按目标架构收集 LoRA 串；若多人人物卡当前架构未单独配置，则自动串联其成员角色卡的 LoRA。 */
function pickEntryBindingsForArch(
  entry: StudioLibraryEntry,
  arch: ComfyArchKind,
  library?: StudioLibrarySnapshot,
  notesOut?: string[],
): ComfyLoraItem[] {
  const direct = pickLoraBindingsForArch(entry.loras, arch);
  if (direct.length > 0 || entry.category !== 'characters' || !entry.memberCharacters?.length || !library) {
    return direct;
  }
  const members = resolveMemberCharacterEntries(library, entry);
  const chained: ComfyLoraItem[] = [];
  const usedNames: string[] = [];
  for (const member of members) {
    const hits = pickLoraBindingsForArch(member.loras, arch);
    if (hits.length > 0) {
      usedNames.push(member.name);
      chained.push(...hits);
    }
  }
  if (chained.length > 0 && notesOut) {
    notesOut.push(`多人人设「${entry.name}」未单独配置 ${arch} 架构 LoRA，已自动串接成员（${usedNames.join(' + ')}）的 LoRA`);
  }
  return chained;
}

/**
 * 本地 ComfyUI 专属拼词与 LoRA 联动：
 * - 不塞入云端长篇中文参考图纪律说明，避免干扰 SDXL / Anima / Krea2；
 * - 自动按架构收集人物/服饰/场景/道具绑定的 LoRA 与触发词，并叠加档案常驻 LoRA 与单次自由 LoRA；
 * - Qwen-Image 2.1（或开启参考图的自定义工作流）带参考图时自动生成 <image1> 对应说明。
 */
export function composeLocalDrawPrompt(input: ComposeLocalDrawInput): ComposeLocalDrawResult {
  const { library, presets, profile } = input;
  const arch = normalizeComfyArch(profile.comfyArch);
  const archPreset = COMFY_ARCH_PRESETS[arch];
  const missing: string[] = [];
  const keywords: Record<string, string> = {};

  const sitRaw = String(input.situation ?? '').trim();
  const sitPreset = findPresetItem(presets.situations, sitRaw);
  const exprRaw = String(input.expression ?? '').trim();
  const exprPreset = findPresetItem(presets.expressions, exprRaw);
  const poseRaw = String(input.pose ?? '').trim();
  const posePreset = findPresetItem(presets.poses, poseRaw);
  const shotRaw = String(input.shot ?? '').trim();
  const shotPreset = findPresetItem(presets.shots, shotRaw);
  const lightRaw = String(input.light ?? '').trim();
  const lightPreset = findPresetItem(presets.lights, lightRaw)
    ?? (sitPreset?.light ? findPresetItem(presets.lights, sitPreset.light) : null);

  const charEntries = resolveEntries(library, input.characters, 'characters', missing);
  const explicitScene = String(input.scene ?? '').trim();
  const sceneEntries = explicitScene
    ? resolveEntries(library, [explicitScene], 'scenes', missing)
    : sitPreset?.scene
      ? resolveEntries(library, [sitPreset.scene], 'scenes', [])
      : [];
  const propEntries = resolveEntries(library, input.props, 'props', missing);

  let outfitEntries = resolveEntries(library, input.outfits, 'outfits', missing);
  let outfitNote = '';
  const tryPickOutfit = (name: string | undefined, reason: string): boolean => {
    const q = String(name ?? '').trim();
    if (!q) return false;
    const hit = findStudioEntry(library, q, 'outfits');
    if (hit) {
      outfitEntries = [hit];
      outfitNote = `按${reason}自动选用「${hit.name}」`;
      return true;
    }
    outfitNote = `按${reason}参考文字穿搭「${q}」`;
    return true;
  };
  const hasExtraOutfitRef = (input.extraRefs ?? []).some((r) => r.purpose === 'outfit');
  if (outfitEntries.length === 0 && !input.disableAutoOutfit && !hasExtraOutfitRef) {
    const mainChar = charEntries[0];
    const mainScene = sceneEntries[0];
    void (
      tryPickOutfit(input.currentWardrobeOutfit, '衣柜此刻穿着')
      || (mainChar && sitPreset
        ? tryPickOutfit(mainChar.outfitByContext[sitPreset.name] ?? mainChar.outfitByContext[sitPreset.id], '人物情境穿搭')
        : false)
      || (mainChar && sitRaw ? tryPickOutfit(mainChar.outfitByContext[sitRaw], '人物情境穿搭') : false)
      || tryPickOutfit(sitPreset?.outfit, '情境默认')
      || tryPickOutfit(mainScene?.defaultOutfit, '场景默认')
      || tryPickOutfit(mainChar?.defaultOutfit, '人物默认')
    );
  }

  const allEntries: StudioLibraryEntry[] = [
    ...charEntries,
    ...outfitEntries,
    ...sceneEntries,
    ...propEntries,
  ].sort((a, b) => REF_PRIORITY[a.category] - REF_PRIORITY[b.category]);

  // 1. 按档案配置的四层顺序收集 LoRA 与触发词（默认：档案常驻 -> 画风快捷包 -> 素材库 -> 单次额外）
  const entryLoras: ComfyLoraItem[] = [];
  const entryStandaloneTriggers: string[] = [];
  const stylePreset = input.stylePreset ?? null;
  const styleBindings = stylePreset ? pickLoraBindingsForArch(stylePreset.loras, arch) : [];
  const styleLoras: ComfyLoraItem[] = [];
  const styleStandaloneTriggers: string[] = [];
  for (const hit of styleBindings) {
    if (hit.file) styleLoras.push(hit);
    else if (hit.trigger) styleStandaloneTriggers.push(hit.trigger);
  }
  const loraNotes: string[] = [];
  const charOverride = stylePreset?.charLoraStrengthOverride;
  let appliedCharOverride = false;

  for (const e of allEntries) {
    const hits = pickEntryBindingsForArch(e, arch, library, loraNotes);
    for (const hit of hits) {
      if (hit.file) {
        if (e.category === 'characters' && typeof charOverride === 'number' && Number.isFinite(charOverride)) {
          entryLoras.push({ ...hit, strength: charOverride });
          appliedCharOverride = true;
        } else {
          entryLoras.push(hit);
        }
      } else if (hit.trigger) {
        entryStandaloneTriggers.push(hit.trigger);
      }
    }
  }
  if (stylePreset) {
    keywords.style = stylePreset.name;
    if (appliedCharOverride && typeof charOverride === 'number') {
      loraNotes.push(`画风「${stylePreset.name}」已将角色 LoRA 权重微调为 ${charOverride}`);
    }
    if (styleBindings.length === 0 && !stylePreset.promptHint) {
      loraNotes.push(`画风「${stylePreset.name}」未绑定 ${arch} 架构 LoRA，已跳过`);
    }
  }
  const loraOrder = normalizeComfyLoraOrder(profile.comfyLoraOrder);
  const weightPreset = input.loraWeightPreset ?? null;
  if (weightPreset) keywords.loraWeightPreset = weightPreset.name;
  const { loras: profileLoras, skippedKeys: skippedLoraKeys } = applyComfyLoraWeightPreset(
    profile.comfyDefaultLoras,
    weightPreset,
    loraNotes,
  );
  const layerLoras: Record<ComfyLoraLayer, ComfyLoraItem[]> = {
    profile: profileLoras,
    style: styleLoras,
    library: entryLoras,
    extra: input.extraLoras ?? [],
  };
  const layerStandaloneTriggers: Record<ComfyLoraLayer, string[]> = {
    profile: [],
    style: styleStandaloneTriggers,
    library: entryStandaloneTriggers,
    extra: [],
  };
  const loras = mergeComfyLoras(
    loraOrder.map((layer) => layerLoras[layer]),
    arch,
    loraNotes,
  );
  const activeLoraFiles = new Set(loras.map((l) => comfyLoraKey(l.file)));
  const orderedTriggerGroups: Array<string | undefined> = [];
  for (const layer of loraOrder) {
    for (const item of layerLoras[layer]) {
      const file = String(item?.file ?? '').trim();
      if (file && activeLoraFiles.has(comfyLoraKey(file)) && item.trigger) {
        orderedTriggerGroups.push(item.trigger);
      }
    }
    for (const trig of layerStandaloneTriggers[layer]) {
      orderedTriggerGroups.push(trig);
    }
  }
  const triggers = mergeTriggerWords(...orderedTriggerGroups);
  const promptMode: ComfyPromptMode = profile.comfyPromptMode ?? archPreset.defaultPromptMode;
  const promptGuide = (profile.comfyPromptGuide || '').trim() || archPreset.defaultPromptGuide;

  // 2. 收集参考图（对 Qwen-Image 2.1 或显式开启 comfyUseRefs 的自定义工作流生效；多人卡无自带合影图时兜底成员参考图）
  const visualEntries = expandVisualEntries(allEntries, library);
  const allowRefs = profile.comfyUseRefs ?? archPreset.supportsRefImages;
  const noImage = allowRefs
    ? visualEntries
        .filter((e) => e.images.length === 0 && !(e.category === 'characters' && e.memberCharacters?.length))
        .map((e) => e.name)
    : [];
  const cap = allowRefs ? Math.max(0, Math.min(10, Math.round(input.maxRefs || 4))) : 0;
  const hasInitImage = input.hasInitImage === true;
  const imageIndexOffset = hasInitImage ? 1 : 0;
  const corePrompt = input.prompt.trim();
  const chinese = hasCjk(corePrompt);
  const refs: StudioRefPlan[] = [];
  const seenLocalRefPaths = new Set<string>();
  if (cap > 0) {
    for (const entry of visualEntries) {
      if (refs.length >= cap) break;
      if (entry.images.length === 0) continue;
      const fullPath = resolveStudioImagePath(input.dataDir, entry.category, entry.id);
      if (!fullPath) continue;
      seenLocalRefPaths.add(fullPath);
      const title = chinese ? CATEGORY_NOTE_LABEL[entry.category] : QWEN_CATEGORY_TITLE[entry.category];
      refs.push({
        path: fullPath,
        category: entry.category,
        entryId: entry.id,
        name: entry.name,
        note: `<image${refs.length + 1 + imageIndexOffset}>: ${title}${qwenRefLabel(entry.name)}`,
      });
    }
    for (const ex of input.extraRefs ?? []) {
      if (refs.length >= cap) break;
      if (ex.path && seenLocalRefPaths.has(ex.path)) continue;
      if (ex.path) seenLocalRefPaths.add(ex.path);
      const title = chinese ? EXTRA_REF_PURPOSE_CLOUD_ROLE[ex.purpose].title : QWEN_REF_TITLE[ex.purpose];
      const userDesc = ex.note?.trim();
      refs.push({
        path: ex.path,
        category: ex.sourceKind,
        entryId: ex.entryId,
        name: ex.label,
        purpose: ex.purpose,
        userDesc,
        note: `<image${refs.length + 1 + imageIndexOffset}>: ${title}${qwenRefLabel(ex.label)}${userDesc ? ` (${userDesc})` : ''}`,
      });
    }
  }

  // 3. 拼装本地正向提示词（默认：档案前缀 + 触发词 + 核心画面 + 词表 + 档案后缀 + 可选素材描述 + 参考图映射）
  const parts: string[] = [];
  const promptOrder: ComfyPromptOrder = profile.comfyPromptOrder === 'trigger_first' ? 'trigger_first' : 'prefix_first';
  const prefix = String(profile.comfyPositivePrefix ?? '').trim();
  const triggerText = triggers.length > 0 ? triggers.join(', ') : '';
  if (promptOrder === 'trigger_first') {
    if (triggerText) parts.push(triggerText);
    if (prefix) parts.push(prefix);
  } else {
    if (prefix) parts.push(prefix);
    if (triggerText) parts.push(triggerText);
  }

  parts.push(corePrompt);

  // 自由直写模式下，若正文已是纯英文（不含中文），仅把中文词表记入相册标签，不硬拼进英文提示词以免中英混杂
  const skipChinesePresetText = promptMode === 'direct' && Boolean(corePrompt) && !chinese;
  const pushKeyword = (key: string, label: string, text: string) => {
    keywords[key] = label;
    if (skipChinesePresetText && hasCjk(text)) return;
    parts.push(text);
  };

  if (sitPreset) {
    pushKeyword('situation', sitPreset.name, sitPreset.desc || sitPreset.name);
  } else if (sitRaw) {
    pushKeyword('situation', sitRaw, sitRaw);
  }
  if (exprPreset) {
    pushKeyword('expression', exprPreset.name, exprPreset.text || exprPreset.name);
  } else if (exprRaw) {
    pushKeyword('expression', exprRaw, exprRaw);
  }
  if (posePreset) {
    pushKeyword('pose', posePreset.name, posePreset.text || posePreset.name);
  } else if (poseRaw) {
    pushKeyword('pose', poseRaw, poseRaw);
  }
  if (shotPreset) {
    pushKeyword('shot', shotPreset.name, shotPreset.text || shotPreset.name);
  } else if (shotRaw) {
    pushKeyword('shot', shotRaw, shotRaw);
  }
  if (lightPreset) {
    pushKeyword('light', lightPreset.name, lightPreset.text || lightPreset.name);
  } else if (lightRaw) {
    pushKeyword('light', lightRaw, lightRaw);
  }
  if (stylePreset && styleBindings.length === 0 && stylePreset.promptHint?.trim()) {
    pushKeyword('style', stylePreset.name, stylePreset.promptHint.trim());
  }

  const suffix = String(profile.comfyPositiveSuffix ?? '').trim();
  if (suffix) parts.push(suffix);

  const useRefs = refs.length > 0 && (arch === 'qwen' || profile.comfyUseRefs === true);
  if (promptMode === 'append_desc') {
    const characterRefs = useRefs ? refs.filter((r) => r.category === 'characters') : [];
    const changeOutfit = outfitEntries.length > 0 || refs.some((r) => r.purpose === 'outfit');
    const descParts = allEntries
      .filter((e) => {
        if (e.category !== 'characters' || characterRefs.length === 0) return true;
        if (changeOutfit) return false;
        return !characterRefs.some((r) => r.entryId === e.id);
      })
      .map((e) => e.desc.trim())
      .filter(Boolean);
    if (descParts.length > 0) parts.push(descParts.join(', '));
  }

  const mapping = useRefs ? buildQwenReferenceMappingLine(refs, hasInitImage, corePrompt) : '';

  const baseNeg = String(profile.comfyNegative ?? archPreset.defaultNegative).trim();
  const extraNeg = String(input.negative ?? '').trim();
  const negative = [baseNeg, extraNeg].filter(Boolean).join(', ');

  return {
    arch,
    promptMode,
    promptGuide,
    triggers,
    prompt: [parts.filter(Boolean).join(', '), mapping].filter(Boolean).join('\n'),
    negative,
    loras,
    loraNotes,
    ...(weightPreset ? { loraWeightPreset: weightPreset.name } : {}),
    skippedLoraKeys,
    refs,
    usedCharacters: charEntries.map((c) => c.name),
    usedOutfits: outfitEntries.map((o) => o.name),
    usedScene: sceneEntries[0]?.name ?? explicitScene,
    usedProps: propEntries.map((p) => p.name),
    keywords,
    outfitNote,
    missing,
    noImage,
  };
}
