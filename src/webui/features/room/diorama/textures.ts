import { CanvasTexture, SRGBColorSpace } from 'three';

type Brush = CanvasRenderingContext2D;
const tau = Math.PI * 2;

export function paint(kind: string, colors: string[]) {
  const canvas = document.createElement('canvas');
  const n = canvas.width = canvas.height = kind === 'floor' ? 1024 : kind === 'glyph' ? 128 : 512;
  const c = canvas.getContext('2d')!;
  let seed = 481;
  function rand() {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0;
    return (seed >>> 0) / 4294967296;
  }
  const [base, trim, style] = colors;
  function fill(color: string, x = 0, y = 0, w = n, h = n) {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  }
  function disc(x: number, y: number, r: number, color: string) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, tau);
    c.fill();
  }
  function weave() {
    for (let i = 0; i < n; i += 4) {
      fill('#ffffff22', 0, i, n, 1);
      fill('#51293615', i, 0, 1, n);
    }
  }
  function plank(x: number, y: number, w: number, h: number) {
    fill(base, x + 1, y + 1, w - 2, h - 2);
    c.globalAlpha = .15 * rand();
    fill(rand() > .5 ? '#ffffff' : '#7d4328', x + 1, y + 1, w - 2, h - 2);
    c.globalAlpha = 1;
    for (let j = 0; j < h / 2; j++) {
      const v = y + 2 + rand() * (h - 4);
      c.strokeStyle = rand() > .5 ? '#844c2d18' : '#fff9ea39';
      c.beginPath();
      c.moveTo(x + 1, v);
      c.bezierCurveTo(x + w * .38, v + rand() * 7, x + w * .7, v - rand() * 7, x + w - 1, v);
      c.stroke();
    }
  }
  if (kind === 'glyph') {
    c.fillStyle = '#ffffff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = 'bold ' + Math.round(n * (base.length > 1 ? .285 : .805)) + 'px sans-serif';
    c.fillText(base, n / 2, n / 2, n * .96);
  } else if (kind === 'fortune') {
    fill('#c52826');
    fill('#ffcf64', 15, 15, n - 30, n - 30);
    fill('#c52826', 24, 24, n - 48, n - 48);
    c.translate(n / 2, n / 2);
    c.rotate(-Math.PI / 4);
    c.font = 'bold 295px KaiTi, serif';
    c.fillStyle = '#ffdf81';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('福', 0, 6);
  } else if (kind === 'ray') {
    const edge = c.createLinearGradient(0, 0, n, 0);
    for (const [i, alpha] of [0, .42, 1, .42, 0].entries()) edge.addColorStop(i / 4, 'rgba(255,255,255,' + alpha + ')');
    c.fillStyle = edge;
    c.fillRect(0, 0, n, n);
    c.globalCompositeOperation = 'destination-in';
    const fade = c.createLinearGradient(0, 0, 0, n);
    fade.addColorStop(0, '#fff');
    fade.addColorStop(1, '#fff0');
    c.fillStyle = fade;
    c.fillRect(0, 0, n, n);
  } else if (kind === 'glow') {
    const g = c.createRadialGradient(256, 256, 0, 256, 256, 256);
    for (const [i, a] of [1, .6, .24, .06, 0].entries()) g.addColorStop(i / 4, 'rgba(255,255,255,' + a + ')');
    c.fillStyle = g;
    c.fillRect(0, 0, n, n);
  } else if (kind === 'sky' || kind === 'art') {
    const g = c.createLinearGradient(0, 0, 0, n);
    g.addColorStop(0, base);
    g.addColorStop(1, trim);
    c.fillStyle = g;
    c.fillRect(0, 0, n, n);
    if (kind === 'art') {
      disc(323, 172, 66, '#fff4bf');
      for (const [i, tone] of ['#ce8291', '#71848c', '#405e6b'].entries()) {
        c.beginPath();
        c.moveTo(0, n);
        for (let x = 0; x <= n; x++) c.lineTo(x, 280 + i * 70 + 56 * Math.cos(x / 96 + i * 3));
        c.lineTo(n, n);
        c.fillStyle = tone;
        c.fill();
      }
      for (let i = 0; i < 48; i++) disc(rand() * n, rand() * n, rand() * 3, '#fff5cd');
    }
  } else if (kind === 'rush') {
    fill('#d2d6a2');
    for (let y = 0; y < n; y += 5) {
      fill('#68653638', 0, y, n, 1);
      fill('#fffdc957', 0, y + 1, n, 2);
      for (let x = y % 2 * 16; x < n; x += 32) fill('#a19050a1', x, y, 2, 4);
    }
  } else if (kind === 'brocade') {
    fill('#b94842');
    for (let i = 0; i < n; i += 64) {
      for (let j = 0; j < n; j += 64) {
        if ((i + j) % 128) fill('#ed9063', i, j, 64, 64);
        disc(i + 32, j + 32, 5, '#ffce8c');
        disc(i + 32, j + 32, 2, '#ad3d39');
      }
      for (const k of [0, 6, 56]) {
        fill('#ffe1aa9c', i + k, 0, 2, n);
        fill('#ffe1aa9c', 0, i + k, n, 2);
      }
    }
    weave();
  } else if (kind === 'sand') {
    fill('#ede2cc');
    for (let i = 0; i < 12500; i++) fill(i % 2 ? '#947c6439' : '#fffff688', rand() * n, rand() * n, 2, 2);
    for (let x = 0; x < n; x += 32) {
      c.beginPath();
      c.moveTo(x, 0);
      c.bezierCurveTo(x + 60, 128, x - 60, 384, x, n);
      c.lineWidth = 4;
      c.strokeStyle = '#b19c8055';
      c.stroke();
    }
  } else if (kind === 'floor') {
    fill(trim);
    if (style === 'tile') {
      for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++)
        fill((x + y) % 2 ? '#f9ebd4' : base, x * 128 + 2, y * 128 + 2, 124, 124);
    } else if (style === 'stone') {
      fill(base);
      fill('#c3c6c6c9');
    } else if (style === 'herringbone') {
      c.translate(512, 512);
      c.rotate(Math.PI / 4);
      for (let i = -18; i < 19; i++) for (let j = -5; j <= 5; j++) {
        const x = (i + j * 8) * 48, y = i * 48;
        plank(x, y, 192, 48);
        c.save();
        c.translate(x + 240, y - 144);
        c.rotate(Math.PI / 2);
        plank(0, 0, 192, 48);
        c.restore();
      }
      c.resetTransform();
    } else {
      for (let y = 0; y < n; y += 64) for (let x = -(y % 192); x < n; x += 256) plank(x, y, 256, 64);
    }
  } else {
    fill(base);
    if (kind === 'wood') plank(-1, -1, 514, 514);
    if (kind === 'wall') {
      if (style === 'stripe') for (let i = 0; i < 512; i += 32) fill('#ffffff55', i, 0, 13, n);
      if (style === 'wood') {
        c.rotate(Math.PI / 2);
        c.translate(0, -n);
        fill(trim);
        for (let y = 0; y < n; y += 48) plank(0, y, n, 48);
      }
    }
    if (kind === 'spine') {
      for (const y of [32, 54, 379, 452]) fill('#ffe2a6', 0, y, n, 11);
      fill('#ffecd5', 95, 106, 322, 115);
      for (let y = 135; y < 205; y += 22) fill(base, 142, y, 228, 8);
    }
    if (kind === 'rug') {
      c.strokeStyle = trim;
      c.lineWidth = 7;
      c.strokeRect(12, 12, 488, 488);
      c.translate(256, 256);
      for (const r of [192, 216, 243]) {
        c.beginPath();
        c.arc(0, 0, r, 0, tau);
        c.stroke();
        c.setLineDash([10, 9]);
      }
      for (let i = 0; i < 20; i++) {
        c.rotate(tau / 20);
        disc(0, 172, 5, trim);
        star(c, 0, 134, 13, trim);
      }
      star(c, 0, 0, 98, style === 'star' ? '#ffe4a2' : trim);
    }
    if (kind === 'rug' || kind === 'cloth') weave();
  }
  if (kind !== 'glyph' && kind !== 'ray' && kind !== 'glow' && kind !== 'sky') {
    const img = c.getImageData(0, 0, n, n);
    for (let i = 0; i < img.data.length; i += 4) {
      const a = (rand() - .5) * (kind === 'cloth' || style === 'stone' ? 30 : 13);
      for (let j = 0; j < 3; j++) img.data[i + j] += a;
    }
    c.putImageData(img, 0, 0);
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function star(c: Brush, x: number, y: number, r: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI * i / 5, len = i % 2 ? r * .53 : r;
    c.lineTo(x + Math.sin(a) * len, y - Math.cos(a) * len);
  }
  c.fill();
}
