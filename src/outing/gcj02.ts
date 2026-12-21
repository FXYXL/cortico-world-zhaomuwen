interface Point {
  latitude: number;
  longitude: number;
}

const rad = Math.PI / 180;

// 仅在高德接口边界切换坐标系，缓存、距离和地图方位统一用 WGS-84。
export function toGcj02({ latitude, longitude }: Point): Point {
  if (longitude < 72.004 || longitude > 137.8347 || latitude < 0.8293 || latitude > 55.8271) {
    return { latitude, longitude };
  }
  const x = longitude - 105;
  const y = latitude - 35;
  const wave = (v: number) => Math.sin(v * Math.PI) * 2 / 3;
  const common = 20 * (wave(6 * x) + wave(2 * x));
  const dy = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x))
    + common + 20 * wave(y) + 40 * wave(y / 3) + 160 * wave(y / 12) + 320 * wave(y / 30);
  const dx = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x))
    + common + 20 * wave(x) + 40 * wave(x / 3) + 150 * wave(x / 12) + 300 * wave(x / 30);
  const a = 6378245;
  const e2 = 0.006693421622965943;
  const m = 1 - e2 * Math.sin(latitude * rad) ** 2;
  return {
    latitude: latitude + dy * m ** 1.5 / (a * (1 - e2) * rad),
    longitude: longitude + dx * Math.sqrt(m) / (a * Math.cos(latitude * rad) * rad),
  };
}

export function fromGcj02(point: Point): Point {
  let guess = point;
  for (let i = 0; i < 3; i++) {
    const projected = toGcj02(guess);
    guess = {
      latitude: guess.latitude + (point.latitude - projected.latitude),
      longitude: guess.longitude + (point.longitude - projected.longitude),
    };
  }
  return guess;
}
