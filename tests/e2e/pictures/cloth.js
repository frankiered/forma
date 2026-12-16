/**
 * Draws invented garments. Runs inside Chrome, started by draw.mjs.
 * Every garment is a height map: a shape, a soft volume, folds and a knit. It is lit from the upper left like a studio picture.
 */
const W = 960;
const H = 1200;
const N = W * H;

const seeded = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

function blur(a, radius, passes = 3) {
  const r = Math.max(1, Math.round(radius));
  let from = a;
  let to = new Float32Array(N);
  const line = (length, step, start) => {
    let sum = 0;
    const at = (i) => from[start + Math.min(length - 1, Math.max(0, i)) * step];
    for (let i = -r; i <= r; i++) sum += at(i);
    for (let i = 0; i < length; i++) {
      to[start + i * step] = sum / (2 * r + 1);
      sum += at(i + r + 1) - at(i - r);
    }
  };
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < H; y++) line(W, 1, y * W);
    [from, to] = [to, p || from !== a ? from : new Float32Array(N)];
    for (let x = 0; x < W; x++) line(H, W, x);
    [from, to] = [to, from];
  }
  return from;
}

/** Distance to the nearest edge, in pixels, measured inside the shape. */
function depth(mask) {
  const d = new Float32Array(N);
  for (let i = 0; i < N; i++) d[i] = mask[i] > 0.5 ? 1e4 : 0;
  const S = Math.SQRT2;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!d[i]) continue;
    const up = y ? i - W : -1;
    d[i] = Math.min(d[i], (x ? d[i - 1] : 1e4) + 1, up < 0 ? 1e4 : d[up] + 1, up < 0 || !x ? 1e4 : d[up - 1] + S, up < 0 || x === W - 1 ? 1e4 : d[up + 1] + S);
  }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const i = y * W + x;
    if (!d[i]) continue;
    const down = y < H - 1 ? i + W : -1;
    d[i] = Math.min(d[i], (x < W - 1 ? d[i + 1] : 1e4) + 1, down < 0 ? 1e4 : d[down] + 1, down < 0 || !x ? 1e4 : d[down - 1] + S, down < 0 || x === W - 1 ? 1e4 : d[down + 1] + S);
  }
  return d;
}

function raster(draw) {
  const c = new OffscreenCanvas(W, H);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff';
  g.strokeStyle = '#fff';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  draw(g);
  const d = g.getImageData(0, 0, W, H).data;
  const out = new Float32Array(N);
  for (let i = 0; i < N; i++) out[i] = d[i * 4 + 3] / 255;
  return out;
}

function noise(seed, sx, sy, octaves = 4) {
  const size = 256;
  const rnd = seeded(seed);
  const grid = Float32Array.from({ length: size * size }, () => rnd() * 2 - 1);
  const out = new Float32Array(N);
  const ease = (t) => t * t * (3 - 2 * t);
  let gain = 1;
  for (let o = 0; o < octaves; o++) {
    const fx = (2 ** o) / sx;
    const fy = (2 ** o) / sy;
    for (let y = 0; y < H; y++) {
      const v = y * fy + o * 37;
      const y0 = Math.floor(v);
      const ty = ease(v - y0);
      for (let x = 0; x < W; x++) {
        const u = x * fx + o * 91;
        const x0 = Math.floor(u);
        const tx = ease(u - x0);
        const g = (a, b) => grid[((b & 255) << 8) | (a & 255)];
        const top = g(x0, y0) * (1 - tx) + g(x0 + 1, y0) * tx;
        const low = g(x0, y0 + 1) * (1 - tx) + g(x0 + 1, y0 + 1) * tx;
        out[y * W + x] += gain * (top * (1 - ty) + low * ty);
      }
    }
    gain *= 0.5;
  }
  return out;
}

/** One fold along a curve: a ridge with a shallower valley on its shaded side. */
function fold(field, { from, to, bend = [0, 0], width = 18, rise = 6, skew = 1 }) {
  const mid = [(from[0] + to[0]) / 2 + bend[0], (from[1] + to[1]) / 2 + bend[1]];
  const steps = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 5) + 6;
  const reach = Math.ceil(width * 3.4);
  const best = new Map();
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const q = (k) => (1 - t) ** 2 * from[k] + 2 * (1 - t) * t * mid[k] + t * t * to[k];
    const d = (k) => 2 * (1 - t) * (mid[k] - from[k]) + 2 * t * (to[k] - mid[k]);
    const length = Math.hypot(d(0), d(1)) || 1;
    const [nx, ny] = [-d(1) / length, d(0) / length];
    const taper = Math.sin(Math.PI * Math.min(1, t * 1.04)) ** 0.7;
    const w = width * (0.45 + 0.55 * taper);
    const [cx, cy] = [q(0), q(1)];
    for (let y = Math.max(0, Math.floor(cy - reach)); y < Math.min(H, cy + reach); y++) {
      for (let x = Math.max(0, Math.floor(cx - reach)); x < Math.min(W, cx + reach); x++) {
        const [dx, dy] = [x - cx, y - cy];
        const along = Math.abs(dx * -ny + dy * nx);
        if (along > 6) continue;
        const across = (dx * nx + dy * ny) / w;
        const v = rise * taper * (Math.exp(-across * across) - 0.55 * Math.exp(-((across - 1.5 * skew) ** 2)));
        const i = y * W + x;
        const weight = 1 - along / 6.5;
        const seen = best.get(i);
        if (!seen || weight > seen[1]) best.set(i, [v, weight]);
      }
    }
  }
  for (const [i, [v]] of best) field[i] += v;
}

const toLinear = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);

class Picture {
  constructor({ wall = '#cfc6b6', seed = 1, light = [-0.52, -0.6, 0.72] }) {
    this.rgb = [0, 1, 2].map(() => new Float32Array(N));
    this.light = light;
    this.seed = seed;
    const tone = toLinear(wall);
    const plaster = noise(seed + 5, 260, 260, 5);
    const grain = noise(seed + 6, 3, 3, 2);
    for (let i = 0; i < N; i++) {
      const [x, y] = [(i % W) / W, Math.floor(i / W) / H];
      const fall = 1.1 - 0.3 * Math.hypot(x - 0.28, (y - 0.2) * 0.9) + plaster[i] * 0.018 + grain[i] * 0.009;
      for (let k = 0; k < 3; k++) this.rgb[k][i] = tone[k] * fall;
    }
  }

  shadow(mask, dx, dy, soft, strength) {
    [dx, dy] = [Math.round(dx), Math.round(dy)];
    const s = blur(mask, soft);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const [sx, sy] = [x - dx, y - dy];
      if (sx < 0 || sy < 0 || sx >= W || sy >= H) continue;
      const dark = strength * s[sy * W + sx];
      const i = y * W + x;
      this.rgb[0][i] *= 1 - dark;
      this.rgb[1][i] *= 1 - dark * 0.985;
      this.rgb[2][i] *= 1 - dark * 0.95;
    }
  }

  /** Lays one piece of cloth on top of what is there. */
  cloth(shape, { colour, volume = 26, edge = 34, folds = [], wrinkle = 5, grainX = 120, grainY = 260, knit = 'jersey', lift = 12, shade = 0.42, stripe, extra, cast = true }) {
    const mask = raster(shape);
    if (cast) {
      this.shadow(mask, lift, lift * 1.5, lift * 1.6, 0.34);
      this.shadow(mask, 3, 5, 4, 0.3);
    }
    const soft = blur(depth(mask), 5, 2);
    const height = new Float32Array(N);
    const slow = noise(this.seed + 11 + volume, grainX, grainY, 4);
    const fine = noise(this.seed + 23, 46, 70, 3);
    for (let i = 0; i < N; i++) {
      height[i] = volume * (1 - Math.exp(-soft[i] / edge)) + wrinkle * slow[i] + wrinkle * 0.22 * fine[i];
    }
    for (const f of folds) fold(height, f);
    extra?.(height, mask);
    const smooth = blur(height, 2, 2);
    const wide = blur(height, 16);
    const weave = noise(this.seed + 31, 2.6, 2.6, 2);
    const slub = noise(this.seed + 37, 34, 2.4, 2);
    const tone = toLinear(colour);
    const second = stripe && toLinear(stripe.colour);
    const [lx, ly, lz] = this.light;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      const a = mask[i];
      if (a <= 0) continue;
      const dx = (smooth[i + 1] - smooth[i - 1]) * 0.55;
      const dy = (smooth[i + W] - smooth[i - W]) * 0.55;
      const n = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const lit = Math.max(0, (-dx * lx - dy * ly + lz) * n) / lz;
      const hollow = Math.min(1.08, Math.max(0.6, 1 + (height[i] - wide[i]) * 0.028));
      let cloth = 1 + weave[i] * 0.05 + slub[i] * 0.022;
      if (knit === 'jersey') cloth += 0.018 * Math.sin(x * 2.1 + slow[i] * 5);
      if (knit === 'rib') cloth += 0.11 * Math.sin(x * 0.92 + slow[i] * 3.2);
      if (knit === 'waffle') cloth += 0.08 * Math.sin(x * 0.7 + slow[i] * 2) + 0.07 * Math.sin(y * 0.7);
      if (knit === 'twill') cloth += 0.05 * Math.sin((x + y * 1.6) * 1.15);
      const s = (shade + (1 - shade) * lit) * hollow * cloth;
      const fuzz = 1 + 0.05 * (1 - n);
      const lined = stripe ? Math.max(0, Math.min(1, (Math.sin(((x + dx * 5 + slow[i] * 3) / stripe.every) * Math.PI * 2) - stripe.cut) * 6)) : 0;
      for (let k = 0; k < 3; k++) {
        const base = second ? tone[k] * (1 - lined) + second[k] * lined : tone[k];
        const colourful = base * s * fuzz + 0.012 * Math.max(0, lit - 1);
        this.rgb[k][i] = this.rgb[k][i] * (1 - a) + colourful * a;
      }
    }
  }

  /** Thin stitching or a seam: a dark line with a lit edge beneath it. */
  seam(draw, strength = 0.35) {
    const line = blur(raster(draw), 1, 1);
    for (let i = W; i < N; i++) {
      const dark = 1 - strength * line[i];
      const lit = 1 + strength * 0.35 * line[i - W];
      for (let k = 0; k < 3; k++) this.rgb[k][i] *= dark * lit;
    }
  }

  async finish(crop) {
    const grain = seeded(this.seed + 99);
    const c = new OffscreenCanvas(W, H);
    const g = c.getContext('2d');
    const out = g.createImageData(W, H);
    for (let i = 0; i < N; i++) {
      const g1 = (grain() + grain() - 1) * 0.022;
      for (let k = 0; k < 3; k++) {
        const v = Math.max(0, this.rgb[k][i]);
        const toned = (v * (1 + v * 0.12)) / (v * 0.34 + 0.9);
        const printed = 0.035 + 0.95 * Math.min(1, toned) ** (1 / 2.2);
        out.data[i * 4 + k] = 255 * Math.min(1, printed + g1 + (k === 0 ? 0.006 : k === 2 ? -0.006 : 0));
      }
      out.data[i * 4 + 3] = 255;
    }
    g.putImageData(out, 0, 0);
    const [x, y, w, h] = crop ?? [8, 10, W - 16, H - 20];
    const size = [800, Math.round((800 * h) / w)];
    const last = new OffscreenCanvas(...size);
    const l = last.getContext('2d');
    l.imageSmoothingQuality = 'high';
    l.drawImage(c, x, y, w, h, 0, 0, ...size);
    const bytes = new Uint8Array(await (await last.convertToBlob({ type: 'image/webp', quality: 0.88 })).arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(text);
  }
}

const path = (g, d, fill = true) => {
  const p = new Path2D(d);
  if (fill) g.fill(p);
  else g.stroke(p);
};
/** Mirrors a half drawn left of the center line. */
const both = (g, draw) => {
  draw();
  g.save();
  g.translate(W, 0);
  g.scale(-1, 1);
  draw();
  g.restore();
};

const place = ({ zoom = 1, x = 0, y = 0, turn = 0 } = {}) => {
  const [c, s] = [Math.cos(turn) * zoom, Math.sin(turn) * zoom];
  return {
    on: (g) => g.setTransform(c, s, -s, c, W / 2 + x - (W / 2) * c + (H / 2) * s, H / 2 + y - (W / 2) * s - (H / 2) * c),
    at: ([px, py]) => [W / 2 + x + (px - W / 2) * c - (py - H / 2) * s, H / 2 + y + (px - W / 2) * s + (py - H / 2) * c],
    zoom,
  };
};

/** A knitted top, front view. Numbers are half widths and heights on a 960 by 1200 sheet. */
function top(p, o) {
  const { colour, seed = 1, knit = 'jersey', chest = 222, waist = 206, hem = 212, bottom = 985, sleeve = 'short', neck = 92, deep = 70, sag = 12, wrinkle = 5, at, inside, pocket, placket, collar, stripe } = { at: place(), ...o };
  const rnd = seeded(seed);
  const C = 480;
  const pose = (draw) => (g) => { at.on(g); draw(g); };
  const dark = inside ?? colour;
  const shared = { colour, knit, stripe, wrinkle };
  const f = (from, to, rest) => ({ from: at.at(from), to: at.at(to), width: 18, rise: 6, ...rest });

  // The inside of the back neck shows first, then sleeves, then the body over them.
  p.cloth(pose((g) => path(g, `M${C - neck} 218 Q${C} 196 ${C + neck} 218 L${C + neck - 4} 270 Q${C} ${300 + deep} ${C - neck + 4} 270Z`)), { ...shared, colour: dark, volume: 6, shade: 0.2, lift: 8, folds: [] });
  const arm = sleeve === 'long'
    ? `M300 262 Q226 284 196 372 L118 850 Q112 884 132 890 L196 902 Q214 903 219 880 L286 520Z`
    : `M302 262 Q232 282 200 352 L124 512 Q116 530 134 540 L236 590 Q252 596 258 578 L290 470Z`;
  for (const side of [0, 1]) {
    const flip = ([x, y]) => (side ? [W - x, y] : [x, y]);
    const folds = sleeve === 'long'
      ? Array.from({ length: 8 }, (_, i) => f(flip([170 + rnd() * 30, 420 + i * 55]), flip([270 - i * 12, 440 + i * 52 + rnd() * 40]), { width: 17 + rnd() * 9, rise: 3 + rnd() * 3 }))
      : [f(flip([275, 300]), flip([170, 520]), { width: 24, rise: 9, bend: side ? [-14, 0] : [14, 0] }), f(flip([286, 380]), flip([222, 566]), { width: 17, rise: 8 }), f(flip([240, 320]), flip([140, 480]), { width: 16, rise: 5 })];
    p.cloth(pose((g) => { if (side) { g.translate(W, 0); g.scale(-1, 1); } path(g, arm); }), { ...shared, volume: 24, edge: 26, folds, lift: 13 });
    const cuff = sleeve === 'long' ? 'M121 862 L205 878' : 'M136 516 L246 570';
    p.seam((g) => { at.on(g); if (side) { g.translate(W, 0); g.scale(-1, 1); } g.lineWidth = 1.6; path(g, cuff, false); g.translate(2, -7); path(g, cuff, false); }, 0.28);
  }

  const half = `M${C} ${262 + deep} Q${C - neck + 18} ${252 + deep} ${C - neck} 216 L302 258 Q${C - chest + 6} 372 ${C - chest} 476 C${C - chest + 8} 590 ${C - waist} 660 ${C - waist} 760 C${C - waist} 850 ${C - hem} 900 ${C - hem} ${bottom} Q${C - hem / 2} ${bottom + sag} ${C} ${bottom + sag}Z`;
  const drape = [
    f([C - chest + 18, 470], [C - 60, 560], { width: 22, rise: 9, bend: [0, 26] }), f([C + chest - 18, 470], [C + 70, 575], { width: 22, rise: 9, bend: [0, 26], skew: -1 }),
    f([C - chest + 24, 500], [C - 110, 690], { width: 20, rise: 8, bend: [-8, 20] }), f([C + chest - 22, 505], [C + 120, 700], { width: 20, rise: 8, bend: [8, 20], skew: -1 }),
    f([330, 290], [C - 100, 470], { width: 26, rise: 5 }), f([630, 290], [C + 100, 470], { width: 26, rise: 5, skew: -1 }),
    ...Array.from({ length: 9 }, (_, i) => {
      const x = C - hem + 46 + i * ((hem * 2 - 92) / 8) + (rnd() - 0.5) * 26;
      return f([x + (C - x) * 0.2, 640 + rnd() * 130], [x, bottom - 4 + rnd() * 20], { width: 15 + rnd() * 15, rise: 5 + rnd() * 7, bend: [(rnd() - 0.5) * 34, 0], skew: rnd() > 0.5 ? 1 : -1 });
    }),
    ...Array.from({ length: 3 }, () => f([C - waist + 24 + rnd() * 60, 660 + rnd() * 150], [C - 20 + rnd() * 160, 690 + rnd() * 150], { width: 17 + rnd() * 10, rise: 2 + rnd() * 3, bend: [0, 14 + rnd() * 26] })),
  ];
  p.cloth(pose((g) => both(g, () => path(g, half))), { ...shared, volume: 46, edge: 46, folds: drape, lift: 18, grainX: 150, grainY: 300 });
  p.seam((g) => { at.on(g); g.lineWidth = 1.8; both(g, () => path(g, `M302 258 Q${C - chest + 6} 372 ${C - chest + 2} 474`, false)); both(g, () => path(g, `M${C - neck} 218 L302 260`, false)); }, 0.4);
  p.seam((g) => { at.on(g); g.lineWidth = 1.5; for (const up of [26, 33]) both(g, () => path(g, `M${C - hem + 2} ${bottom - up} Q${C - hem / 2} ${bottom + sag - up} ${C} ${bottom + sag - up}`, false)); }, 0.24);

  if (collar) {
    if (placket) {
      p.cloth(pose((g) => path(g, `M${C - 21} ${246 + deep} L${C + 21} ${246 + deep} L${C + 21} ${placket} L${C - 21} ${placket}Z`)), { ...shared, volume: 5, edge: 6, lift: 3 });
      for (let y = 290 + deep; y < placket - 20; y += 62) p.cloth(pose((g) => { g.beginPath(); g.arc(C, y, 7, 0, 7); g.fill(); }), { colour: collar.button ?? '#d9cfbd', volume: 6, edge: 4, lift: 3, knit: 'plain', wrinkle: 0 });
    }
    both(new OffscreenCanvas(1, 1).getContext('2d'), () => {});
    for (const side of [0, 1]) p.cloth(pose((g) => { if (side) { g.translate(W, 0); g.scale(-1, 1); } path(g, `M${C - neck - 4} 200 Q${C - 40} 226 ${C - 2} ${258 + deep} L${C - 70} ${332 + deep} Q${C - neck - 44} 296 ${C - neck - 22} 214Z`); }), { ...shared, colour: collar.colour ?? colour, volume: 13, edge: 14, lift: 9, folds: [] });
  } else {
    p.cloth(pose((g) => {
      const ring = `M${C - neck - 3} 219 Q${C - neck + 16} ${253 + deep} ${C + 1} ${264 + deep} L${C + 1} ${238 + deep} Q${C - neck + 38} ${229 + deep} ${C - neck + 20} 213 Q${C - neck + 8} 213 ${C - neck - 3} 219Z`;
      both(g, () => path(g, ring));
    }), { ...shared, knit: knit === 'jersey' ? 'rib' : knit, volume: 8, edge: 9, lift: 4, wrinkle: 1 });
  }
  if (pocket) {
    p.cloth(pose((g) => path(g, 'M560 440 L668 436 L670 546 L616 568 L562 550Z')), { ...shared, volume: 5, edge: 8, lift: 4 });
    p.seam((g) => { at.on(g); g.lineWidth = 1.5; path(g, 'M564 462 L667 458', false); }, 0.3);
  }
}

function trousers(p, { colour, at = place(), knit = 'twill', seed = 4 }) {
  const rnd = seeded(seed);
  const pose = (draw) => (g) => { at.on(g); draw(g); };
  const f = (from, to, rest) => ({ from: at.at(from), to: at.at(to), width: 18, rise: 6, ...rest });
  const leg = 'M480 150 L298 150 Q270 330 262 520 L292 1120 Q370 1136 436 1122 L474 560Z';
  for (const side of [1, 0]) {
    const flip = ([x, y]) => (side ? [W - x, y] : [x, y]);
    p.cloth(pose((g) => { if (side) { g.translate(W, 0); g.scale(-1, 1); } path(g, leg); }), {
      colour, knit, volume: 44, edge: 44, lift: 18, wrinkle: 5, grainX: 130, grainY: 420,
      folds: [
        f(flip([372, 190]), flip([364, 1120]), { width: 13, rise: 12, bend: [side ? -8 : 8, 0] }), f(flip([410, 190]), flip([404, 460]), { width: 12, rise: 9 }),
        ...Array.from({ length: 5 }, (_, i) => f(flip([468, 470 + i * 34]), flip([330 + rnd() * 50, 520 + i * 60]), { width: 14 + rnd() * 8, rise: 6 + rnd() * 4, bend: [0, 16] })),
        ...Array.from({ length: 4 }, (_, i) => f(flip([300, 960 + i * 38]), flip([430, 985 + i * 34]), { width: 13, rise: 5, bend: [0, 12] })),
      ],
    });
    p.seam((g) => { at.on(g); if (side) { g.translate(W, 0); g.scale(-1, 1); } g.lineWidth = 2; path(g, 'M318 182 Q312 260 280 330', false); }, 0.4);
  }
  p.cloth(pose((g) => path(g, 'M296 112 Q480 130 664 112 L666 166 Q480 184 294 166Z')), { colour, knit, volume: 10, edge: 16, lift: 6 });
  p.cloth(pose((g) => { g.beginPath(); g.arc(480, 148, 9, 0, 7); g.fill(); }), { colour: '#5b4a37', volume: 7, edge: 5, lift: 3, knit: 'plain', wrinkle: 0 });
  p.seam((g) => { at.on(g); g.lineWidth = 2; path(g, 'M484 176 L480 400 Q478 430 470 456', false); }, 0.35);
}

/** Loose cloth, close up. */
function drape(p, { colour, knit = 'twill', seed = 7, count = 13, rise = 26, lean = 0.5, stripe }) {
  const rnd = seeded(seed);
  const folds = Array.from({ length: count }, (_, i) => {
    const x = -260 + i * ((W + 520) / count) + rnd() * 60;
    return { from: [x + 240 * lean, -80], to: [x - 320 * lean + rnd() * 160, H + 80], bend: [(rnd() - 0.5) * 320, (rnd() - 0.5) * 120], width: 26 + rnd() * 46, rise: rise * (0.5 + rnd() * 0.8), skew: rnd() > 0.3 ? 1 : -1 };
  });
  p.cloth((g) => g.fillRect(-10, -10, W + 20, H + 20), { colour, knit, volume: 0, folds, wrinkle: 9, grainX: 220, grainY: 520, cast: false, shade: 0.24, stripe });
}

function hanger(p, at) {
  p.cloth((g) => { at.on(g); g.lineWidth = 15; path(g, 'M304 262 Q420 214 480 196 Q540 214 656 262', false); }, { colour: '#8a6b4a', volume: 10, edge: 5, lift: 10, knit: 'plain', wrinkle: 1 });
  p.cloth((g) => { at.on(g); g.lineWidth = 5; path(g, 'M480 198 L480 160 Q480 146 494 138 Q514 124 500 104 Q484 90 468 104', false); }, { colour: '#8f8a80', volume: 6, edge: 3, lift: 8, knit: 'plain', wrinkle: 0 });
}

const PICTURES = {
  'navy-tee': () => { const p = new Picture({ wall: '#d2c8b6', seed: 3 }); top(p, { colour: '#222c45', seed: 3, at: place({ zoom: 1.08, y: 10 }) }); return p.finish(); },
  'navy-tee-neck': () => { const p = new Picture({ wall: '#d2c8b6', seed: 3 }); top(p, { colour: '#222c45', seed: 8, at: place({ zoom: 2.1, y: 620, x: -60, turn: -0.06 }) }); return p.finish(); },
  'navy-tee-cloth': () => { const p = new Picture({ seed: 12 }); drape(p, { colour: '#28324d', knit: 'jersey', seed: 12, count: 9, rise: 30, lean: 0.8 }); return p.finish(); },
  'ecru-tee': () => { const p = new Picture({ wall: '#a9a08f', seed: 14 }); const at = place({ zoom: 1, y: 60 }); hanger(p, at); top(p, { colour: '#e6dcc8', seed: 14, waist: 214, hem: 220, pocket: true, at }); return p.finish(); },
  'ecru-tee-cloth': () => { const p = new Picture({ seed: 21 }); drape(p, { colour: '#e2d7c2', knit: 'jersey', seed: 21, count: 11, rise: 24, lean: 0.3 }); return p.finish(); },
  'olive-tee': () => { const p = new Picture({ wall: '#d8cfbf', seed: 25 }); top(p, { colour: '#4a4d3a', seed: 25, chest: 230, waist: 226, hem: 236, bottom: 1010, at: place({ zoom: 1.2, y: -10, x: 30, turn: 0.07 }) }); return p.finish(); },
  'black-tee': () => { const p = new Picture({ wall: '#c4bbab', seed: 31 }); top(p, { colour: '#26262a', seed: 31, waist: 194, hem: 198, at: place({ zoom: 1.05, y: 14 }) }); return p.finish(); },
  'grey-tee': () => { const p = new Picture({ wall: '#dcd3c3', seed: 37 }); top(p, { colour: '#8d8c8a', seed: 37, sag: 46, chest: 226, waist: 228, hem: 238, at: place({ zoom: 1.02, y: 0 }) }); return p.finish(); },
  'camel-knit': () => { const p = new Picture({ wall: '#cbc2b2', seed: 41 }); top(p, { colour: '#93785a', knit: 'rib', seed: 41, sleeve: 'long', chest: 232, waist: 222, hem: 206, bottom: 960, wrinkle: 7, at: place({ zoom: 1.12, y: 40 }) }); return p.finish(); },
  'stripe-polo': () => { const p = new Picture({ wall: '#bdb3a2', seed: 47 }); top(p, { colour: '#e3d9c6', seed: 47, knit: 'waffle', collar: { colour: '#e8dfce', button: '#7d6a50' }, placket: 520, deep: 44, at: place({ zoom: 1.1, y: 20 }), stripe: { colour: '#3c4864', every: 46, cut: 0.72 } }); return p.finish(); },
  'blue-shirt': () => { const p = new Picture({ wall: '#d6ccbb', seed: 53 }); const at = place({ zoom: 1.0, y: 50 }); hanger(p, at); top(p, { colour: '#8c98a6', seed: 53, knit: 'twill', sleeve: 'long', collar: { button: '#efe8da' }, placket: 1000, deep: 40, chest: 236, waist: 230, hem: 232, bottom: 1010, sag: 30, wrinkle: 7, at }); return p.finish(); },
  'stone-trousers': () => { const p = new Picture({ wall: '#b4ab9b', seed: 59 }); trousers(p, { colour: '#c3b294', at: place({ zoom: 1.06, y: 40 }) }); return p.finish(); },
  'charcoal-tee': () => { const p = new Picture({ wall: '#cfc5b4', seed: 63 }); top(p, { colour: '#4a4a4d', seed: 63, chest: 240, waist: 236, hem: 240, bottom: 1000, at: place({ zoom: 1.42, y: 60, x: -40, turn: -0.05 }) }); return p.finish(); },
  cover: () => { const p = new Picture({ seed: 71 }); drape(p, { colour: '#27314b', knit: 'twill', seed: 71, count: 8, rise: 46, lean: 0.9 }); return p.finish(); },
};

globalThis.drawOne = (name) => PICTURES[name]();
globalThis.pictureNames = Object.keys(PICTURES);
