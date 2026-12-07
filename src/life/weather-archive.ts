/**
 * 每日天气摘要与显著变化归档模块：
 * 将每次实时天气采样去噪后按日落盘，保留高低温与明显变化轨迹（近 365 天）。
 */
import { join } from 'node:path';
import { ensureDir, readJson, writeJsonAtomic } from '../store.ts';
import { localParts } from '../time.ts';
import { weatherText, type WeatherSnapshot } from '../weather.ts';
import { addDays } from './schedule.ts';
import type { DayWeatherRecord, WeatherChangePoint } from './types.ts';

const WEATHER_FILE = 'weather-history.json';
const MAX_DAYS = 365;
const MAX_CHANGES_PER_DAY = 12;
const TEMP_DELTA_THRESHOLD = 3;

type WeatherHistoryMap = Record<string, DayWeatherRecord>;

function historyPath(dataDir: string): string {
  return join(dataDir, 'life', WEATHER_FILE);
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function readWeatherHistory(dataDir: string): WeatherHistoryMap {
  const raw = readJson<WeatherHistoryMap | null>(historyPath(dataDir), null);
  return raw && typeof raw === 'object' ? raw : {};
}

function writeWeatherHistory(dataDir: string, map: WeatherHistoryMap): void {
  ensureDir(join(dataDir, 'life'));
  const keys = Object.keys(map).sort();
  const trimmed = keys.length > MAX_DAYS
    ? Object.fromEntries(keys.slice(-MAX_DAYS).map((k) => [k, map[k]]))
    : map;
  writeJsonAtomic(historyPath(dataDir), trimmed);
}

/** 从变化节点中选出当天出现频次最高（或降水优先）的代表天气。 */
function pickDominantCode(changes: WeatherChangePoint[], fallbackCode: number): number {
  if (!changes.length) return fallbackCode;
  const freq = new Map<number, number>();
  for (const pt of changes) {
    freq.set(pt.code, (freq.get(pt.code) || 0) + 1);
  }
  let best = fallbackCode;
  let maxCount = 0;
  for (const [code, count] of freq.entries()) {
    if (count > maxCount || (count === maxCount && code > best)) {
      maxCount = count;
      best = code;
    }
  }
  return best;
}

/**
 * 将一次 WeatherSnapshot 去噪归档到对应本地日期：
 * 仅在当天首次、天气现象变化或温度相对上次变化点波动 >= 3℃ 时追加变化节点。
 */
export function recordWeatherSnapshot(
  dataDir: string,
  snapshot: WeatherSnapshot,
  tz: string,
): DayWeatherRecord {
  const atMs = Date.parse(snapshot.at);
  const dt = Number.isFinite(atMs) ? new Date(atMs) : new Date();
  const p = localParts(dt, tz);
  const date = p.date;
  const hm = `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
  const temp = round1(snapshot.temperature);
  const code = snapshot.weatherCode;
  const text = weatherText(code);

  const history = readWeatherHistory(dataDir);
  const existing = history[date];

  if (!existing || existing.city !== snapshot.city) {
    const first: WeatherChangePoint = { hm, code, text, temp };
    const created: DayWeatherRecord = {
      date,
      city: snapshot.city,
      minTemp: temp,
      maxTemp: temp,
      dominantCode: code,
      dominantText: text,
      latestTemp: temp,
      latestAt: snapshot.at,
      changes: [first],
    };
    history[date] = created;
    writeWeatherHistory(dataDir, history);
    return created;
  }

  const changes = Array.isArray(existing.changes) ? existing.changes.slice() : [];
  const last = changes.at(-1);
  const shouldAppend =
    !last
    || last.text !== text
    || Math.abs(temp - last.temp) >= TEMP_DELTA_THRESHOLD;

  if (shouldAppend && changes.length < MAX_CHANGES_PER_DAY) {
    changes.push({ hm, code, text, temp });
  } else if (shouldAppend && changes.length >= MAX_CHANGES_PER_DAY) {
    changes[changes.length - 1] = { hm, code, text, temp };
  }

  const dominantCode = pickDominantCode(changes, code);
  const updated: DayWeatherRecord = {
    date,
    city: snapshot.city,
    minTemp: round1(Math.min(existing.minTemp, temp)),
    maxTemp: round1(Math.max(existing.maxTemp, temp)),
    dominantCode,
    dominantText: weatherText(dominantCode),
    latestTemp: temp,
    latestAt: snapshot.at,
    changes,
  };
  history[date] = updated;
  writeWeatherHistory(dataDir, history);
  return updated;
}

/**
 * 读取某一天的天气摘要：
 * - 历史与今天优先取归档（若今天尚无归档但有实时快照则动态合成）；
 * - 明天自动叠加实时快照中的 tomorrow 预报。
 */
export function resolveWeatherForDate(
  history: WeatherHistoryMap,
  date: string,
  today: string,
  liveWeather: WeatherSnapshot | null,
  tz: string,
): DayWeatherRecord | null {
  const archived = history[date];
  if (archived) {
    return archived;
  }
  if (!liveWeather) return null;

  const liveDate = localParts(new Date(Date.parse(liveWeather.at) || Date.now()), tz).date;
  if (date === today && liveDate === today) {
    const p = localParts(new Date(Date.parse(liveWeather.at) || Date.now()), tz);
    const hm = `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
    const temp = round1(liveWeather.temperature);
    const text = weatherText(liveWeather.weatherCode);
    return {
      date,
      city: liveWeather.city,
      minTemp: temp,
      maxTemp: temp,
      dominantCode: liveWeather.weatherCode,
      dominantText: text,
      latestTemp: temp,
      latestAt: liveWeather.at,
      changes: [{ hm, code: liveWeather.weatherCode, text, temp }],
    };
  }

  const tomorrow = addDays(today, 1);
  if (date === tomorrow && liveDate === today && liveWeather.tomorrow) {
    const t = liveWeather.tomorrow;
    return {
      date,
      city: liveWeather.city,
      minTemp: round1(t.tempMin),
      maxTemp: round1(t.tempMax),
      dominantCode: t.weatherCode,
      dominantText: weatherText(t.weatherCode),
      precipProb: Math.round(t.precipProb),
      changes: [],
      isForecast: true,
    };
  }

  return null;
}
