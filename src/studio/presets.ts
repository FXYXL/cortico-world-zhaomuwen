/**
 * 生图关键词词表（情境 / 神态 / 动作 / 镜头 / 光线）。
 * 持久化于 <dataDir>/studio/imggen-presets.json，首次访问写入默认词表，支持自由增删改与一键恢复默认。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeJsonAtomic } from '../store.ts';
import { cleanPromptText } from './prompt-text.ts';
import { studioRootDir } from './library.ts';
import {
  PRESET_GROUPS,
  type PresetGroup,
  type StudioPresetItem,
  type StudioPresets,
} from './imggen-types.ts';

const PRESETS_FILE = 'imggen-presets.json';

export function studioPresetsPath(dataDir: string): string {
  return join(studioRootDir(dataDir), PRESETS_FILE);
}

export function defaultStudioPresets(): StudioPresets {
  return {
    situations: [
      { id: 'home', name: '在家休息', scene: '卧室', outfit: '', light: '午后暖阳', desc: '放松慵懒的居家氛围，周围有生活感的小物件', aliases: ['宅家', '休息'] },
      { id: 'sleep', name: '睡前', scene: '卧室', outfit: '睡衣', light: '夜晚台灯', desc: '洗漱完准备休息的安静时刻，被子和枕头柔软蓬松', aliases: ['准备睡觉'] },
      { id: 'wake', name: '刚睡醒', scene: '卧室', outfit: '睡衣', light: '清晨柔光', desc: '头发略微蓬松凌乱，眼神带着一点刚醒的迷糊感', aliases: ['起床'] },
      { id: 'work', name: '工作学习', scene: '书桌', outfit: '', light: '室内白光', desc: '桌面摊着书本、电脑或笔记，安静专注的日常氛围', aliases: ['学习', '办公'] },
      { id: 'outing', name: '外出游玩', scene: '街道', outfit: '', light: '阴天柔光', desc: '户外街景或游玩景点，有自然空气感与路人背景虚化', aliases: ['外出', '出门', '逛街'] },
      { id: 'dining', name: '享受美食', scene: '餐桌', outfit: '', light: '室内暖光', desc: '面前摆着刚端上桌的精致食物或甜点饮品，氛围温馨治愈', aliases: ['吃饭', '下午茶'] },
      { id: 'rain', name: '雨天窗边', scene: '窗边', outfit: '', light: '阴天柔光', desc: '窗外细雨绵绵，玻璃上挂着水珠，室内安静温暖', aliases: ['下雨'] },
      { id: 'night', name: '深夜陪伴', scene: '卧室', outfit: '', light: '霓虹夜色', desc: '屋里只留柔和微光，屏幕与夜色交织出私密安静的氛围', aliases: ['半夜', '深夜'] },
    ],
    expressions: [
      { id: 'happy', name: '开心', text: '眼睛弯成月牙，嘴角明显上扬，整张脸都明亮起来' },
      { id: 'shy', name: '害羞', text: '脸颊微微泛红，眼神轻飘、略微低头，带着不好意思的笑' },
      { id: 'sleepy', name: '困倦', text: '眼皮半垂，眼角带一点柔光湿意，神情懒洋洋的' },
      { id: 'wronged', name: '委屈', text: '眉头轻蹙，下唇微抿，眼神可怜巴巴地看着镜头' },
      { id: 'proud', name: '得意', text: '下巴微抬，眼睛半眯，嘴角挑起一点小得意的弧度' },
      { id: 'surprised', name: '惊讶', text: '眼睛睁大，眉毛微扬，嘴巴轻轻张开' },
      { id: 'calm', name: '平静', text: '表情自然放松，眼神柔和沉静' },
      { id: 'playful', name: '调皮', text: '眨着一只眼，露出古灵精怪的小猫式坏笑' },
      { id: 'puzzled', name: '疑惑', text: '微微歪着头，眼神里带着一点好奇与不解' },
    ],
    poses: [
      { id: 'hug-knees', name: '抱膝坐', text: '抱着膝盖坐着，身体自然微微蜷起' },
      { id: 'lying', name: '趴着', text: '趴在床边或沙发上，双腿在身后轻轻翘起' },
      { id: 'chin', name: '托腮', text: '单手托着脸颊，手肘支在桌面上看向镜头' },
      { id: 'stretch', name: '伸懒腰', text: '双手舒展举起伸了个大大的懒腰，姿态轻盈放松' },
      { id: 'look-back', name: '回头看', text: '微微侧过身，转头回眸看向镜头，发丝随动作轻扬' },
      { id: 'peace', name: '比耶', text: '抬手在脸颊旁比了个俏皮的剪刀手' },
      { id: 'hold-drink', name: '捧杯', text: '双手轻轻捧着一杯热饮或甜品，姿态惬意' },
      { id: 'lean', name: '倚靠', text: '轻松倚靠在窗边或栏杆旁，一手自然垂放' },
    ],
    shots: [
      { id: 'selfie', name: '自拍', text: '手机自拍视角：一只手臂伸向镜头举着手机（手机在画面外），轻微俯拍近距离感' },
      { id: 'closeup', name: '近景', text: '近景构图，胸部以上特写，背景自然浅景深虚化' },
      { id: 'half', name: '半身', text: '半身构图，腰部以上，清晰呈现服装细节与手部动作' },
      { id: 'full', name: '全身', text: '全身构图，从头到脚完整入画，留出适当环境空间' },
      { id: 'high', name: '俯视', text: '柔和俯拍视角，从略高角度往下看，带出地面或桌面细节' },
      { id: 'pov', name: '第一人称', text: '第一人称对面视角，像坐在对面抬头看她，眼神直视镜头' },
      { id: 'profile', name: '侧脸特写', text: '侧脸光影特写，突出轮廓线与发丝层次，背景大面积留白' },
    ],
    lights: [
      { id: 'afternoon', name: '午后暖阳', text: '午后温暖的阳光斜照进来，洒下柔和光斑，整体通透暖调' },
      { id: 'lamp', name: '夜晚台灯', text: '一盏暖黄台灯照亮局部，四周渐暗，阴影柔软有层次' },
      { id: 'dusk', name: '黄昏逆光', text: '黄昏落日逆光给发丝和肩膀勾出金色轮廓边，色调偏暖橙粉紫' },
      { id: 'morning', name: '清晨柔光', text: '清晨干净清透的微冷柔光，空气感十足，阴影轻淡' },
      { id: 'overcast', name: '阴天柔光', text: '阴天均匀的漫射自然光，无生硬阴影，色彩柔和高级' },
      { id: 'neon', name: '霓虹夜色', text: '城市夜景或房间氛围灯，青蓝与粉紫交错的冷暖光影' },
      { id: 'indoor', name: '室内白光', text: '明亮均匀的室内自然光线，色彩还原真实干净' },
      { id: 'warm-indoor', name: '室内暖光', text: '温馨柔和的餐厅或居家暖色吊灯光线，氛围亲切' },
    ],
  };
}

function cleanStr(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function normalizeGroup(raw: unknown, fallback: StudioPresetItem[]): StudioPresetItem[] {
  if (!Array.isArray(raw)) return fallback;
  const out: StudioPresetItem[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, 200)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = cleanStr(obj.name, 80);
    if (!name) continue;
    let id = cleanStr(obj.id, 32).replace(/[^\w-]/g, '') || name;
    while (seen.has(id)) id = `${id}_1`;
    seen.add(id);
    const aliases = Array.isArray(obj.aliases)
      ? obj.aliases.map((a) => cleanStr(a, 64)).filter(Boolean)
      : typeof obj.aliases === 'string'
        ? obj.aliases.split(/[,，、\s]+/).map((a) => cleanStr(a, 64)).filter(Boolean)
        : [];
    out.push({
      id,
      name,
      ...(cleanPromptText(obj.text) ? { text: cleanPromptText(obj.text) } : {}),
      ...(cleanStr(obj.scene, 120) ? { scene: cleanStr(obj.scene, 120) } : {}),
      ...(cleanStr(obj.outfit, 120) ? { outfit: cleanStr(obj.outfit, 120) } : {}),
      ...(cleanStr(obj.light, 120) ? { light: cleanStr(obj.light, 120) } : {}),
      ...(cleanPromptText(obj.desc) ? { desc: cleanPromptText(obj.desc) } : {}),
      ...(aliases.length ? { aliases } : {}),
    });
  }
  return out;
}

export function readStudioPresets(dataDir: string): StudioPresets {
  const file = studioPresetsPath(dataDir);
  const fallback = defaultStudioPresets();
  if (!existsSync(file)) {
    try {
      writeJsonAtomic(file, fallback);
    } catch {
      // 忽略首次落盘失败
    }
    return fallback;
  }
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    const out = { ...fallback } as StudioPresets;
    for (const g of PRESET_GROUPS) {
      out[g] = normalizeGroup(raw?.[g], fallback[g]);
    }
    return out;
  } catch {
    return fallback;
  }
}

export function writeStudioPresets(dataDir: string, next: Partial<StudioPresets>): StudioPresets {
  const fallback = defaultStudioPresets();
  const normalized = { ...fallback } as StudioPresets;
  for (const g of PRESET_GROUPS) {
    normalized[g] = normalizeGroup(next?.[g], fallback[g]);
  }
  writeJsonAtomic(studioPresetsPath(dataDir), normalized);
  return normalized;
}

function normKey(s: string): string {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[\s_\-·・]/g, '');
}

export function findPresetItem(list: readonly StudioPresetItem[], query?: string): StudioPresetItem | null {
  const q = normKey(query ?? '');
  if (!q) return null;
  return (
    list.find((p) => normKey(p.name) === q)
    ?? list.find((p) => normKey(p.id) === q)
    ?? list.find((p) => (p.aliases ?? []).some((a) => normKey(a) === q))
    ?? null
  );
}

/** 精简关键词清单文本，供 companion_draw(action="keywords") 按需查询。 */
export function formatPresetsSummary(presets: StudioPresets): string {
  const names = (g: PresetGroup) => presets[g].map((p) => p.name).join('、') || '（空）';
  return [
    '【生图关键词词表（填名字自动展开描写，也可直接写自定义词）】',
    `- 情境 situation：${names('situations')}`,
    `- 神态 expression：${names('expressions')}`,
    `- 动作 pose：${names('poses')}`,
    `- 镜头 shot：${names('shots')}`,
    `- 光线 light：${names('lights')}（留空时沿用情境默认光线）`,
  ].join('\n');
}
