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
import {
  STUDIO_CHIBI_POSES,
  STUDIO_CHIBI_POSE_LABELS,
  type StudioChibiPose,
  type StudioCustomChibiPose,
  type StudioLibraryEntry,
} from '../studio/types.ts';
import { readWardrobeState } from '../studio/wardrobe.ts';
import { localDate, localParts } from '../time.ts';
import { weatherText, type WeatherSnapshot } from '../weather.ts';
import {
  addRoomNote,
  defaultRoomSpots,
  readBuiltinPresetSpriteDataUrl,
  readRoomAssetDataUrl,
  readRoomState,
  updateRoomState,
} from './store.ts';
import type {
  RoomNowPreview,
  RoomSnapshot,
  RoomSpot,
  RoomSpotConfig,
  RoomState,
  RoomTimePhase,
  RoomWeatherKind,
} from './types.ts';

const MANUAL_SPOT_TTL_MS = 4 * 3_600_000;

export const ROOM_SPOT_LABELS: Record<string, string> = {
  desk: '书桌前',
  bed: '软床上',
  sofa: '懒人沙发上',
  window: '落地窗边',
  away: '出门在外',
};

function resolveSpotsList(state: RoomState): RoomSpotConfig[] {
  return Array.isArray(state.spots) && state.spots.length > 0 ? state.spots : defaultRoomSpots();
}

function findSpotConfig(spots: RoomSpotConfig[], id: string): RoomSpotConfig {
  return spots.find((s) => s.id === id)
    ?? spots.find((s) => s.id === 'sofa')
    ?? spots[0]
    ?? defaultRoomSpots()[0];
}

function matchKeywords(haystack: string, keywords?: string[]): boolean {
  if (!keywords || keywords.length === 0) return false;
  for (const kw of keywords) {
    const k = kw.trim().toLowerCase();
    if (k && haystack.includes(k)) return true;
  }
  return false;
}

function pickCustomPoseForHint(
  poseHint: string,
  customPoses?: StudioCustomChibiPose[],
  availablePoseIds?: Set<string>,
): StudioChibiPose | undefined {
  if (!customPoses || customPoses.length === 0) return undefined;
  for (const p of customPoses) {
    if (!p.keywords || p.keywords.length === 0) continue;
    if (availablePoseIds && !availablePoseIds.has(p.id)) continue;
    if (matchKeywords(poseHint, p.keywords)) return p.id;
  }
  return undefined;
}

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

/** 将日程项 / roomPose / 活动名称映射为房间角落（含自定义点位与自定义姿态）。 */
export function inferRoomPresence(input: {
  state: RoomState;
  sleeping: boolean;
  activity: string;
  location: string;
  currentSegment?: LifePlanItem | null;
  nowMs?: number;
  customPoses?: StudioCustomChibiPose[];
  availablePoseIds?: Set<string>;
}): RoomSnapshot['presence'] {
  const nowMs = input.nowMs ?? Date.now();
  const ch = input.state.character;
  const spots = resolveSpotsList(input.state);
  const seg = input.currentSegment ?? null;
  const activity = seg?.activity || input.activity || '发呆';
  const location = seg?.location || input.location || '房间里';

  const makePresence = (
    spotCfg: RoomSpotConfig,
    pose: StudioChibiPose,
    statusText: string,
    source: 'manual' | 'schedule' | 'state',
    awayNote?: string,
  ): RoomSnapshot['presence'] => ({
    spot: spotCfg.id,
    spotLabel: spotCfg.label,
    isAway: Boolean(spotCfg.isAway),
    x: spotCfg.x,
    y: spotCfg.y,
    scale: spotCfg.scale,
    pose,
    statusText,
    activity,
    location,
    ...(awayNote ? { awayNote } : {}),
    source,
  });

  // 若存在主人或角色主动切换的房间位置，优先展示（即使正值休息时段也尊重手动停留/预览，点「自动跟随日程」即恢复）
  if (
    ch.manualSpot
    && ch.manualSetAt
    && nowMs - ch.manualSetAt < MANUAL_SPOT_TTL_MS
  ) {
    const spotCfg = findSpotConfig(spots, ch.manualSpot);
    const pose: StudioChibiPose = ch.manualPose || spotCfg.defaultPose || 'idle';
    const isAway = Boolean(spotCfg.isAway);
    const statusText = ch.manualStatus || (isAway ? '出门散心去啦' : `在${spotCfg.label}`);
    return makePresence(
      spotCfg,
      pose,
      statusText,
      'manual',
      isAway ? (ch.manualStatus || '出门逛逛去啦，晚点回来找你～') : undefined,
    );
  }

  // 根据日程 roomPose、分类与关键词自然推演
  const poseHint = `${seg?.roomPose || ''} ${seg?.category || ''} ${activity} ${location}`.toLowerCase();
  // 剔除「睡衣/睡裙/睡前/睡醒」等并非在睡觉的词，防止把「洗澡，换上睡衣」误判为睡觉
  const sleepCheckHint = poseHint.replace(/睡衣|睡裙|睡袍|睡裤|睡袋|睡帽|睡前|刚睡醒|睡醒/g, '');
  const matchedCustomPose = pickCustomPoseForHint(poseHint, input.customPoses, input.availablePoseIds);
  const src: 'schedule' | 'state' = seg ? 'schedule' : 'state';

  const bed = findSpotConfig(spots, 'bed');
  if (
    input.sleeping
    || seg?.category === 'sleep'
    || /sleeping|\bsleep\b|睡觉|午睡|小睡|入睡|补觉|午休|打盹|赖床|入梦|睡大觉|睡一会儿|回笼觉/.test(sleepCheckHint)
    || matchKeywords(sleepCheckHint, bed.keywords)
  ) {
    return makePresence(
      bed,
      matchedCustomPose || bed.defaultPose || 'sleep',
      activity ? `正在${activity}` : `在${bed.label}安稳休息`,
      src,
    );
  }

  // 自定义外出点位或内置外出规则
  const awayCustom = spots.find((s) => !s.builtin && s.isAway && matchKeywords(poseHint, s.keywords));
  const awayBuiltin = findSpotConfig(spots, 'away');
  if (
    awayCustom
    || seg?.category === 'outing'
    || seg?.category === 'commute'
    || matchKeywords(poseHint, awayBuiltin.keywords)
    || /away|外出|出门|散步|逛街|通勤|买菜|咖啡馆|公园|商场/.test(poseHint)
  ) {
    const targetAway = awayCustom ?? awayBuiltin;
    return makePresence(
      targetAway,
      matchedCustomPose || targetAway.defaultPose || 'wave',
      `出门中：${activity}`,
      src,
      `出门「${activity}」去啦（${location}），回来给你带好心情～`,
    );
  }

  // 用户自定义室内点位关键词优先匹配
  for (const s of spots) {
    if (s.builtin || s.isAway) continue;
    if (matchKeywords(poseHint, s.keywords) || poseHint.includes(s.label.toLowerCase())) {
      return makePresence(
        s,
        matchedCustomPose || s.defaultPose || 'idle',
        `在${s.label} · ${activity}`,
        src,
      );
    }
  }

  const desk = findSpotConfig(spots, 'desk');
  if (
    seg?.category === 'work'
    || matchKeywords(poseHint, desk.keywords)
    || /desk|study|coding|writing|reading|work|画|写|手记|看书|学习|折腾|工作|整理|电脑/.test(poseHint)
  ) {
    return makePresence(
      desk,
      matchedCustomPose || desk.defaultPose || 'sit',
      `在${desk.label} · ${activity}`,
      src,
    );
  }

  const win = findSpotConfig(spots, 'window');
  if (
    matchKeywords(poseHint, win.keywords)
    || /window|窗|发呆|看雨|看云|看雪|吹风|发愣|looking_outside/.test(poseHint)
  ) {
    return makePresence(
      win,
      matchedCustomPose || win.defaultPose || 'idle',
      `在${win.label} · ${activity}`,
      src,
    );
  }

  const sofa = findSpotConfig(spots, 'sofa');
  const sofaPose: StudioChibiPose = matchedCustomPose
    || (/坐|喝|吃|看剧|听歌|游戏|追番|放松/.test(poseHint) ? 'sit' : (sofa.defaultPose || 'idle'));
  return makePresence(
    sofa,
    sofaPose,
    `在${sofa.label} · ${activity}`,
    src,
  );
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

function resolveActiveLibraryContext(
  dataDir: string,
  state: RoomState,
  activeCharacterId?: string,
): {
  chars: StudioLibraryEntry[];
  availableCharacters: RoomSnapshot['availableCharacters'];
  resolvedActiveCharacterId?: string;
  targetChar?: StudioLibraryEntry;
  activeCharacterPoses: RoomSnapshot['activeCharacterPoses'];
} {
  const lib = scanStudioLibrary(dataDir);
  const chars = lib.byCategory.characters;
  const availableCharacters = chars.map((c) => ({
    id: c.id,
    name: c.name,
    poses: Object.keys(c.chibiSprites ?? {}) as StudioChibiPose[],
    ...(c.customChibiPoses?.length ? { customPoses: c.customChibiPoses } : {}),
  }));

  const resolvedActiveCharacterId = (activeCharacterId && chars.some((c) => c.id === activeCharacterId))
    ? activeCharacterId
    : (chars.length === 1 ? chars[0].id : undefined);

  const preferredId = state.character.characterId || resolvedActiveCharacterId;
  const targetChar = state.character.mode === 'library'
    ? ((preferredId
        ? chars.find((c) => c.id === preferredId)
        : chars.find((c) => Object.keys(c.chibiSprites ?? {}).length > 0))
      ?? chars[0])
    : undefined;

  const spriteKeys = new Set<string>(Object.keys(targetChar?.chibiSprites ?? {}));
  const activeCharacterPoses: RoomSnapshot['activeCharacterPoses'] = [
    ...STUDIO_CHIBI_POSES.map((id) => ({
      id,
      label: STUDIO_CHIBI_POSE_LABELS[id],
      hasSprite: state.character.mode === 'preset' ? id !== 'wave' : spriteKeys.has(id),
      builtin: true,
    })),
    ...(targetChar?.customChibiPoses ?? []).map((p) => ({
      id: p.id,
      label: p.label,
      hasSprite: spriteKeys.has(p.id),
      builtin: false,
      ...(p.keywords?.length ? { keywords: p.keywords } : {}),
    })),
  ];

  return { chars, availableCharacters, resolvedActiveCharacterId, targetChar, activeCharacterPoses };
}

function resolveCharacterSprite(
  dataDir: string,
  state: RoomState,
  pose: StudioChibiPose,
  targetChar?: StudioLibraryEntry,
): RoomSnapshot['sprite'] {
  if (state.character.mode === 'library' && targetChar) {
    const read = readStudioChibiDataUrl(dataDir, targetChar.id, pose, true);
    if (read.ok) {
      return {
        source: 'library',
        pose: read.pose,
        label: `${targetChar.name}（人设卡）`,
        dataUrl: read.dataUrl,
      };
    }
  }

  const preset = readBuiltinPresetSpriteDataUrl(state.character.presetId, pose);
  if (preset) {
    return {
      source: 'preset',
      pose: preset.pose,
      label: state.character.presetId === 'whale' ? '小鲸鱼（内置预设）' : '猫猫（内置预设）',
      dataUrl: preset.dataUrl,
    };
  }

  return { source: 'none', pose, label: '未配置贴纸', dataUrl: '' };
}

/** 构造完整的小房间实时快照（供前端「小房间」页签直接渲染）。 */
export function buildRoomSnapshot(input: RoomContextInput): RoomSnapshot {
  const now = input.now ?? new Date();
  const parts = localParts(now, input.tz);
  const hm = `${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`;
  const state = readRoomState(input.dataDir);
  const wardrobe = readWardrobeState(input.dataDir);
  const phase = resolveTimePhase(parts.hour);
  const w = resolveWeatherKind(input.weather);

  const { availableCharacters, resolvedActiveCharacterId, targetChar, activeCharacterPoses } =
    resolveActiveLibraryContext(input.dataDir, state, wardrobe.activeCharacterId);

  const availablePoseIds = new Set<string>(
    activeCharacterPoses.filter((p) => p.hasSprite).map((p) => p.id),
  );
  const presence = inferRoomPresence({
    state,
    sleeping: input.sleeping,
    activity: input.activity,
    location: input.location,
    currentSegment: input.currentSegment,
    nowMs: now.getTime(),
    customPoses: targetChar?.customChibiPoses,
    availablePoseIds,
  });

  const lampOn = state.lampMode === 'on'
    ? true
    : state.lampMode === 'off'
      ? false
      : !presence.isAway && (phase === 'night' || phase === 'dusk' || w.kind === 'rain');

  const sprite = resolveCharacterSprite(input.dataDir, state, presence.pose, targetChar);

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

  // 墙上相框照片（优先手动指定，否则取最新常规工坊出图，避免把绿幕 Q 版贴纸或摆件素材自动挂上墙）
  const gallery = readGalleryRecords(input.dataDir);
  const latestPhoto = gallery.find((r) => !r.category || r.category === 'photo') ?? gallery[0] ?? null;
  const frameRec = (state.frameGalleryId ? findGalleryRecord(input.dataDir, state.frameGalleryId) : null)
    ?? latestPhoto;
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

  const latestJournal = input.journal[input.journal.length - 1] ?? null;

  return {
    state,
    env: {
      date: parts.date,
      time: hm,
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
    activeCharacterPoses,
    ...(resolvedActiveCharacterId ? { activeCharacterId: resolvedActiveCharacterId } : {}),
  };
}

/** 构造精简的「此刻」迷你房间橱窗摘要（随 dashboard 零额外请求返回）。 */
export function buildRoomNowPreview(input: RoomContextInput): RoomNowPreview {
  const snap = buildRoomSnapshot(input);
  const latestNote = snap.state.notes[0];
  const props: NonNullable<RoomNowPreview['props']> = [];
  for (const obj of snap.state.objects) {
    if (!obj.visible || !obj.image) continue;
    if (obj.image.kind === 'builtin') {
      props.push({
        id: obj.id,
        label: obj.label,
        x: obj.x,
        y: obj.y,
        scale: obj.scale,
        zIndex: obj.zIndex,
        builtinRef: obj.image.ref,
      });
    } else if (obj.image.kind === 'room_asset') {
      const url = snap.links.customAssetDataUrls[obj.image.ref];
      if (url) {
        props.push({
          id: obj.id,
          label: obj.label,
          x: obj.x,
          y: obj.y,
          scale: obj.scale,
          zIndex: obj.zIndex,
          imageDataUrl: url,
        });
      }
    } else if (obj.image.kind === 'gallery') {
      const url = snap.links.customAssetDataUrls[`gal:${obj.image.ref}`];
      if (url) {
        props.push({
          id: obj.id,
          label: obj.label,
          x: obj.x,
          y: obj.y,
          scale: obj.scale,
          zIndex: obj.zIndex,
          imageDataUrl: url,
        });
      }
    }
  }
  return {
    theme: snap.state.theme,
    phase: snap.env.phase,
    weatherKind: snap.env.weatherKind,
    weatherText: snap.env.weatherText,
    lampOn: snap.env.lampOn,
    spot: snap.presence.spot,
    spotLabel: snap.presence.spotLabel,
    isAway: snap.presence.isAway,
    spotX: snap.presence.x,
    spotY: snap.presence.y,
    spotScale: snap.presence.scale,
    pose: snap.presence.pose,
    statusText: snap.presence.statusText,
    awayNote: snap.presence.awayNote,
    latestNoteText: latestNote?.text,
    latestNoteBy: latestNote?.by,
    spriteDataUrl: snap.sprite.dataUrl || undefined,
    frameDataUrl: snap.frame.dataUrl || undefined,
    backgroundDataUrl: snap.backgroundDataUrl || undefined,
    ...(props.length > 0 ? { props } : {}),
  };
}

/** 给环境提示词注入的一行精简房间状态背景。 */
export function buildRoomEnvLine(dataDir: string): string {
  const state = readRoomState(dataDir);
  const spots = resolveSpotsList(state);
  const ownerNote = state.notes.find((n) => n.by === 'owner');
  const notePart = ownerNote ? `；桌上主人留了纸条：「${ownerNote.text.slice(0, 48)}」` : '';
  const manualSpotCfg = state.character.manualSpot ? spots.find((s) => s.id === state.character.manualSpot) : undefined;
  const spotPart = manualSpotCfg ? `，最近停在${manualSpotCfg.label}` : '';
  const customSpotNames = spots.filter((s) => !s.builtin).map((s) => s.label);
  const customPart = customSpotNames.length > 0 ? `；房间自定义角落：${customSpotNames.join('、')}` : '';
  return `内置 2D 小房间已启用（companion_room 可换角落/姿态、开关暖灯、留纸条或换墙上挂画${spotPart}${customPart}${notePart}）。`;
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
    const spotsText = resolveSpotsList(snap.state).map((s) => `${s.label}(${s.id})`).join('、');
    const posesText = snap.activeCharacterPoses
      .filter((p) => p.hasSprite || p.builtin)
      .map((p) => `${p.label}(${p.id})`)
      .join('、');
    return [
      `【小房间状态】时间 ${snap.env.time}（${snap.env.phase}），窗外 ${snap.env.weatherText}${snap.env.temp !== undefined ? ` ${snap.env.temp}℃` : ''}，暖灯${snap.env.lampOn ? '开着' : '关着'}。`,
      `当前位置：${snap.presence.spotLabel}（${snap.presence.statusText}）。`,
      `可用角落：${spotsText}。`,
      `可用姿态：${posesText}。`,
      `墙上相框：${frameText}。`,
      `桌上便利贴：${notesText}。`,
    ].join('\n');
  }

  if (action === 'move') {
    const state = readRoomState(dataDir);
    const spots = resolveSpotsList(state);
    const rawSpot = String(args.spot ?? '').trim();
    const rawSpotLower = rawSpot.toLowerCase();
    const matchedSpot = spots.find(
      (s) => s.id.toLowerCase() === rawSpotLower || s.label.toLowerCase() === rawSpotLower,
    );
    if (!matchedSpot) {
      const listText = spots.map((s) => `${s.id}（${s.label}）`).join(' / ');
      return `请指定有效的房间角落 spot：${listText}。`;
    }

    const wardrobe = readWardrobeState(dataDir);
    const { activeCharacterPoses } = resolveActiveLibraryContext(dataDir, state, wardrobe.activeCharacterId);
    const rawPose = String(args.pose ?? '').trim();
    const rawPoseLower = rawPose.toLowerCase();
    const matchedPose = rawPose
      ? activeCharacterPoses.find(
          (p) => p.id.toLowerCase() === rawPoseLower || p.label.toLowerCase() === rawPoseLower,
        )?.id
      : undefined;
    const pose: StudioChibiPose = matchedPose || matchedSpot.defaultPose || 'idle';
    const note = typeof args.note === 'string' ? args.note.trim().slice(0, 80) : '';
    updateRoomState(dataDir, (prev) => ({
      ...prev,
      character: {
        ...prev.character,
        manualSpot: matchedSpot.id,
        manualPose: pose,
        manualStatus: note || undefined,
        manualSetAt: Date.now(),
      },
    }));
    return `已同步房间状态：移动到「${matchedSpot.label}」${note ? `（${note}）` : ''}。`;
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
    const allGallery = readGalleryRecords(dataDir);
    const hit = file
      ? findGalleryRecord(dataDir, file)
      : (allGallery.find((r) => !r.category || r.category === 'photo') ?? allGallery[0]);
    if (!hit) return '相册里还没有找到可以挂进相框的照片。';
    updateRoomState(dataDir, (prev) => ({ ...prev, frameGalleryId: hit.id }));
    return `已把照片 ${hit.filename} 挂进小房间墙上的相框啦。`;
  }

  return '未知 action，支持 look / move / note / lamp / frame。';
}
