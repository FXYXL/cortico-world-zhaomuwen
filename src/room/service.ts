/**
 * 内置 2D 小房间业务引擎：
 * - 实时融合本地时间、天气、24h 日程/roomPose、衣柜穿搭、手记、相册与待办，输出 RoomSnapshot 与 RoomNowPreview；
 * - 提供角色主动工具 companion_room（查看房间、切换角落、留纸条、开关灯、换墙上挂画）与环境简报。
 */
import type { LifePlanItem } from '../life/types.ts';
import type { JournalEntry } from '../store.ts';
import {
  findGalleryRecord,
  readGalleryImageDataUrl,
  readGalleryRecords,
} from '../studio/imggen-store.ts';
import {
  readStudioChibiDataUrl,
  scanStudioLibrary,
} from '../studio/library.ts';
import type { StudioChibiPose } from '../studio/types.ts';
import { readWardrobeState } from '../studio/wardrobe.ts';
import { localDate, localParts } from '../time.ts';
import { weatherText, type WeatherSnapshot } from '../weather.ts';
import {
  addRoomNote,
  readBuiltinPresetSpriteDataUrl,
  readRoomAssetDataUrl,
  readRoomState,
  updateRoomState,
} from './store.ts';
import type {
  RoomNowPreview,
  RoomSnapshot,
  RoomSpot,
  RoomState,
  RoomTimePhase,
  RoomWeatherKind,
} from './types.ts';

const MANUAL_SPOT_TTL_MS = 4 * 3_600_000;

export const ROOM_SPOT_LABELS: Record<RoomSpot, string> = {
  desk: '书桌前',
  bed: '软床上',
  sofa: '懒人沙发上',
  window: '落地窗边',
  away: '出门在外',
};

export function resolveTimePhase(hour: number): RoomTimePhase {
  if (hour >= 6 && hour < 10) return 'morning';
  if (hour >= 10 && hour < 17) return 'day';
  if (hour >= 17 && hour < 20) return 'dusk';
  return 'night';
}

export function resolveWeatherKind(weather: WeatherSnapshot | null | undefined): {
  kind: RoomWeatherKind;
  text: string;
  temp?: number;
  city?: string;
} {
  if (!weather) return { kind: 'clear', text: '晴朗微风' };
  const rawCode = (weather as { weatherCode?: unknown; code?: unknown }).weatherCode
    ?? (weather as { code?: unknown }).code;
  const code = Number(rawCode);
  if (!Number.isFinite(code)) {
    return { kind: 'clear', text: '晴朗微风', city: weather.city || undefined };
  }
  const text = weatherText(code) || '晴';
  let kind: RoomWeatherKind = 'clear';
  if (code >= 71 && code <= 86) kind = 'snow';
  else if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) kind = 'rain';
  else if (code >= 2 && code <= 48) kind = 'cloudy';
  const rawTemp = (weather as { temperature?: unknown; temp?: unknown }).temperature
    ?? (weather as { temp?: unknown }).temp;
  const numTemp = Number(rawTemp);
  return {
    kind,
    text,
    temp: Number.isFinite(numTemp) ? Math.round(numTemp) : undefined,
    city: weather.city || undefined,
  };
}

/** 将日程项 / roomPose / 活动名称映射为房间角落与 Q 版姿态。 */
export function inferRoomPresence(input: {
  state: RoomState;
  sleeping: boolean;
  activity: string;
  location: string;
  currentSegment?: LifePlanItem | null;
  nowMs?: number;
}): RoomSnapshot['presence'] {
  const nowMs = input.nowMs ?? Date.now();
  const ch = input.state.character;
  const seg = input.currentSegment ?? null;
  const activity = seg?.activity || input.activity || '发呆';
  const location = seg?.location || input.location || '房间里';

  // 若 4 小时内有角色或主人手动切换的房间位置，优先展示（睡着时仍回归床铺）
  if (
    !input.sleeping
    && ch.manualSpot
    && ch.manualSetAt
    && nowMs - ch.manualSetAt < MANUAL_SPOT_TTL_MS
  ) {
    const pose: StudioChibiPose = ch.manualPose
      ?? (ch.manualSpot === 'bed' ? 'sleep' : ch.manualSpot === 'desk' ? 'sit' : 'idle');
    return {
      spot: ch.manualSpot,
      pose,
      statusText: ch.manualStatus || (ch.manualSpot === 'away' ? '出门散心去啦' : `在${ROOM_SPOT_LABELS[ch.manualSpot]}`),
      activity,
      location,
      ...(ch.manualSpot === 'away' ? { awayNote: ch.manualStatus || '出门逛逛去啦，晚点回来找你～' } : {}),
      source: 'manual',
    };
  }

  // 根据日程 roomPose、分类与关键词自然推演
  const poseHint = `${seg?.roomPose || ''} ${seg?.category || ''} ${activity} ${location}`.toLowerCase();

  if (input.sleeping || seg?.category === 'sleep' || /sleep|睡|午休|补觉|入梦/.test(poseHint)) {
    return {
      spot: 'bed',
      pose: 'sleep',
      statusText: activity ? `正在${activity}` : '在软床上安稳休息',
      activity,
      location,
      source: seg ? 'schedule' : 'state',
    };
  }

  if (
    seg?.category === 'outing'
    || seg?.category === 'commute'
    || /away|外出|出门|散步|逛街|通勤|买菜|咖啡馆|公园|商场/.test(poseHint)
  ) {
    return {
      spot: 'away',
      pose: 'wave',
      statusText: `出门中：${activity}`,
      activity,
      location,
      awayNote: `出门「${activity}」去啦（${location}），回来给你带好心情～`,
      source: seg ? 'schedule' : 'state',
    };
  }

  if (
    seg?.category === 'work'
    || /desk|study|coding|writing|reading|work|画|写|手记|看书|学习|折腾|工作|整理|电脑/.test(poseHint)
  ) {
    return {
      spot: 'desk',
      pose: 'sit',
      statusText: `在书桌前 · ${activity}`,
      activity,
      location,
      source: seg ? 'schedule' : 'state',
    };
  }

  if (/window|窗|发呆|看雨|看云|看雪|吹风|发愣|looking_outside/.test(poseHint)) {
    return {
      spot: 'window',
      pose: 'idle',
      statusText: `在窗边 · ${activity}`,
      activity,
      location,
      source: seg ? 'schedule' : 'state',
    };
  }

  return {
    spot: 'sofa',
    pose: /坐|喝|吃|看剧|听歌|游戏|追番|放松/.test(poseHint) ? 'sit' : 'idle',
    statusText: `在客厅角落 · ${activity}`,
    activity,
    location,
    source: seg ? 'schedule' : 'state',
  };
}

export interface RoomContextInput {
  dataDir: string;
  tz: string;
  now?: Date;
  sleeping: boolean;
  activity: string;
  location: string;
  weather: WeatherSnapshot | null;
  currentSegment?: LifePlanItem | null;
  journal: JournalEntry[];
  openTodosCount: number;
  openPromisesCount: number;
}

function resolveCharacterSprite(
  dataDir: string,
  state: RoomState,
  pose: StudioChibiPose,
): {
  sprite: RoomSnapshot['sprite'];
  availableCharacters: RoomSnapshot['availableCharacters'];
} {
  const lib = scanStudioLibrary(dataDir);
  const chars = lib.byCategory.characters;
  const availableCharacters = chars.map((c) => ({
    id: c.id,
    name: c.name,
    poses: Object.keys(c.chibiSprites ?? {}) as StudioChibiPose[],
  }));

  if (state.character.mode === 'library') {
    const target = (state.character.characterId
      ? chars.find((c) => c.id === state.character.characterId)
      : chars.find((c) => Object.keys(c.chibiSprites ?? {}).length > 0))
      ?? chars[0];
    if (target) {
      const read = readStudioChibiDataUrl(dataDir, target.id, pose, true);
      if (read.ok) {
        return {
          sprite: {
            source: 'library',
            pose: read.pose,
            label: `${target.name}（人设卡）`,
            dataUrl: read.dataUrl,
          },
          availableCharacters,
        };
      }
    }
  }

  const preset = readBuiltinPresetSpriteDataUrl(state.character.presetId, pose);
  if (preset) {
    return {
      sprite: {
        source: 'preset',
        pose: preset.pose,
        label: state.character.presetId === 'whale' ? '小鲸鱼（内置预设）' : '猫猫（内置预设）',
        dataUrl: preset.dataUrl,
      },
      availableCharacters,
    };
  }

  return {
    sprite: { source: 'none', pose, label: '未配置贴纸', dataUrl: '' },
    availableCharacters,
  };
}

/** 构造完整的小房间实时快照（供前端「小房间」页签直接渲染）。 */
export function buildRoomSnapshot(input: RoomContextInput): RoomSnapshot {
  const now = input.now ?? new Date();
  const parts = localParts(now, input.tz);
  const state = readRoomState(input.dataDir);
  const phase = resolveTimePhase(parts.hour);
  const w = resolveWeatherKind(input.weather);
  const presence = inferRoomPresence({
    state,
    sleeping: input.sleeping,
    activity: input.activity,
    location: input.location,
    currentSegment: input.currentSegment,
    nowMs: now.getTime(),
  });

  const lampOn = state.lampMode === 'on'
    ? true
    : state.lampMode === 'off'
      ? false
      : presence.spot !== 'away' && (phase === 'night' || phase === 'dusk' || w.kind === 'rain');

  const { sprite, availableCharacters } = resolveCharacterSprite(input.dataDir, state, presence.pose);

  // 自定义底图（夜间优先 nightAsset，其次 dayAsset）
  let backgroundDataUrl: string | undefined;
  if (state.background.mode === 'custom') {
    const asset = (phase === 'night' && state.background.nightAsset)
      ? state.background.nightAsset
      : (state.background.dayAsset || state.background.nightAsset);
    if (asset) {
      backgroundDataUrl = readRoomAssetDataUrl(input.dataDir, asset) ?? undefined;
    }
  }

  // 墙上相框照片（优先手动指定，否则取最新相册照片）
  const gallery = readGalleryRecords(input.dataDir);
  const frameRec = (state.frameGalleryId ? findGalleryRecord(input.dataDir, state.frameGalleryId) : null)
    ?? gallery[0]
    ?? null;
  let frameDataUrl: string | undefined;
  if (frameRec) {
    const img = readGalleryImageDataUrl(input.dataDir, frameRec.id);
    if (img.ok) frameDataUrl = img.dataUrl;
  }

  // 预加载自定义物件贴纸 dataUrl
  const customAssetDataUrls: Record<string, string> = {};
  for (const obj of state.objects) {
    if (!obj.visible || !obj.image) continue;
    if (obj.image.kind === 'room_asset' && !customAssetDataUrls[obj.image.ref]) {
      const url = readRoomAssetDataUrl(input.dataDir, obj.image.ref);
      if (url) customAssetDataUrls[obj.image.ref] = url;
    } else if (obj.image.kind === 'gallery' && !customAssetDataUrls[`gal:${obj.image.ref}`]) {
      const img = readGalleryImageDataUrl(input.dataDir, obj.image.ref);
      if (img.ok) customAssetDataUrls[`gal:${obj.image.ref}`] = img.dataUrl;
    }
  }

  const wardrobe = readWardrobeState(input.dataDir);
  const latestJournal = input.journal[input.journal.length - 1] ?? null;

  return {
    state,
    env: {
      date: parts.date,
      time: parts.hm,
      phase,
      weatherKind: w.kind,
      weatherText: w.text,
      temp: w.temp,
      city: w.city,
      lampOn,
    },
    presence,
    sprite,
    ...(backgroundDataUrl ? { backgroundDataUrl } : {}),
    frame: frameRec
      ? {
          galleryId: frameRec.id,
          filename: frameRec.filename,
          prompt: frameRec.prompt,
          dataUrl: frameDataUrl,
        }
      : {},
    links: {
      currentOutfit: wardrobe.currentOutfit || '',
      latestJournalText: latestJournal?.text?.slice(0, 80) || '',
      latestJournalDate: latestJournal ? localDate(latestJournal.ts, input.tz) : '',
      openTodosCount: input.openTodosCount,
      openPromisesCount: input.openPromisesCount,
      unreadOwnerNotesCount: state.notes.filter((n) => n.by === 'owner').length,
      customAssetDataUrls,
    },
    availableCharacters,
  };
}

/** 构造精简的「此刻」迷你房间橱窗摘要（随 dashboard 零额外请求返回）。 */
export function buildRoomNowPreview(input: RoomContextInput): RoomNowPreview {
  const snap = buildRoomSnapshot(input);
  const latestNote = snap.state.notes[0];
  return {
    theme: snap.state.theme,
    phase: snap.env.phase,
    weatherKind: snap.env.weatherKind,
    weatherText: snap.env.weatherText,
    lampOn: snap.env.lampOn,
    spot: snap.presence.spot,
    pose: snap.presence.pose,
    statusText: snap.presence.statusText,
    awayNote: snap.presence.awayNote,
    latestNoteText: latestNote?.text,
    latestNoteBy: latestNote?.by,
    spriteDataUrl: snap.sprite.dataUrl || undefined,
    frameDataUrl: snap.frame.dataUrl || undefined,
  };
}

/** 给环境提示词注入的一行精简房间状态背景。 */
export function buildRoomEnvLine(dataDir: string): string {
  const state = readRoomState(dataDir);
  const ownerNote = state.notes.find((n) => n.by === 'owner');
  const notePart = ownerNote ? `；桌上主人留了纸条：「${ownerNote.text.slice(0, 48)}」` : '';
  const spotPart = state.character.manualSpot ? `，最近停在${ROOM_SPOT_LABELS[state.character.manualSpot]}` : '';
  return `内置 2D 小房间已启用（companion_room 可换角落、开关暖灯、留纸条或换墙上挂画${spotPart}${notePart}）。`;
}

/** 角色工具 companion_room 统一分发处理。 */
export function handleRoomTool(
  dataDir: string,
  args: Record<string, unknown>,
  ctx: {
    tz: string;
    sleeping: boolean;
    activity: string;
    location: string;
    weather: WeatherSnapshot | null;
    currentSegment?: LifePlanItem | null;
  },
): string {
  const action = String(args.action ?? 'look').trim().toLowerCase();

  if (action === 'look') {
    const snap = buildRoomSnapshot({
      dataDir,
      tz: ctx.tz,
      sleeping: ctx.sleeping,
      activity: ctx.activity,
      location: ctx.location,
      weather: ctx.weather,
      currentSegment: ctx.currentSegment,
      journal: [],
      openTodosCount: 0,
      openPromisesCount: 0,
    });
    const notesText = snap.state.notes.length
      ? snap.state.notes.slice(0, 4).map((n) => `${n.by === 'owner' ? '主人' : '你'}：「${n.text}」`).join('；')
      : '暂无纸条';
    const frameText = snap.frame.filename ? `${snap.frame.filename}（${snap.frame.prompt?.slice(0, 30) || ''}）` : '暂未挂画';
    return [
      `【小房间状态】时间 ${snap.env.time}（${snap.env.phase}），窗外 ${snap.env.weatherText}${snap.env.temp !== undefined ? ` ${snap.env.temp}℃` : ''}，暖灯${snap.env.lampOn ? '开着' : '关着'}。`,
      `当前位置：${ROOM_SPOT_LABELS[snap.presence.spot]}（${snap.presence.statusText}）。`,
      `墙上相框：${frameText}。`,
      `桌上便利贴：${notesText}。`,
    ].join('\n');
  }

  if (action === 'move') {
    const rawSpot = String(args.spot ?? '').trim().toLowerCase() as RoomSpot;
    if (!(['desk', 'bed', 'sofa', 'window', 'away'] as string[]).includes(rawSpot)) {
      return '请指定有效的房间角落 spot：desk（书桌）/ bed（床）/ sofa（沙发）/ window（窗边）/ away（出门）。';
    }
    const rawPose = String(args.pose ?? '').trim().toLowerCase() as StudioChibiPose;
    const pose: StudioChibiPose | undefined = (['idle', 'sit', 'sleep', 'wave'] as string[]).includes(rawPose)
      ? rawPose
      : undefined;
    const note = typeof args.note === 'string' ? args.note.trim().slice(0, 80) : '';
    updateRoomState(dataDir, (prev) => ({
      ...prev,
      character: {
        ...prev.character,
        manualSpot: rawSpot,
        manualPose: pose ?? (rawSpot === 'bed' ? 'sleep' : rawSpot === 'desk' ? 'sit' : 'idle'),
        manualStatus: note || undefined,
        manualSetAt: Date.now(),
      },
    }));
    return `已同步房间状态：移动到「${ROOM_SPOT_LABELS[rawSpot]}」${note ? `（${note}）` : ''}。`;
  }

  if (action === 'note') {
    const text = typeof args.note === 'string' && args.note.trim()
      ? args.note.trim()
      : (typeof args.text === 'string' ? args.text.trim() : '');
    if (!text) return '请通过 note 参数写一句想留在房间桌上的小纸条内容。';
    const { note } = addRoomNote(dataDir, { by: 'companion', text });
    return `已在房间书桌上留下一张小纸条：「${note.text}」。`;
  }

  if (action === 'lamp') {
    const raw = String(args.lamp ?? args.mode ?? 'toggle').trim().toLowerCase();
    const state = updateRoomState(dataDir, (prev) => {
      const nextMode = raw === 'on' ? 'on' : raw === 'off' ? 'off' : raw === 'auto' ? 'auto' : (prev.lampMode === 'on' ? 'off' : 'on');
      return { ...prev, lampMode: nextMode };
    });
    return `已调整房间暖灯模式为：${state.lampMode === 'on' ? '常亮' : state.lampMode === 'off' ? '关闭' : '随天色自动'}。`;
  }

  if (action === 'frame') {
    const file = typeof args.file === 'string' ? args.file.trim() : '';
    const hit = file ? findGalleryRecord(dataDir, file) : readGalleryRecords(dataDir)[0];
    if (!hit) return '相册里还没有找到可以挂进相框的照片。';
    updateRoomState(dataDir, (prev) => ({ ...prev, frameGalleryId: hit.id }));
    return `已把照片 ${hit.filename} 挂进小房间墙上的相框啦。`;
  }

  return '未知 action，支持 look / move / note / lamp / frame。';
}
