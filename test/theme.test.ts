import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WebUiMemo } from '../src/webui/api/types.ts';
import { readTheme, resolveSkin, saveTheme, themePreference } from '../src/webui/theme/useTheme.ts';

function storage(initial: Record<string, unknown> = {}): WebUiMemo {
  const values = new Map(Object.entries(initial));
  return {
    get<T>(key: string, fallback: T) { return values.has(key) ? values.get(key) as T : fallback; },
    set(key, value) { values.set(key, value); },
  };
}

test('新用户默认奶油暖纸，四套固定皮肤均不受时间或系统影响', () => {
  assert.deepEqual(readTheme(storage()), { mode: 'cream', daySkin: 'cream' });
  for (const skin of ['cream', 'sea', 'sakura', 'starlight']) {
    const pref = themePreference(skin);
    for (const hour of [0, 12, 19]) {
      for (const dark of [true, false]) assert.equal(resolveSkin(pref, hour, dark), skin);
    }
  }
});

test('早晚模式在本地时间六点切入日间，十九点切回星空', () => {
  const pref = themePreference('day_night', 'sea');
  for (const [time, expected] of [
    ['00:00', 'starlight'], ['05:59', 'starlight'], ['06:00', 'sea'],
    ['18:59', 'sea'], ['19:00', 'starlight'], ['23:59', 'starlight'],
  ]) {
    const hour = new Date('2026-01-01T' + time).getHours();
    assert.equal(resolveSkin(pref, hour, true), expected, time);
    assert.equal(resolveSkin(pref, hour, false), expected, time);
  }
  assert.equal(resolveSkin(themePreference('day_night'), 6, true), 'cream');
});

test('跟随系统时忽略早晚，浅色恢复日间偏好', () => {
  for (const day of ['cream', 'sakura', 'sea']) {
    const pref = themePreference('system', day);
    assert.equal(resolveSkin(pref, 23, false), day);
    assert.equal(resolveSkin(pref, 12, true), 'starlight');
  }
});

test('兼容旧明暗存档及跟随系统，重新保存使用新模式', () => {
  for (const [saved, mode] of [['light', 'cream'], ['dark', 'starlight'], ['system', 'system']]) {
    const memo = storage({ 'cw.themeMode': saved });
    const pref = readTheme(memo);
    assert.deepEqual(pref, { mode, daySkin: 'cream' });
    saveTheme(pref, memo);
    assert.equal(memo.get('cw.themeMode', ''), mode);
  }
});

test('最近一次选择的日间皮肤跨固定夜间、自动模式和重新打开后保留', () => {
  const memo = storage();
  for (const next of ['sea', 'sakura', 'starlight', 'day_night', 'system']) {
    saveTheme(themePreference(next, readTheme(memo).daySkin), memo);
    assert.deepEqual(readTheme(memo), { mode: next, daySkin: next === 'sea' ? 'sea' : 'sakura' });
  }
  assert.equal(resolveSkin(readTheme(memo), 9, false), 'sakura');
  saveTheme(themePreference('cream', 'sakura'), memo);
  assert.equal(readTheme(memo).daySkin, 'cream');
});

test('无效偏好与拒绝存储时仍可使用默认主题', () => {
  assert.equal(themePreference('system', 'starlight').daySkin, 'cream');
  assert.equal(themePreference('unknown').mode, 'cream');
  const blocked = { get() { throw Error(); }, set() { throw Error(); } };
  assert.deepEqual(readTheme(blocked), { mode: 'cream', daySkin: 'cream' });
  assert.doesNotThrow(() => saveTheme(themePreference('sea'), blocked));
});
