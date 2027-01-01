import type { FigureVocabLookup } from './neighborhood/figure-vocab.ts';
import { plain } from './neighborhood/public-text.ts';
import type { PublicMood, PublicSpeechSegment } from './neighborhood/shared-types.ts';

export type SpeechMoodSegment = PublicSpeechSegment;
export type SpeechBubble = { text: string; segments?: SpeechMoodSegment[] };
export type SpeechRow = { text?: unknown; meta?: { beats?: unknown } };

const moods = new Map<string, PublicMood>();
const moodEntries: Array<[PublicMood, string[]]> = [
  ['happy', ['笑', '开心', '高兴', '微笑', '大笑', '偷笑', '喜悦', '兴奋', '得意', '神气', '开怀', '骄傲', '眨眼', '愉快', '欢喜', 'happy', 'smile', 'joy', 'laugh', 'grin', 'excited', 'wink', 'smug', 'proud', 'cheerful', 'delighted']],
  ['shy', ['害羞', '脸红', '羞涩', '羞', '不好意思', '腼腆', '娇羞', '傲娇', '慌张', '窘迫', 'shy', 'blush', 'embarrassed', 'bashful', 'flustered', 'tsundere']],
  ['surprised', ['惊讶', '惊', '震惊', '吃惊', '意外', '呆住', '愣住', '星星眼', '惊奇', 'surprised', 'surprise', 'shocked', 'shock', 'amazed', 'astonished', 'wow', 'starry']],
  ['thinking', ['思考', '疑惑', '困惑', '疑问', '琢磨', '沉思', '托腮', '好奇', '发呆', 'thinking', 'think', 'confused', 'curious', 'wonder', 'ponder', 'hmm']],
  ['sad', ['委屈', '难过', '哭', '哭哭', '伤心', '悲伤', '沮丧', '失落', '泪', '撇嘴', '鼓嘴', '嘟嘴', '生气', '恼火', '无奈', '叹气', 'sad', 'cry', 'tear', 'tears', 'upset', 'pout', 'angry', 'annoyed', 'sigh', 'gloom']],
  ['love', ['喜欢', '爱心', '心动', '比心', '宠溺', '温柔', '期待', '贴贴', '撒娇', 'love', 'heart', 'affection', 'adore', 'fond', 'sweet', 'cozy']],
];
for (const [id, names] of moodEntries) {
  for (const name of names) moods.set(name, id);
}

const neutralMoods = new Set(['neutral', 'default', 'normal', 'calm', 'idle', 'none', 'reset', 'clear', '平静', '平常', '默认', '普通', '无', '恢复']);
const englishMoodLabels = new Map([
  ['pout', '嘟嘴'], ['smug', '得意'], ['flustered', '慌张'], ['excited', '开怀笑'], ['angry', '生气'],
  ['annoyed', '恼火'], ['cry', '哭哭'], ['tear', '哭哭'], ['tears', '哭哭'], ['blush', '脸红'],
  ['wink', '眨眼'], ['sigh', '叹气'], ['curious', '好奇'], ['confused', '困惑'], ['starry', '星星眼'],
  ['proud', '骄傲'], ['tsundere', '傲娇'],
]);

function cleanMood(value: unknown) {
  return typeof value === 'string' ? value.replace(/^[\s(（【\[]+|[\s)）】\]]+$/gu, '') : '';
}

// 配色先精确匹配，再按关键词匹配，原装名称不受六类词表限制。
function resolvePublicMood(normalized: string[]): PublicMood | undefined {
  for (const token of normalized) {
    const exact = moods.get(token);
    if (exact) return exact;
  }
  for (const token of normalized) {
    for (const [id, names] of moodEntries) {
      if (names.some(name => name.length >= 2 ? token.includes(name) : token === name)) return id;
    }
  }
  return undefined;
}

type MoodInfo = Pick<PublicSpeechSegment, 'mood' | 'moodLabel'>;

const MAX_MOOD_LABEL_LEN = 24;

function resolvePublicMoodInfo(raw: unknown): MoodInfo | undefined {
  const fields = typeof raw === 'string' ? { zh: raw }
    : raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : undefined;
  if (!fields) return;
  const labels = [fields.zh, fields.label, fields.name].map(cleanMood);
  const tokens = [cleanMood(fields.id), cleanMood(fields.en), ...labels].map(s => s.toLowerCase());
  if (!tokens.some(Boolean)) return;
  // 显式中性动作清空前一段顺延的表情，缺省表情则沿用它。
  if (tokens.some(token => neutralMoods.has(token))) return {};
  const mood = resolvePublicMood(Object.values(fields).map(value => cleanMood(value).toLowerCase()));
  const label = labels.find(s => /\p{Script=Han}/u.test(s))
    ?? tokens.map(token => englishMoodLabels.get(token)).find(Boolean);
  const info: MoodInfo = mood ? { mood } : {};
  if (label) {
    try {
      info.moodLabel = plain(label, MAX_MOOD_LABEL_LEN);
    } catch {
      // 不公开不合规的表情名，保留已识别的配色和正文。
    }
  }
  return info;
}

export interface SpeechCaptureOptions {
  petSayScripts?: readonly string[];
  figureVocab?: FigureVocabLookup;
}

type ScriptChunk = { tags: string[]; text: string };
type ScriptCueRow = { chunks: ScriptChunk[]; normText: string; used: boolean };

function normalizeBeatText(text: string): string {
  return text.replace(/【[^】]*】/g, '').replace(/<[^>]*>/g, '').replace(/\s+/g, '').trim();
}

function splitCueTags(raw: string): string[] {
  return raw
    .split(/[,，+＋、;；/]+/u)
    .map(s => cleanMood(s))
    .filter(Boolean);
}

// 拆解单条气泡内的 <expr, motion> 句中切态，确保绝不生成无正文的空气泡段。
function parseInlineChunks(body: string, initialTags: string[]): ScriptChunk[] {
  const chunks: ScriptChunk[] = [];
  let currentTags = [...initialTags];
  let cursor = 0;
  const inlineTagRe = /<([^>]+)>/g;
  let match: RegExpExecArray | null;
  while ((match = inlineTagRe.exec(body)) !== null) {
    const before = body.slice(cursor, match.index);
    const nextTags = splitCueTags(match[1]);
    if (before.trim()) {
      chunks.push({ tags: currentTags, text: before });
      currentTags = nextTags;
    } else if (nextTags.length) {
      currentTags = [...currentTags, ...nextTags];
    }
    cursor = match.index + match[0].length;
  }
  const tail = body.slice(cursor);
  if (tail.trim()) chunks.push({ tags: currentTags, text: tail });
  return chunks;
}

// 从本轮 pet_say 原始 script 提取每段【标签】与句中 <标签> 切分结构，仅用于补齐被宿主省略的动作/表情标签。
function extractScriptCues(scripts?: readonly string[]): ScriptCueRow[] {
  if (!scripts?.length) return [];
  const rows: ScriptCueRow[] = [];
  for (const script of scripts) {
    let pendingTags: string[] = [];
    if (typeof script !== 'string' || !script.trim()) continue;
    const rawLines = script.split(/\r?\n+/);
    for (const rawLine of rawLines) {
      const pieces = rawLine.split(/(?=【[^】]+】)/).filter(Boolean);
      for (const piece of pieces.length ? pieces : [rawLine]) {
        let rest = piece.trim();
        const ownTags: string[] = [];
        while (rest.startsWith('【')) {
          const close = rest.indexOf('】');
          if (close <= 1) break;
          ownTags.push(...splitCueTags(rest.slice(1, close)));
          rest = rest.slice(close + 1).trim();
        }
        const normText = normalizeBeatText(rest);
        if (!normText) {
          pendingTags.push(...ownTags);
          continue;
        }
        const startTags = [...pendingTags, ...ownTags];
        pendingTags = [];
        const chunks = parseInlineChunks(rest, startTags);
        if (chunks.length) rows.push({ chunks, normText, used: false });
      }
    }
  }
  return rows;
}

function matchScriptRow(rows: ScriptCueRow[], text: string): ScriptCueRow | undefined {
  if (!rows.length) return undefined;
  const target = normalizeBeatText(text);
  if (!target) return undefined;
  const exact = rows.find(r => !r.used && r.normText === target);
  if (exact) {
    exact.used = true;
    return exact;
  }
  // 有些宿主已经按行内标签拆开正文，逐段匹配时为下一条保留剩余标签。
  for (const row of rows) {
    if (row.used || row.chunks.length < 2 || !row.normText.startsWith(target)) continue;
    let prefix = '';
    for (let i = 0; i < row.chunks.length - 1; i++) {
      prefix += normalizeBeatText(row.chunks[i].text);
      if (prefix !== target) continue;
      row.normText = row.normText.slice(target.length);
      return { chunks: row.chunks.splice(0, i + 1), normText: target, used: true };
    }
  }
  const fuzzy = rows.find(r => !r.used && r.normText && (r.normText.includes(target) || target.includes(r.normText)));
  if (fuzzy) {
    fuzzy.used = true;
    return fuzzy;
  }
  return undefined;
}

// 严格按宿主已落库正文逐字切片，仅在拼接后与原文完全一致时按句中 <...> 拆成多段，杜绝混入未落库内容。
function sliceBeatByChunks(beatText: string, chunks: readonly ScriptChunk[]): Array<{ text: string; tags: string[] }> | undefined {
  if (chunks.length <= 1) return undefined;
  const out: Array<{ text: string; tags: string[] }> = [];
  let pos = 0;
  for (const chunk of chunks) {
    const clean = chunk.text.trim();
    if (!clean) return undefined;
    while (pos < beatText.length && /\s/.test(beatText[pos])) pos++;
    if (!beatText.startsWith(clean, pos)) return undefined;
    out.push({ text: beatText.slice(pos, pos + clean.length), tags: chunk.tags });
    pos += clean.length;
  }
  if (beatText.slice(pos).trim()) return undefined;
  return out;
}

function resolveMoodFromScriptTags(
  tags: readonly string[] | undefined,
  figureVocab?: FigureVocabLookup,
  hostMood?: MoodInfo,
): MoodInfo | undefined {
  // 显式中性状态直接保持清空，不再叠加 script 标签。
  if (hostMood && !hostMood.mood && !hostMood.moodLabel) return hostMood;
  if (!tags?.length) return hostMood;
  let mood: PublicMood | undefined = hostMood?.mood;
  const labels: string[] = [];
  const pushLabel = (label?: string) => {
    if (!label) return;
    if (!labels.includes(label)) labels.push(label);
  };
  pushLabel(hostMood?.moodLabel);
  for (const rawTag of tags) {
    const clean = cleanMood(rawTag);
    if (!clean || neutralMoods.has(clean.toLowerCase())) continue;
    const entry = figureVocab?.(clean);
    const info = entry
      ? resolvePublicMoodInfo({ id: entry.id ?? clean, zh: entry.zh })
      : resolvePublicMoodInfo(clean);
    if (!info || (!info.mood && !info.moodLabel)) continue;
    if (!mood && info.mood) mood = info.mood;
    pushLabel(info.moodLabel);
  }
  let moodLabel: string | undefined;
  // 按协议长度预算尽可能保留同一括号内的全部合法标签（支持 3 个及以上叠加组合），不腰斩单个标签。
  for (const label of labels) {
    const candidate = moodLabel ? `${moodLabel}·${label}` : label;
    try {
      moodLabel = plain(candidate, MAX_MOOD_LABEL_LEN);
    } catch {
      if (!moodLabel) continue;
      break;
    }
  }
  moodLabel ??= hostMood?.moodLabel;
  const result: MoodInfo = { ...(mood ? { mood } : {}), ...(moodLabel ? { moodLabel } : {}) };
  return result.mood || result.moodLabel ? result : hostMood;
}

/** 只使用宿主已落库的正文，原始脚本仅为相符的文字补齐形象标签。 */
export function parseSpeechBubbles(rows: readonly SpeechRow[], options?: SpeechCaptureOptions): SpeechBubble[] {
  const scriptRows = extractScriptCues(options?.petSayScripts);
  const bubbles: SpeechBubble[] = [];
  let carryMood: MoodInfo | undefined;
  for (const row of rows) {
    const parts: SpeechMoodSegment[] = [];
    const texts: string[] = [];
    const beats = row.meta?.beats;
    for (const beat of Array.isArray(beats) ? beats : beats === undefined ? [{ text: row.text }] : []) {
      const beatMood = resolvePublicMoodInfo(beat?.mood);
      if (typeof beat?.text !== 'string' || !beat.text.trim()) {
        // 无文字的纯表情动作段将情绪顺延给紧随其后的首段气泡文字。
        if (beatMood) carryMood = beatMood;
        continue;
      }
      const text = beat.text.trim();
      texts.push(text);
      const baseMood = beatMood ?? carryMood;
      carryMood = undefined;
      const matched = matchScriptRow(scriptRows, text);
      const sliced = matched ? sliceBeatByChunks(text, matched.chunks) : undefined;
      if (sliced?.length) {
        sliced.forEach((slice, idx) => {
          const merged = resolveMoodFromScriptTags(slice.tags, options?.figureVocab, idx === 0 ? baseMood : undefined);
          parts.push({ text: slice.text, ...merged });
        });
      } else {
        const merged = resolveMoodFromScriptTags(matched?.chunks[0]?.tags, options?.figureVocab, baseMood);
        parts.push({ text, ...merged });
      }
    }
    if (parts.length) bubbles.push({ text: texts.join(' '), segments: parts });
  }
  return bubbles;
}

/** 单宠活动沿用工具回执兜底，避免同一气泡以带标签的原始脚本再记一次。 */
export function activitySpeech(rows: readonly SpeechRow[], tools: string[], direct: string, options: SpeechCaptureOptions) {
  const bubbles = parseSpeechBubbles(rows, options);
  const captured = bubbles.map(b => normalizeBeatText(b.text));
  for (const tool of tools) {
    if (!options.petSayScripts?.includes(tool)) {
      bubbles.push({ text: tool });
      continue;
    }
    const cues = extractScriptCues([tool]);
    const toolNorm = cues.map(c => c.normText).join('');
    if (!toolNorm || captured.includes(toolNorm)) continue;
    const parts: SpeechMoodSegment[] = [];
    const texts: string[] = [];
    for (const cue of cues) {
      if (captured.includes(cue.normText) || (cue.chunks.length > 1
        && cue.chunks.every(chunk => captured.includes(normalizeBeatText(chunk.text))))) continue;
      for (const chunk of cue.chunks) {
        const text = chunk.text.trim();
        if (!text) continue;
        parts.push({ text, ...resolveMoodFromScriptTags(chunk.tags, options.figureVocab) });
      }
      const lineText = cue.chunks.map(chunk => chunk.text.trim()).filter(Boolean).join('');
      if (lineText) texts.push(lineText);
    }
    if (parts.length) {
      const hasMood = parts.some(p => p.mood || p.moodLabel);
      bubbles.push({ text: texts.join(' '), ...(hasMood ? { segments: parts } : {}) });
    }
  }
  if (direct) bubbles.push({ text: direct });
  return bubbles;
}

export function cleanActivitySpeech(speech: readonly (string | SpeechBubble)[], max = Infinity): SpeechBubble[] {
  return speech.map(item => {
    const raw = typeof item === 'string' ? item : item.text;
    const text = raw.replace(/【[^】]*】/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
    const segments = typeof item === 'string' || raw.length > max ? undefined : item.segments;
    return segments?.length ? { text, segments } : { text };
  }).filter(item => item.text);
}
