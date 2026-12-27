import type { YearBookOverview } from './bond-types.ts';

export function yearBookLines(book: YearBookOverview) {
  const { stats: s, outing: o, dining: d } = book;
  const w = s.weatherSummary;
  const numbers: [string, number][] = [
    ['相伴天数', s.daysTogether], ['活跃天数', s.activeDays], ['共同记忆', s.memoryCount],
    ['生活手记', s.journalCount], ['纪念卡片', s.milestoneCount], ['完成待办与约定', s.fulfilledTodosCount],
  ];
  if (s.focusMinutes) numbers.push(['专注分钟', s.focusMinutes]);
  if (s.focusSessions) numbers.push(['专注轮次', s.focusSessions]);
  const rank = (rows: { name: string; count: number }[]) => rows.map(r => `${r.name} × ${r.count}`).join('、') || '暂无记录';
  return {
    numbers,
    weather: `天气留档 ${w.recordedDays} 天 · 晴 ${w.sunny} · 多云或阴 ${w.cloudy} · 雨 ${w.rainy} · 雪 ${w.snowy}`,
    outing: [
      `漫游 ${o.total} 趟 · 同游 ${o.together} 趟 · 独行 ${o.solo} 趟`,
      '常去的地方　' + rank(o.topPlaces), `收藏拾物 ${o.keepsakeCount} 件 · 旅拍 ${o.photoCount} 张`,
    ],
    dining: [
      `开饭 ${d.total} 顿 · 共餐 ${d.together} 顿 · 下厨 ${d.cooked} 顿 · 解锁彩蛋 ${d.secretCount} 个`,
      '常吃的菜　' + rank(d.topDishes),
      '同桌平均评分　' + (d.topRated.map(r => r.name + ' ★' + r.rating.toFixed(1)).join('、') || '暂无评分'),
      '十维风味契合度　' + (d.tasteMatch === null ? '待探索' : d.tasteMatch + '%'),
      '灵魂风味　' + d.soulFlavor,
    ],
  };
}
